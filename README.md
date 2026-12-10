# 💰 Financial Planner — Frontend

> A modern, production-grade Angular 20 personal finance tracking application with glassmorphism UI, Angular Signals state management, and deep integration with a .NET 10 backend.

## Tech Stack

| Technology | Purpose |
|------------|---------|
| **Angular 20** | Frontend framework (Standalone Components, OnPush, Signals) |
| **PrimeNG** | UI component library (tables, forms, charts, datepicker, dialogs) |
| **PrimeFlex** | Responsive CSS utility grid |
| **Chart.js** | Dashboard doughnut chart |
| **XLSX / CSV** | Excel import for bulk transaction entry |

## Architecture

Standalone components everywhere — no NgModules. The app is split into:

```
src/app/
├── core/           # Guards, interceptors, layout shells, services, state
├── features/       # All page-level components, organized by domain
│   ├── public/     # Landing pages (home, blog, features, about, contact)
│   ├── auth/       # Forgot/reset/change password flows
│   ├── dashboard/  # Dashboard page + DashboardStateService
│   ├── accounts/   # Account list + form
│   ├── categories/ # Category form (reused for both category types)
│   ├── transactions/ # Transaction list + Bulk Add page
│   ├── settings/   # Settings page
│   └── support/    # Feedback/support form
└── shared/         # Reusable data-table component, column definitions
```

## Running Locally

```bash
npm install
npx ng serve -o
```

The app proxies API calls to `http://localhost:5000` (configurable in `proxy.conf.json`).

## Key Design Patterns

- **Signals** for all reactive state — no RxJS Subjects in components
- **OnPush** change detection on every component
- **GenericCrudService** — one service handles all CRUD for any entity
- **ResourcePage** — one generic list page component driven by route `data` config
- **HTTP Interceptor** — silently attaches Bearer token, auto-refreshes on 401

## Environment

Copy `src/environments/environment.template.ts` to `environment.ts` and fill in the API base URL.

## Account summaries and EPF

- Open **Accounts → Bank → Overview** for bank balances and low-balance alerts. The account list has summaries for Bank, Cards, Loans, Wallets & Cash, and Investments.
- Set **How should this count?** in account settings to identify spendable cash, emergency funds, or money held for someone else. Held balances stay visible on their account cards and are excluded from personal totals.
- Open **Cards → Debit Cards** for bank-linked debit cards and **Cards → Limits & Bills** for credit card utilisation and bill details.
- Under **Investments → Portfolio & SIPs**, choose **EPF** when adding a holding or use **Update value** on an existing EPF holding. Enter the employee EPF, employer EPF, and pension EPS totals from the passbook. Use the EPF balance including interest as the holding value. EPS contributions are shown separately.

## Calculators and categories

- Under **Investments**, open **What-ifs** to project portfolio growth from current holdings and SIPs.
- Under **Wallets & Cash**, open **What-ifs** to compare cashback wallets for a bill.
- Under **Insurance**, use **Term calculator** to estimate a cover gap or **Health calculator** to estimate your out-of-pocket cost for one hospital claim.
- In **Goals**, open **Goal Calculator** to estimate monthly savings and compare scenarios starting from a saved goal or a manual target.
- The **Categories** sidebar group contains links to **Account Categories** and **Transaction Categories**.

## Smart Auto-Categorization & Account Security

- **Auto-Categorization**: `CategorySuggestionService` loads `/api/transactions/category-hints` and suggests categories & merchants as you type across **Single**, **Bulk** (including Excel import), and **Quick Add** without overwriting manual selections.
- **Security Setup Prompt & DB-Synced Changelog**: Signed-in users without both a Security Passcode and Authenticator (TOTP) receive a non-intrusive setup dialog, and dismissed "What's new" release IDs are persisted in the database via `Auth/security-status`.

## Releasing

Use Conventional Commits and preview the app version with `npm run release:dry`. The API repository owns release notes and database migrations. Push the API changes before the UI changes and follow the [release guide](https://github.com/FinPlannerApp/api/blob/main/docs/RELEASE_NOTES.md) for deployment checks.
