# Personal Finance Tracker

Keep the project files together and open index.html in a modern browser. No framework or package installation is required. If the browser disables the Web Crypto API for local files, serve this folder from localhost or HTTPS.

Create an account from the registration link, then log in. Registration requires a full name, a valid email address, and a password of at least eight characters. The password is hashed in the browser with PBKDF2 and a random per-account salt; plaintext passwords are not stored. The active login is held in sessionStorage, so it remains active on refresh in the same tab and ends when that tab's session ends. The demo has no password reset feature.

The Savings Goals dashboard supports creating, editing, contributing to, and deleting goals. Goal records are saved in local storage under the signed-in account's email, so accounts in the same browser have separate goal lists.

The Bills & Subscriptions dashboard tracks one-time and recurring monthly or yearly bills. Payments are recorded by bill occurrence, and recurring bills advance to their next due date after payment. Bills and payment history are also stored separately for each signed-in account in this browser.

The Financial Health dashboard summarizes the selected month’s transactions and budget, recent spending trends, savings goals, and overdue bills. Its score is an educational indicator based only on available factors. The former unscoped transaction/budget record is copied to the first account that signs in after this update; the legacy key is retained, and subsequent accounts use separate finance records.

The Reports & Analytics dashboard provides monthly, yearly, and custom date-range views of the signed-in account’s transactions. Category and transaction-type filters update the summary, charts, transaction table, and CSV export together. The report includes income and expense totals, net savings, savings rate, monthly expense averages, spending categories, and transaction details.

The Recurring Transactions dashboard supports scheduled income and expenses at daily, weekly, monthly, and yearly intervals. Due occurrences are added to the signed-in account’s transaction history when the app is opened or while it remains open; generated entries have unique occurrence IDs so refreshes do not create duplicates. Schedules are stored separately per account. Pausing a schedule skips occurrences that come due while it is paused, and deleting a schedule does not remove transactions already generated.

The Notifications dashboard monitors monthly and category budgets, keeps per-account read/unread alert history, and lets users configure alert thresholds and severity preferences. Category budgets are stored with the signed-in user’s finance data.

This is an educational frontend-only demo, not secure authentication. Browser storage and client-side password hashing cannot protect accounts against someone with access to the browser or its data. A production system requires a secure backend, server-side password verification, and appropriate security controls. Transaction, budget, savings-goal, bill, payment-history, recurring-schedule, notification, and preference data remains unencrypted in browser local storage; use a trusted device and export transaction records regularly. File storage can vary by browser and file location. Clearing browser data, moving the folder or switching profiles can make records unavailable. CSV files exclude budgets, savings goals, bills, payment history, recurring schedules, and notifications. There is no cloud sync or CSV import.

Try demo creates temporary sample entries for the selected month. Exit demo returns to your own records. Monthly savings equal income minus expenses for that month. Search and type filters affect the transaction list and CSV export only.

Optional browser test from the project directory

    python -m pip install playwright
    python -m playwright install chromium
    python browser_test.py
