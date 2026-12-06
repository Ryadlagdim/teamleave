# TeamLeave

**Leave management with approvals.** Employees request leave, a manager approves or rejects, balances update and a team calendar shows who is off. Working days exclude weekends and public holidays.

**Live demo:** https://ryadlagdim.github.io/teamleave/

![calendar](screenshots/calendar.png)
![mobile](screenshots/mobile.png)
![requests](screenshots/requests.png)

## Features
- Requests with live working-day count, half days, balance checks and overlap checks
- Types: annual, sick (can be back-dated, reason required), unpaid
- Approval workflow with a team coverage rule: no more than half a department off on the same day
- Reject requires a reason; only pending requests can be decided; cancel and edit
- Month calendar (Monday first) with holidays, approved and pending leave
- Employees CRUD with allowances, public holidays CRUD
- CSV export, JSON backup and validated restore, print

## Tests
9 unit tests (working days, balances, validation, coverage rule, decisions, month grid, backup) and a browser flow test (date validation, live day count, overlap, reject reason, approve, calendar, holidays, persistence).

```bash
npm install      # only needed for the browser test (puppeteer-core)
npm test         # unit tests, Node 20+
python3 -m http.server 8080 &   # then:
npm run e2e -- http://localhost:8080/
```

## Run locally
No build step. Serve the folder with any static server and open `index.html`.

## Security notes (honest)
- Data lives in your browser (`localStorage`). There is no login, no server and no sync, so it is a single-device demo. A real product needs a backend with authentication, authorization and a database.
- All user text is rendered with `textContent` (never `innerHTML`); a test checks that HTML in a field shows as text.
- A Content-Security-Policy meta tag blocks inline scripts and remote resources. A meta tag is weaker than real response headers.
- CSV export neutralises spreadsheet formulas. Imported backups are validated before they replace data.

## Structure
js/core.js logic, js/app.js UI; `tests/` unit and browser tests.

## License
MIT
