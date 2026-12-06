// Browser flow test. usage: node tests/e2e.js URL [screenshotDir]
const puppeteer = require('puppeteer-core'); const assert = require('assert');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const url = process.argv[2] || 'http://localhost:8104/', shots = process.argv[3];
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 900 });
  const errs = []; p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e))); p.on('dialog', d => d.accept());
  const nav = t => p.evaluate(t => [...document.querySelectorAll('nav button')].find(b => b.textContent === t).click(), t).then(() => sleep(150));
  const dbtn = t => p.evaluate(t => [...document.querySelectorAll('dialog button')].find(b => b.textContent === t).click(), t).then(() => sleep(150));
  await p.goto(url, { waitUntil: 'networkidle0' });
  const rows = () => p.$$eval('tbody tr', r => r.length);
  assert.strictEqual(await rows(), 5, 'seed has 5 requests');
  if (shots) await p.screenshot({ path: shots + '/requests.png' });
  // validation: end before start, then sick without reason
  await p.click('#newBtn'); await sleep(100);
  const mon = await p.evaluate(() => { const d = new Date(); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 28); return C.iso(d); });
  const wed = await p.evaluate(m => Core.addDays(m, 2), mon);
  await p.$eval('dialog input[aria-label="Start date"]', (e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, wed);
  await p.$eval('dialog input[aria-label="End date"]', (e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, mon);
  await dbtn('Submit request'); assert.ok((await p.$eval('dialog', d => d.textContent)).includes('cannot be before'), 'end before start');
  await p.$eval('dialog input[aria-label="Start date"]', (e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, mon);
  await p.$eval('dialog input[aria-label="End date"]', (e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, wed); await sleep(100);
  assert.ok((await p.$eval('#reqInfo', e => e.textContent)).startsWith('3 working day'), 'live working-day count');
  await p.select('dialog select[aria-label="Leave type"]', 'sick'); await dbtn('Submit request'); assert.ok((await p.$eval('dialog', d => d.textContent)).includes('short reason'), 'reason required');
  await p.select('dialog select[aria-label="Leave type"]', 'annual'); await p.type('dialog textarea[aria-label=Reason]', '<b>trip</b>'); await dbtn('Submit request');
  assert.strictEqual(await rows(), 6, 'request created');
  // overlap blocked
  await p.click('#newBtn'); await sleep(100);
  for (const [l, v] of [['Start date', mon], ['End date', mon]]) await p.$eval(`dialog input[aria-label="${l}"]`, (e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }, v);
  await dbtn('Submit request'); assert.ok((await p.$eval('dialog', d => d.textContent)).includes('Overlaps'), 'overlap blocked'); await dbtn('Cancel');
  // reject needs a reason, approve works
  await p.evaluate(() => [...document.querySelectorAll('tbody tr')].find(r => r.textContent.includes('trip') === false && r.textContent.includes('pending') && r.textContent.includes('Karim')).querySelector('button').click()); await sleep(100);
  await dbtn('Reject'); assert.ok(await p.$eval('#toasts', t => t.textContent.includes('reason')), 'reject needs reason');
  await p.type('dialog input[aria-label="Decision note"]', 'Release week'); await dbtn('Reject'); await sleep(100);
  assert.ok((await p.$$eval('.badge.rejected', b => b.length)) >= 2, 'rejected');
  // coverage rule via core in page: 3rd Engineering approval on the same days is blocked
  const blocked = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('teamleave.v1')); const t = C.iso(new Date()); const a = (id, e, st, en, status) => ({ id, empId: e, type: 'annual', start: st, end: en, reason: '', status, note: '' });
    const d1 = Core.addDays(t, 40), d2 = Core.addDays(t, 41); s.requests = [a('x1', 'e1', d1, d2, 'approved'), a('x2', 'e2', d1, d2, 'approved'), a('x3', 'e3', d1, d2, 'pending')]; try { Core.decide(s, 'x3', 'approved', '', t); return 'no error'; } catch (e) { return e.message; } });
  assert.match(blocked, /Team coverage/, 'coverage rule');
  await p.evaluate(() => [...document.querySelectorAll('tbody tr')].find(r => r.textContent.includes('pending') && r.textContent.includes('Omar')).querySelector('button').click()); await sleep(100);
  await dbtn('Approve'); assert.ok(await p.$eval('#toasts', t => t.textContent.includes('approved')), 'approve works');
  // calendar + team balances
  await nav('Calendar'); assert.ok(await p.$$eval('.cell .tag', t => t.length) > 0, 'calendar shows leave'); if (shots) await p.screenshot({ path: shots + '/calendar.png' });
  await nav('Team'); assert.ok((await p.$eval('#view', v => v.textContent)).includes('left of 22'), 'balances shown');
  // holiday add/remove, employee validation
  await p.type('input[aria-label="Holiday name"]', 'Founders Day'); await p.$eval('input[aria-label="Holiday date"]', e => e.value = '2027-03-03'); await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Add holiday').click()); await sleep(100);
  assert.ok((await p.$eval('#view', v => v.textContent)).includes('Founders Day'), 'holiday added');
  await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '+ New employee').click()); await sleep(100); await p.type('dialog input[aria-label="Employee name"]', 'Zed'); await p.type('dialog input[aria-label="Employee email"]', 'salma@acme.example'); await dbtn('Save');
  assert.ok((await p.$eval('dialog', d => d.textContent)).includes('already used'), 'dup email'); await dbtn('Cancel');
  await p.reload({ waitUntil: 'networkidle0' }); await nav('Requests'); assert.strictEqual(await rows(), 6, 'persisted');
  if (shots) { await p.setViewport({ width: 375, height: 800 }); await nav('Calendar'); await sleep(200); await p.screenshot({ path: shots + '/mobile.png' }); }
  assert.deepStrictEqual(errs, [], 'no console errors/warnings');
  await b.close(); console.log('E2E OK');
})().catch(e => { console.error('E2E FAIL', e.message); process.exit(1); });
