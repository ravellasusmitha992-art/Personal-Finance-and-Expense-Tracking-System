# Finora — Personal Finance & Expense Tracking System (v2.0)

A responsive local-first personal finance application written using HTML, CSS and JavaScript. No application dependencies, API keys, or database setup are required.

## Launch

Run the following in this directory:

```powershell
python -m http.server 8000
```

Visit http://localhost:8000. Click **Get started**, register with your name, email and a password of at least eight characters, then sign in. The landing page, sign-in page and registration page are available without an account. All dashboard pages require a local browser session. Directly opening index.html may also work; localhost is recommended for predictable storage and Web Crypto support.

## Dashboards

| Dashboard | Functions |
| --- | --- |
| Monthly overview | Income/expense CRUD, monthly budget, charts, transaction search, amount and type/category filters, pagination, duplicate review, calendar, storage usage |
| Budget planner | Monthly and category budgets, allocated/unallocated limits, category spending and progress |
| Accounts & balances | Manual account CRUD, running balances, transfers, insufficient-funds validation, recent transfer history |
| Savings goals | Create/edit/delete goals, record contributions, progress and yearly completion |
| Bills & subscriptions | One-time/monthly/yearly bills, payment history, upcoming and overdue filters, recurring due dates |
| Financial health | Educational financial health score, budget and savings indicators |
| Reports & analytics | Monthly/yearly/custom date ranges, filters, charts, transaction CSV export |
| Spending insights | Spending patterns, income sources, category analysis, cash flow and comparison exports |
| Recurring transactions | Schedule daily/weekly/monthly/yearly transactions, pause/resume, deduplicated occurrences |
| Notifications | Budget threshold alerts, per-category budgets, read/unread history, notification preferences |
| Profile & settings | Update name, verify current password and change password, view privacy information |

## Storage and demo behavior

- Transactions and budgets can be exported to JSON and imported with a validation preview. Transaction CSV import checks duplicates and validity; filtered export is supported.
- Account balances are **manual snapshots**, separate from the transaction ledger. Recording a transfer changes both manual balances but does not move real money or create an income/expense. Transfer history retains up to 1,000 records (50 displayed). Balances are not included in transaction CSV/JSON backups.
- The first existing account inherits the legacy unscoped transaction/budget data; later accounts use separate browser storage keys. Goals, bills, recurring schedules, alerts and balance accounts remain scoped to the signed-in email.
- 'Try demo' provides sample transactions without replacing personal transaction data. Exit demo to return to your own transactions. Manual balance editing is disabled in demo mode.
- Passwords use browser-side PBKDF2 with random salts; password changes require the current password. Sessions are stored in sessionStorage.
- This is an educational frontend-only demo, **not production security**. Local storage is unencrypted, and client-side sessions do not provide real authorization against anyone with access to browser tools. No bank integration, cloud sync, or forgotten-password recovery is available. Do not store sensitive financial credentials. Clearing storage or switching browser profiles may remove access to records. Use the export functions to back up transaction data.

## Quality checks

Node.js 22 or later:

```powershell
npm run check
npm test
```

Browser tests (Python and Playwright):

```powershell
python -m pip install playwright
python -m playwright install chromium
python browser_test.py
python browser_overview_test.py
python browser_insights_test.py
python browser_workspace_test.py
```

The tests cover account isolation, validation, transaction operations, recurring transactions, bills, goals, filtering, JSON/CSV operations, reports, notifications, budgets, wallet transfers, profile password updates, and public navigation. The GitHub Actions workflow runs the Node.js and full Chromium browser suites.

## Update verification

- Existing unit regression tests retained; additional wallet/budget model tests and simulated-DOM workspace integration tests added.
- JavaScript syntax checks and Node.js tests run in the build environment.
- The Chromium browser binary was not installed in the build environment, and the browser installation download was blocked. Actual browser verification and screenshots could not be completed there. Run the included browser suite locally or via GitHub Actions to verify the live frontend.
