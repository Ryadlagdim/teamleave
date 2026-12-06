const test = require('node:test'); const assert = require('node:assert'); const K = require('../js/core.js');
const TODAY = '2026-12-07'; // Monday
const S = () => ({ employees: [
  { id: 'a', name: 'Ann', email: 'a@x.co', dept: 'Eng', allowance: { annual: 5, sick: 3 } }, { id: 'b', name: 'Bob', email: 'b@x.co', dept: 'Eng', allowance: { annual: 5, sick: 3 } },
  { id: 'c', name: 'Cy', email: 'c@x.co', dept: 'Eng', allowance: { annual: 5, sick: 3 } }, { id: 'd', name: 'Di', email: 'd@x.co', dept: 'Eng', allowance: { annual: 5, sick: 3 } }],
  holidays: [{ date: '2026-12-25', name: 'Christmas' }], requests: [] });
const R = (o) => ({ id: 'r' + Math.random(), empId: 'a', type: 'annual', start: '2026-12-14', end: '2026-12-16', reason: '', status: 'pending', ...o });
test('working days skip weekends and holidays', () => {
  assert.strictEqual(K.workingDays('2026-12-07', '2026-12-13', []), 5);
  assert.strictEqual(K.workingDays('2026-12-24', '2026-12-28', S().holidays), 2); // Thu, Mon (Fri holiday)
  assert.strictEqual(K.workingDays('2026-12-12', '2026-12-13', []), 0);
  assert.strictEqual(K.workingDays('2026-12-08', '2026-12-08', [], true), 0.5);
  assert.strictEqual(K.workingDays('2026-12-10', '2026-12-09', []), 0);
});
test('balance counts approved and pending', () => {
  const s = S(); s.requests.push(R({ status: 'approved' }), R({ id: 'p', start: '2026-12-21', end: '2026-12-21', status: 'pending' }), R({ status: 'cancelled', start: '2026-12-01', end: '2026-12-02' }));
  const b = K.balance(s, s.employees[0], 'annual', 2026); assert.deepStrictEqual([b.used, b.pending, b.left], [3, 1, 1]);
  assert.strictEqual(K.balance(s, s.employees[0], 'unpaid', 2026).left, null);
});
test('validation: dates, balance, overlap, reasons, past', () => {
  const s = S();
  assert.ok(K.validateRequest(s, R(), TODAY).ok);
  assert.ok(K.validateRequest(s, R({ end: '2026-12-10' }), TODAY).errors.end);
  assert.match(K.validateRequest(s, R({ end: '2026-12-22' }), TODAY).errors.end, /Not enough annual leave/);
  assert.ok(K.validateRequest(s, R({ start: '2026-12-01', end: '2026-12-02' }), TODAY).errors.start, 'past annual');
  assert.ok(K.validateRequest(s, R({ start: '2026-12-01', end: '2026-12-02', type: 'sick', reason: 'Flu' }), TODAY).ok, 'past sick allowed');
  assert.ok(K.validateRequest(s, R({ type: 'sick', reason: '' }), TODAY).errors.reason);
  assert.ok(K.validateRequest(s, R({ start: '2026-12-12', end: '2026-12-13' }), TODAY).errors.end, 'weekend only');
  assert.ok(K.validateRequest(s, R({ start: '2026-12-14', end: '2026-12-15', half: true }), TODAY).errors.end, 'half day single');
  assert.ok(K.validateRequest(s, R({ start: '2026-12-30', end: '2027-01-02' }), TODAY).errors.end, 'year boundary');
  s.requests.push(R({ id: 'x', status: 'approved' }));
  assert.match(K.validateRequest(s, R({ start: '2026-12-15', end: '2026-12-15' }), TODAY).errors.start, /Overlaps/);
  assert.ok(K.validateRequest(s, R({ id: 'x', start: '2026-12-15', end: '2026-12-15' }), TODAY, 'x').ok, 'editing ignores itself');
});
test('editing a request gives its own days back for balance check', () => {
  const s = S(); s.requests.push(R({ id: 'x', start: '2026-12-14', end: '2026-12-18', status: 'pending' })); // uses all 5
  assert.ok(K.validateRequest(s, R({ id: 'x', start: '2026-12-14', end: '2026-12-18' }), TODAY, 'x').ok);
  assert.ok(K.validateRequest(s, R({ start: '2026-12-21', end: '2026-12-21' }), TODAY).errors.end, 'other request has no balance left');
});
test('coverage rule: max half of department off', () => {
  const s = S(); // 4 in Eng -> max 2 off
  s.requests.push(R({ id: '1', empId: 'a', status: 'approved' }), R({ id: '2', empId: 'b', status: 'approved' }));
  const third = R({ id: '3', empId: 'c' }); s.requests.push(third);
  assert.deepStrictEqual(K.coverageConflicts(s, third).length, 3);
  assert.throws(() => K.decide(s, '3', 'approved', '', TODAY), /Team coverage/);
  const far = R({ id: '4', empId: 'c', start: '2026-12-21', end: '2026-12-22' }); s.requests.push(far);
  assert.strictEqual(K.decide(s, '4', 'approved', '', TODAY).status, 'approved');
});
test('reject needs reason; only pending can be decided; cancel', () => {
  const s = S(); s.requests.push(R({ id: 'q' }));
  assert.throws(() => K.decide(s, 'q', 'rejected', ' ', TODAY), /reason/);
  assert.strictEqual(K.decide(s, 'q', 'rejected', 'Busy', TODAY).note, 'Busy');
  assert.throws(() => K.decide(s, 'q', 'approved', '', TODAY), /pending/);
  assert.throws(() => K.cancel(s, 'q'), /cannot be cancelled/);
  s.requests.push(R({ id: 'w' })); assert.strictEqual(K.cancel(s, 'w').status, 'cancelled');
});
test('month grid has Monday-first full weeks and marks holidays', () => {
  const s = S(); s.requests.push(R({ status: 'approved' })); const g = K.monthGrid(s, '2026-12');
  assert.strictEqual(g.length % 7, 0); assert.strictEqual(g[0].date, '2026-11-30'); assert.ok(g.find(c => c.date === '2026-12-25').holiday === 'Christmas');
  assert.strictEqual(g.find(c => c.date === '2026-12-15').off.length, 1); assert.strictEqual(g.find(c => c.date === '2026-12-12').off.length, 0);
});
test('employee validation', () => {
  const s = S(); assert.ok(K.validateEmployee({ id: 'z', name: 'Zed', email: 'a@x.co', dept: 'Eng', allowance: { annual: 5, sick: 3 } }, s.employees).errors.email);
  assert.ok(K.validateEmployee({ id: 'z', name: 'Zed', email: 'z@x.co', dept: '', allowance: { annual: 99, sick: 3 } }).errors.annual);
});
test('stats, CSV rows, seed, backup', () => {
  const s = K.seed(TODAY), st = K.stats(s, 2026); assert.strictEqual(st.pending, 2); assert.strictEqual(st.approved, 2); assert.ok(st.daysApproved > 0);
  assert.strictEqual(K.toRows(s).length, 6); assert.strictEqual(K.importBackup(JSON.stringify(s)).requests.length, 5);
  assert.throws(() => K.importBackup('{"employees":[],"requests":[{"id":"1"}],"holidays":[]}'), /Request 1/);
  s.requests.filter(r => r.status === 'approved').forEach(r => assert.strictEqual(K.coverageConflicts(s, r).length, 0));
});
