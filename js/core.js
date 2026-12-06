/* TeamLeave core: leave rules and calendar logic. Dates are YYYY-MM-DD strings, handled in UTC to avoid DST drift. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TYPES = { annual: 'Annual leave', sick: 'Sick leave', unpaid: 'Unpaid leave' };
  function d(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(x) { return x.toISOString().slice(0, 10); }
  function addDays(s, n) { var x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x); }
  function isWeekend(s) { var w = d(s).getUTCDay(); return w === 0 || w === 6; }
  function eachDay(a, b) { var out = []; for (var x = a; x <= b; x = addDays(x, 1)) out.push(x); return out; }
  /* working days in [a,b] inclusive, skipping weekends and public holidays; halfDay on a single day counts 0.5 */
  function workingDays(a, b, holidays, half) {
    if (!a || !b || b < a) return 0;
    var hol = (holidays || []).map(function (h) { return h.date; }), n = 0;
    eachDay(a, b).forEach(function (x) { if (!isWeekend(x) && hol.indexOf(x) < 0) n++; });
    return half && a === b && n === 1 ? 0.5 : n;
  }
  function days(r, holidays) { return workingDays(r.start, r.end, holidays, r.half); }
  function used(state, empId, type, year, statuses) {
    var tot = 0;
    state.requests.forEach(function (r) { if (r.empId === empId && r.type === type && statuses.indexOf(r.status) >= 0 && r.start.slice(0, 4) === String(year)) tot += days(r, state.holidays); });
    return tot;
  }
  function balance(state, emp, type, year) {
    if (type === 'unpaid') return { allowance: null, used: used(state, emp.id, type, year, ['approved']), pending: used(state, emp.id, type, year, ['pending']), left: null };
    var allowance = Number(emp.allowance[type]), u = used(state, emp.id, type, year, ['approved']), p = used(state, emp.id, type, year, ['pending']);
    return { allowance: allowance, used: u, pending: p, left: allowance - u - p };
  }
  function overlapsOwn(state, r, ignoreId) {
    return state.requests.filter(function (o) { return o.empId === r.empId && o.id !== ignoreId && (o.status === 'approved' || o.status === 'pending') && o.start <= r.end && r.start <= o.end; });
  }
  function validateRequest(state, r, todayISO, ignoreId) {
    var e = {}, emp = state.employees.filter(function (x) { return x.id === r.empId; })[0];
    if (!emp) e.empId = 'Choose an employee.';
    if (!TYPES[r.type]) e.type = 'Choose a leave type.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.start || '')) e.start = 'Start date required.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.end || '')) e.end = 'End date required.';
    if (!e.start && !e.end) {
      if (r.end < r.start) e.end = 'End date cannot be before the start date.';
      else if (r.start > addDays(todayISO, 365)) e.start = 'Requests are limited to the next 12 months.';
      else if (r.type !== 'sick' && r.start < todayISO) e.start = 'Only sick leave can start in the past.';
      else if (r.start.slice(0, 4) !== r.end.slice(0, 4)) e.end = 'Split requests that cross a year boundary.';
      else {
        var n = days(r, state.holidays);
        if (n === 0) e.end = 'This range has no working days.';
        else if (r.half && r.start !== r.end) e.end = 'A half day must be a single day.';
        else if (overlapsOwn(state, r, ignoreId).length) e.start = 'Overlaps another request for this employee.';
        else if (emp && r.type !== 'unpaid') {
          var ign = ignoreId ? state.requests.filter(function (x) { return x.id === ignoreId; })[0] : null, bal = balance(state, emp, r.type, r.start.slice(0, 4)), back = ign && ign.type === r.type && ign.start.slice(0, 4) === r.start.slice(0, 4) && (ign.status === 'pending' || ign.status === 'approved') ? days(ign, state.holidays) : 0;
          if (n > bal.left + back) e.end = 'Not enough ' + TYPES[r.type].toLowerCase() + ' left (' + (bal.left + back) + ' day(s), requested ' + n + ').';
        }
      }
    }
    if (r.type === 'sick' || r.type === 'unpaid') { if (String(r.reason || '').trim().length < 3) e.reason = 'Add a short reason.'; }
    if (String(r.reason || '').length > 300) e.reason = 'Reason is limited to 300 characters.';
    return { ok: Object.keys(e).length === 0, errors: e };
  }
  /* days where approving this request would put more people of the same department off than allowed */
  function coverageConflicts(state, r) {
    var emp = state.employees.filter(function (x) { return x.id === r.empId; })[0]; if (!emp) return [];
    var team = state.employees.filter(function (x) { return x.dept === emp.dept; }), maxOff = Math.max(1, Math.floor(team.length / 2)), out = [];
    eachDay(r.start, r.end).forEach(function (day) {
      if (isWeekend(day) || state.holidays.some(function (h) { return h.date === day; })) return;
      var off = state.requests.filter(function (o) { return o.id !== r.id && o.status === 'approved' && o.start <= day && day <= o.end && team.some(function (t) { return t.id === o.empId; }); }).length;
      if (off + 1 > maxOff) out.push(day);
    });
    return out;
  }
  function decide(state, id, decision, note, todayISO) {
    var r = state.requests.filter(function (x) { return x.id === id; })[0];
    if (!r) throw new Error('Request not found.');
    if (r.status !== 'pending') throw new Error('Only pending requests can be decided.');
    if (decision === 'approved') {
      var c = coverageConflicts(state, r);
      if (c.length) throw new Error('Team coverage: too many people from this department would be off on ' + c[0] + (c.length > 1 ? ' (+' + (c.length - 1) + ' more day(s))' : '') + '.');
    } else if (decision === 'rejected') {
      if (String(note || '').trim().length < 3) throw new Error('Give a reason when rejecting.');
    } else throw new Error('Unknown decision.');
    r.status = decision; r.note = String(note || '').trim(); r.decidedAt = todayISO; return r;
  }
  function cancel(state, id) {
    var r = state.requests.filter(function (x) { return x.id === id; })[0];
    if (!r || (r.status !== 'pending' && r.status !== 'approved')) throw new Error('This request cannot be cancelled.');
    r.status = 'cancelled'; return r;
  }
  function monthGrid(state, ym) {
    var first = ym + '-01', start = first; while (d(start).getUTCDay() !== 1) start = addDays(start, -1);
    var cells = [], last = addDays(first, 40); for (var i = 0; i < 42; i++) {
      var day = addDays(start, i); if (i >= 35 && day.slice(0, 7) !== ym) break;
      cells.push({ date: day, inMonth: day.slice(0, 7) === ym, weekend: isWeekend(day), holiday: (state.holidays.filter(function (h) { return h.date === day; })[0] || {}).name || '',
        off: state.requests.filter(function (r) { return (r.status === 'approved' || r.status === 'pending') && r.start <= day && day <= r.end && !isWeekend(day); }).map(function (r) { var e = state.employees.filter(function (x) { return x.id === r.empId; })[0]; return { id: r.id, name: e ? e.name : '?', status: r.status, type: r.type }; }) });
    }
    return cells;
  }
  function validateEmployee(e, list) {
    var er = {};
    if (String(e.name || '').trim().length < 2) er.name = 'Name needs at least 2 characters.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e.email || '').trim())) er.email = 'Enter a valid email.';
    if (!String(e.dept || '').trim()) er.dept = 'Department required.';
    ['annual', 'sick'].forEach(function (k) { var v = Number(e.allowance && e.allowance[k]); if (!(v >= 0 && v <= 60)) er[k] = 'Allowance must be 0 to 60.'; });
    (list || []).forEach(function (x) { if (x.id !== e.id && x.email.toLowerCase() === String(e.email).trim().toLowerCase()) er.email = 'Email already used.'; });
    return { ok: Object.keys(er).length === 0, errors: er };
  }
  function stats(state, year) {
    var s = { pending: 0, approved: 0, rejected: 0, cancelled: 0, daysApproved: 0, byType: { annual: 0, sick: 0, unpaid: 0 } };
    state.requests.forEach(function (r) { s[r.status]++; if (r.status === 'approved' && r.start.slice(0, 4) === String(year)) { var n = days(r, state.holidays); s.daysApproved += n; s.byType[r.type] += n; } });
    return s;
  }
  function toRows(state) {
    return [['employee', 'department', 'type', 'start', 'end', 'working_days', 'status', 'reason']].concat(state.requests.map(function (r) {
      var e = state.employees.filter(function (x) { return x.id === r.empId; })[0] || {};
      return [e.name || '', e.dept || '', r.type, r.start, r.end, days(r, state.holidays), r.status, r.reason || ''];
    }));
  }
  function seed(todayISO) {
    var y = todayISO.slice(0, 4), emps = [
      { id: 'e1', name: 'Salma Idrissi', email: 'salma@acme.example', dept: 'Engineering', allowance: { annual: 22, sick: 10 } },
      { id: 'e2', name: 'Karim Tazi', email: 'karim@acme.example', dept: 'Engineering', allowance: { annual: 22, sick: 10 } },
      { id: 'e3', name: 'Nadia Ouali', email: 'nadia@acme.example', dept: 'Engineering', allowance: { annual: 18, sick: 10 } },
      { id: 'e4', name: 'Omar Benali', email: 'omar@acme.example', dept: 'Sales', allowance: { annual: 20, sick: 8 } },
      { id: 'e5', name: 'Lina Fassi', email: 'lina@acme.example', dept: 'Sales', allowance: { annual: 20, sick: 8 } }];
    var a = function (n) { return addDays(todayISO, n); };
    return { employees: emps, holidays: [{ date: y + '-01-01', name: "New Year's Day" }, { date: y + '-05-01', name: 'Labour Day' }, { date: y + '-12-25', name: 'Christmas Day' }, { date: (+y + 1) + '-01-01', name: "New Year's Day" }],
      requests: [
        { id: 'r1', empId: 'e1', type: 'annual', start: a(7), end: a(11), reason: 'Family trip', status: 'approved', note: '' },
        { id: 'r2', empId: 'e2', type: 'annual', start: a(8), end: a(10), reason: 'Moving house', status: 'pending', note: '' },
        { id: 'r3', empId: 'e4', type: 'annual', start: a(14), end: a(18), reason: 'Holiday', status: 'pending', note: '' },
        { id: 'r4', empId: 'e3', type: 'sick', start: a(-3), end: a(-2), reason: 'Flu', status: 'approved', note: '' },
        { id: 'r5', empId: 'e5', type: 'unpaid', start: a(20), end: a(21), reason: 'Personal matter', status: 'rejected', note: 'Busy period' }] };
  }
  function importBackup(json) {
    var dd; try { dd = JSON.parse(json); } catch (e) { throw new Error('File is not valid JSON.'); }
    if (!dd || !Array.isArray(dd.employees) || !Array.isArray(dd.requests) || !Array.isArray(dd.holidays)) throw new Error('Backup must contain employees, requests and holidays.');
    dd.employees.forEach(function (e, i) { if (typeof e.id !== 'string' || !validateEmployee(e).ok) throw new Error('Employee ' + (i + 1) + ' is invalid.'); });
    dd.requests.forEach(function (r, i) { if (typeof r.id !== 'string' || !TYPES[r.type] || !/^\d{4}-\d{2}-\d{2}$/.test(r.start) || !/^\d{4}-\d{2}-\d{2}$/.test(r.end) || ['pending', 'approved', 'rejected', 'cancelled'].indexOf(r.status) < 0 || !dd.employees.some(function (e) { return e.id === r.empId; })) throw new Error('Request ' + (i + 1) + ' is invalid.'); });
    dd.holidays.forEach(function (h, i) { if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date) || !String(h.name || '').trim()) throw new Error('Holiday ' + (i + 1) + ' is invalid.'); });
    return dd;
  }
  return { TYPES: TYPES, addDays: addDays, isWeekend: isWeekend, workingDays: workingDays, days: days, balance: balance, validateRequest: validateRequest, coverageConflicts: coverageConflicts, decide: decide, cancel: cancel, monthGrid: monthGrid, validateEmployee: validateEmployee, stats: stats, toRows: toRows, seed: seed, importBackup: importBackup };
});
