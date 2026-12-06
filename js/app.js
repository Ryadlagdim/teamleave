(function () {
  'use strict';
  var h = C.h, $ = Core, KEY = 'teamleave.v1', today = C.iso(new Date());
  var state = C.load(KEY, function () { return $.seed(today); });
  var ui = { view: 'requests', filter: 'all', month: today.slice(0, 7) };
  var viewEl = document.getElementById('view'), dlg = document.getElementById('dlg');
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function persist() { if (!C.save(KEY, state)) C.toast('Could not save (storage blocked).', 'bad'); }
  function emp(id) { return state.employees.filter(function (e) { return e.id === id; })[0]; }
  function nav() { var n = C.clear(document.getElementById('nav')); [['requests', 'Requests'], ['calendar', 'Calendar'], ['team', 'Team'], ['data', 'Data']].forEach(function (v) { n.appendChild(h('button', { text: v[1], 'aria-current': ui.view === v[0] ? 'page' : null, onclick: function () { ui.view = v[0]; render(); } })); }); }
  function errSlot(k) { return h('div', { class: 'err', dataset: { err: k } }); }
  function setErrs(root, errs) { root.querySelectorAll('.err').forEach(function (n) { n.textContent = ''; }); Object.keys(errs).forEach(function (k) { var n = root.querySelector('[data-err=' + k + ']'); if (n) n.textContent = errs[k]; }); }
  function requests() {
    var s = $.stats(state, today.slice(0, 4));
    viewEl.appendChild(h('div', { class: 'grid' }, [['Pending', s.pending], ['Approved', s.approved], ['Days approved this year', s.daysApproved], ['Sick days this year', s.byType.sick]].map(function (k) { return h('div', { class: 'panel' }, h('h2', { text: k[0] }), h('div', { class: 'kpi', text: String(k[1]) })); })));
    var wrap = h('div', { class: 'panel tablewrap' });
    viewEl.appendChild(h('div', { class: 'bar' }, h('select', { 'aria-label': 'Filter by status', onchange: function (e) { ui.filter = e.target.value; draw(); } }, ['all', 'pending', 'approved', 'rejected', 'cancelled'].map(function (x) { return h('option', { value: x, text: x === 'all' ? 'All statuses' : x, selected: ui.filter === x }); }))));
    viewEl.appendChild(wrap);
    function draw() {
      C.clear(wrap); var list = state.requests.filter(function (r) { return ui.filter === 'all' || r.status === ui.filter; }).sort(function (a, b) { return a.start < b.start ? 1 : -1; });
      if (!list.length) { wrap.appendChild(h('div', { class: 'empty', text: 'No requests.' })); return; }
      wrap.appendChild(h('table', {}, h('thead', {}, h('tr', {}, ['Employee', 'Type', 'Dates', 'Days', 'Status', ''].map(function (x) { return h('th', { text: x }); }))), h('tbody', {}, list.map(function (r) { var e = emp(r.empId);
        return h('tr', { dataset: { id: r.id } }, h('td', {}, h('b', { text: e ? e.name : '?' }), h('div', { class: 'hint', style: 'background:none;padding:0;margin:0', text: e ? e.dept : '' })), h('td', { text: $.TYPES[r.type] }), h('td', { text: r.start === r.end ? r.start : r.start + ' to ' + r.end }), h('td', { text: String($.days(r, state.holidays)) }), h('td', {}, h('span', { class: 'badge ' + r.status, text: r.status })), h('td', {}, h('button', { class: 'btn sm', text: 'Open', onclick: function () { openDetail(r.id); } }))); }))));
    }
    draw();
  }
  function calendar() {
    var y = +ui.month.slice(0, 4), m = +ui.month.slice(5, 7), shift = function (n) { var d = new Date(Date.UTC(y, m - 1 + n, 1)); ui.month = d.toISOString().slice(0, 7); render(); };
    viewEl.appendChild(h('div', { class: 'bar' }, h('button', { class: 'btn', text: '‹ Prev', onclick: function () { shift(-1); } }), h('b', { id: 'monthLabel', text: MONTHS[m - 1] + ' ' + y }), h('button', { class: 'btn', text: 'Next ›', onclick: function () { shift(1); } }), h('button', { class: 'btn', text: 'Today', onclick: function () { ui.month = today.slice(0, 7); render(); } }), h('button', { class: 'btn', text: 'Print', onclick: function () { window.print(); } })));
    var g = h('div', { class: 'cal' }); ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (x) { g.appendChild(h('div', { class: 'h', text: x })); });
    $.monthGrid(state, ui.month).forEach(function (c) {
      g.appendChild(h('div', { class: 'cell' + (c.inMonth ? '' : ' out') + (c.weekend ? ' we' : '') + (c.holiday ? ' hol' : ''), dataset: { date: c.date } }, h('b', { text: c.date.slice(8) + (c.date === today ? ' • today' : '') }), c.holiday ? h('span', { class: 'tag', style: 'color:#8a5a00', text: c.holiday }) : null,
        c.off.map(function (o) { return h('span', { class: 'tag ' + o.status, text: o.name.split(' ')[0] + (o.status === 'pending' ? ' (?)' : '') }); })));
    });
    viewEl.appendChild(h('div', { class: 'panel' }, g, h('div', { class: 'hint', text: 'Green: approved. Amber with (?): pending. Weekends and public holidays are not counted as leave days.' })));
  }
  function team() {
    var year = today.slice(0, 4);
    viewEl.appendChild(h('div', { class: 'bar' }, h('button', { class: 'btn primary', text: '+ New employee', onclick: function () { openEmp(null); } })));
    viewEl.appendChild(h('div', { class: 'panel tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Employee', 'Dept', 'Annual leave', 'Sick leave', ''].map(function (x) { return h('th', { text: x }); }))), h('tbody', {}, state.employees.map(function (e) {
      var cell = function (t) { var b = $.balance(state, e, t, year), tot = b.allowance || 1; return h('td', {}, h('div', { text: b.used + ' used, ' + b.pending + ' pending, ' + b.left + ' left of ' + b.allowance }), h('div', { class: 'meter' }, h('i', { style: 'width:' + Math.min(100, b.used / tot * 100) + '%' }))); };
      return h('tr', {}, h('td', {}, h('b', { text: e.name }), h('div', { text: e.email })), h('td', { text: e.dept }), cell('annual'), cell('sick'), h('td', {}, h('button', { class: 'btn sm', text: 'Edit', onclick: function () { openEmp(e.id); } })));
    })))));
    var dIn = h('input', { type: 'date', 'aria-label': 'Holiday date' }), nIn = h('input', { placeholder: 'Holiday name', 'aria-label': 'Holiday name', maxlength: 40 }), err = h('div', { class: 'err' });
    viewEl.appendChild(h('div', { class: 'panel' }, h('h2', { text: 'Public holidays' }), h('div', { class: 'bar' }, dIn, nIn, h('button', { class: 'btn', text: 'Add holiday', onclick: function () {
      if (!dIn.value || !nIn.value.trim()) { err.textContent = 'Date and name are required.'; return; } if (state.holidays.some(function (x) { return x.date === dIn.value; })) { err.textContent = 'That date is already a holiday.'; return; }
      state.holidays.push({ date: dIn.value, name: nIn.value.trim() }); state.holidays.sort(function (a, b) { return a.date < b.date ? -1 : 1; }); persist(); render(); } })), err,
      h('div', {}, state.holidays.map(function (x, i) { return h('div', { class: 'bar', style: 'margin:4px 0' }, h('span', { text: x.date + ' · ' + x.name }), h('button', { class: 'btn sm', text: 'Remove', 'aria-label': 'Remove holiday ' + x.name, onclick: function () { state.holidays.splice(i, 1); persist(); render(); } })); }))));
  }
  function data() {
    var file = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Restore backup', onchange: function (e) { var f = e.target.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { try { state = $.importBackup(String(r.result)); persist(); render(); C.toast('Backup restored'); } catch (x) { C.toast(x.message, 'bad'); } }; r.readAsText(f); } });
    viewEl.appendChild(h('div', { class: 'panel' }, h('h2', { text: 'Export and backup' }), h('div', { class: 'bar' },
      h('button', { class: 'btn', text: 'Export requests CSV', onclick: function () { C.download('leave-requests.csv', C.toCSV($.toRows(state)), 'text/csv'); } }),
      h('button', { class: 'btn', text: 'JSON backup', onclick: function () { C.download('teamleave-backup.json', JSON.stringify(state, null, 2), 'application/json'); } })),
      h('label', { text: 'Restore from JSON backup' }), file,
      h('div', { class: 'bar', style: 'margin-top:16px' }, h('button', { class: 'btn danger', text: 'Reset demo data', onclick: function () { if (confirm('Replace all data with the demo set?')) { state = $.seed(today); persist(); render(); } } }))));
  }
  function openRequest(id, presetEmp) {
    var ex = id ? state.requests.filter(function (r) { return r.id === id; })[0] : null;
    var r = ex ? Object.assign({}, ex) : { id: C.uid('r'), empId: presetEmp || (state.employees[0] || {}).id, type: 'annual', start: today, end: today, reason: '', half: false, status: 'pending', note: '' };
    var eS = h('select', { 'aria-label': 'Employee' }, state.employees.map(function (e) { return h('option', { value: e.id, text: e.name, selected: e.id === r.empId }); })),
      tS = h('select', { 'aria-label': 'Leave type' }, Object.keys($.TYPES).map(function (k) { return h('option', { value: k, text: $.TYPES[k], selected: k === r.type }); })),
      sIn = h('input', { type: 'date', value: r.start, 'aria-label': 'Start date' }), eIn = h('input', { type: 'date', value: r.end, 'aria-label': 'End date' }),
      half = h('input', { type: 'checkbox', checked: !!r.half, 'aria-label': 'Half day' }), rs = h('textarea', { 'aria-label': 'Reason', maxlength: 320 }), info = h('div', { class: 'hint', id: 'reqInfo' }); rs.value = r.reason || '';
    function upd() { var tmp = { empId: eS.value, type: tS.value, start: sIn.value, end: eIn.value, half: half.checked }, n = (tmp.start && tmp.end) ? $.days(tmp, state.holidays) : 0, e = emp(tmp.empId), b = e && tmp.type !== 'unpaid' && tmp.start ? $.balance(state, e, tmp.type, tmp.start.slice(0, 4)) : null;
      info.textContent = n + ' working day(s)' + (b ? ' · ' + b.left + ' day(s) of ' + $.TYPES[tmp.type].toLowerCase() + ' left this year' : ''); }
    [eS, tS, sIn, eIn, half].forEach(function (x) { x.addEventListener('change', upd); }); upd();
    var form = h('form', { novalidate: true }, h('div', { class: 'dlg' }, h('h2', { text: ex ? 'Edit request' : 'Request leave' }),
      h('div', { class: 'row2' }, h('div', {}, h('label', { text: 'Employee' }), eS, errSlot('empId')), h('div', {}, h('label', { text: 'Type' }), tS, errSlot('type'))),
      h('div', { class: 'row2' }, h('div', {}, h('label', { text: 'From' }), sIn, errSlot('start')), h('div', {}, h('label', { text: 'To' }), eIn, errSlot('end'))),
      h('label', { class: 'chk' }, half, 'Half day (single day only)'), info, h('label', { text: 'Reason (required for sick and unpaid)' }), rs, errSlot('reason'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: function () { dlg.close(); } }), h('button', { type: 'submit', class: 'btn primary', text: ex ? 'Save request' : 'Submit request' }))));
    form.addEventListener('submit', function (e) {
      e.preventDefault(); var v = { id: r.id, empId: eS.value, type: tS.value, start: sIn.value, end: eIn.value, half: half.checked, reason: rs.value.trim(), status: 'pending', note: '' };
      var res = $.validateRequest(state, v, today, ex ? ex.id : null); setErrs(form, res.errors); if (!res.ok) return;
      if (ex) Object.assign(ex, v); else state.requests.push(v); persist(); dlg.close(); ui.view = 'requests'; render(); C.toast(ex ? 'Request updated' : 'Request submitted');
    });
    C.clear(dlg).appendChild(form); if (!dlg.open) dlg.showModal(); eS.focus();
  }
  function openDetail(id) {
    var r = state.requests.filter(function (x) { return x.id === id; })[0], e = emp(r.empId), cov = r.status === 'pending' ? $.coverageConflicts(state, r) : [];
    var note = h('input', { 'aria-label': 'Decision note', placeholder: 'Note (required when rejecting)', maxlength: 120 });
    function decide(dec) { try { $.decide(state, id, dec, note.value, today); persist(); dlg.close(); render(); C.toast('Request ' + dec); } catch (x) { C.toast(x.message, 'bad'); } }
    var body = h('div', { class: 'dlg' }, h('h2', { text: e ? e.name : '?' }), h('p', { text: $.TYPES[r.type] + ' · ' + $.days(r, state.holidays) + ' working day(s)' + (r.half ? ' (half day)' : '') }), h('p', { text: r.start + (r.start === r.end ? '' : ' to ' + r.end) }), r.reason ? h('p', { text: 'Reason: ' + r.reason }) : null, h('span', { class: 'badge ' + r.status, text: r.status }), r.note ? h('p', { text: 'Note: ' + r.note }) : null,
      cov.length ? h('div', { class: 'hint', text: 'Heads up: approving would exceed the department coverage limit on ' + cov[0] + (cov.length > 1 ? ' and ' + (cov.length - 1) + ' more day(s)' : '') + '.' }) : null,
      r.status === 'pending' ? h('div', {}, h('label', { text: 'Decision' }), note) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'btn danger', text: 'Delete', onclick: function () { if (confirm('Delete this request?')) { state.requests = state.requests.filter(function (x) { return x.id !== id; }); persist(); dlg.close(); render(); } } }),
        r.status === 'pending' || r.status === 'approved' ? h('button', { class: 'btn', text: 'Cancel request', onclick: function () { try { $.cancel(state, id); persist(); dlg.close(); render(); C.toast('Request cancelled'); } catch (x) { C.toast(x.message, 'bad'); } } }) : null,
        r.status === 'pending' ? h('button', { class: 'btn', text: 'Edit', onclick: function () { openRequest(id); } }) : null,
        r.status === 'pending' ? h('button', { class: 'btn danger', text: 'Reject', onclick: function () { decide('rejected'); } }) : null,
        r.status === 'pending' ? h('button', { class: 'btn ok', text: 'Approve', onclick: function () { decide('approved'); } }) : null,
        h('button', { class: 'btn', text: 'Close', onclick: function () { dlg.close(); } })));
    C.clear(dlg).appendChild(body); dlg.showModal();
  }
  function openEmp(id) {
    var e = id ? emp(id) : { id: C.uid('e'), name: '', email: '', dept: '', allowance: { annual: 20, sick: 10 } }, isNew = !id;
    var n = h('input', { value: e.name, 'aria-label': 'Employee name' }), m = h('input', { type: 'email', value: e.email, 'aria-label': 'Employee email' }), dp = h('input', { value: e.dept, 'aria-label': 'Department', list: 'depts' }),
      an = h('input', { type: 'number', min: 0, max: 60, step: '0.5', value: e.allowance.annual, 'aria-label': 'Annual allowance' }), sk = h('input', { type: 'number', min: 0, max: 60, step: '0.5', value: e.allowance.sick, 'aria-label': 'Sick allowance' });
    var dl = h('datalist', { id: 'depts' }, state.employees.map(function (x) { return x.dept; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).map(function (x) { return h('option', { value: x }); }));
    var form = h('form', { novalidate: true }, h('div', { class: 'dlg' }, h('h2', { text: isNew ? 'New employee' : 'Edit employee' }), h('label', { text: 'Name' }), n, errSlot('name'), h('label', { text: 'Email' }), m, errSlot('email'), h('label', { text: 'Department' }), dp, dl, errSlot('dept'),
      h('div', { class: 'row2' }, h('div', {}, h('label', { text: 'Annual days' }), an, errSlot('annual')), h('div', {}, h('label', { text: 'Sick days' }), sk, errSlot('sick'))),
      h('div', { class: 'actions' }, !isNew && h('button', { type: 'button', class: 'btn danger', text: 'Delete', onclick: function () { if (state.requests.some(function (r) { return r.empId === id; })) { C.toast('Employee has leave requests. Delete those first.', 'bad'); return; } state.employees = state.employees.filter(function (x) { return x.id !== id; }); persist(); dlg.close(); render(); } }), h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: function () { dlg.close(); } }), h('button', { type: 'submit', class: 'btn primary', text: 'Save' }))));
    form.addEventListener('submit', function (ev) { ev.preventDefault(); var v = { id: e.id, name: n.value.trim(), email: m.value.trim(), dept: dp.value.trim(), allowance: { annual: Number(an.value), sick: Number(sk.value) } }, r = $.validateEmployee(v, state.employees); setErrs(form, r.errors); if (!r.ok) return; if (isNew) state.employees.push(v); else Object.assign(e, v); persist(); dlg.close(); render(); C.toast('Employee saved'); });
    C.clear(dlg).appendChild(form); dlg.showModal(); n.focus();
  }
  function render() { nav(); C.clear(viewEl); ({ requests: requests, calendar: calendar, team: team, data: data })[ui.view](); }
  document.getElementById('newBtn').addEventListener('click', function () { if (!state.employees.length) { C.toast('Add an employee first.', 'bad'); return; } openRequest(null); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  render();
})();
