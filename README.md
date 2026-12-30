# Finora — Personal Finance and Expense Tracking System

The application source is in the `Personal-Finance-and-Expense-Tracking-System` subdirectory (the existing repository layout is retained).

## Start locally

```powershell
cd Personal-Finance-and-Expense-Tracking-System
python -m http.server 8000
```

Open http://localhost:8000 in your browser. Register a local account, sign in, then use the sidebar to access all eleven dashboards. You can also open the inner `index.html` directly in a modern browser, but localhost is recommended.

## Checks

From the application subdirectory, with Node.js 22 or later:

```powershell
npm run check
npm test
```

The included GitHub Actions workflow runs these checks plus the Playwright browser regression tests. See the inner README for features, security limitations, and browser test instructions.
