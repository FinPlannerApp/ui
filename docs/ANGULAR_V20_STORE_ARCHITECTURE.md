# FinPlanner UI — Angular v20 Feature Store & Component Architecture Plan

**Target Stack:** Angular `20.3.23` · PrimeNG `20.1.2` · Tailwind CSS `4.3.3` · Signals (`signal`, `computed`, `linkedSignal`, `rxResource`)

---

## 1. Current State Snapshot
- **Scale:** 255 `.ts` files, 95 `.html` files, 125 `@Component`s.
- **Signals adoption:** 762 `signal()` and 320 `computed()` calls across the codebase; 3 root stores in `src/app/core/state/` (`AccountState`, `DashboardState`, `DataSyncService`).
- **Key Bottlenecks:**
  1. **Monolithic Components:**
     - `features/split/split-group-detail/split-group-detail.ts` (1,872 TS / 1,207 HTML)
     - `features/public/blog/blog.ts` (1,099 TS, inline template)
     - `features/transactions/transaction-list/transaction-list.ts` (955 TS / 503 HTML)
     - `features/transactions/bulk-transaction-add/bulk-transaction-add.ts` (896 TS / 786 HTML)
     - `features/dashboard/dashboard/dashboard.html` (887 HTML / 287 TS)
     - `features/settings/settings/settings.ts` (496 TS / 809 HTML)
     - `features/investments/investments.ts` (240 TS / 414 HTML)
  2. **Change Detection:** 47 / 125 components still lack `ChangeDetectionStrategy.OnPush` (including `split-group-detail`, `bulk-transaction-add`, `settings`, `layout.ts`, and `shared/components/*`).
  3. **Unused Angular v20 Primitives:** `0` usages of `linkedSignal()` and `rxResource()` / `httpResource()`, only `1` `@defer` block (`dashboard.html`), `8` files still using `@Input()` / `@Output()` decorators, and `2` services using `BehaviorSubject` (`generic-crud.ts`, `session-sync.service.ts`).

---

## 2. Target Pattern: Feature Signal Store + Shell + Sub-Components
Without adding external dependencies (`@ngrx/signals` is not needed), each complex feature uses a route-scoped `@Injectable()` **Feature Store** provided in the feature shell's `providers: [FeatureStore]`:

```text
feature-shell/
  feature.store.ts          # @Injectable() provided on shell: private _state signals,
                            # public readonly/computed signals, rxResource/linkedSignal, actions
  feature-shell.ts / .html  # Thin shell (OnPush, providers: [FeatureStore], @defer tabs/dialogs)
  components/
    feature-list.ts/.html   # Injects FeatureStore directly (no prop drilling)
    feature-dialog.ts/.html # Injects FeatureStore directly, deferred until opened
```

### Rules for Every Refactored Feature
1. **Store owns all async calls & mutations** — components never inject `GenericApi` directly when a Feature Store exists.
2. **Every component uses `ChangeDetectionStrategy.OnPush`** and external `.html` templates.
3. **Signal `input()` / `output()`** instead of `@Input()` / `@Output()`.
4. **`@defer (on interaction / on viewport / on idle)`** for inactive tabs, heavy dialogs, and below-the-fold widgets.
5. **`linkedSignal()`** for state that resets when a parent selection changes (e.g., selected holding, active month, or edited expense).
6. **Zero `$any()` in templates** and typed interfaces instead of `any[]` signals.

---

## 3. Prioritized Decomposition Roadmap

### Phase 1 — `investments` (Quickest Clean Reference Implementation)
- **Current:** `investments.ts` (240 lines) / `investments.html` (414 lines).
- **Extract:**
  - `InvestmentsStore` (`overview`, `accounts`, `destAccounts`, `loading`/`saving`, `add`, `updateValuation`, `bulkUpdate`, `withdrawPreview/Confirm`).
  - `InvestmentAddDialog`, `InvestmentValuationDialog`, `InvestmentBulkValuationDialog`, `InvestmentWithdrawDialog` (loaded via `@defer`).

### Phase 2 — `bulk-transaction-add` (896 TS / 786 HTML)
- **Extract:**
  - `BulkTransactionStore` (`rows`, `accounts`, `categories`, `quickCards`, `hiddenCards`, batch defaults, validation & suspicious-row state).
  - `BulkQuickCardsBar`, `BulkGridTable` (desktop), `BulkCardList` (mobile), `BulkSaveConfirmDialog`, `BulkImportSummaryDialog`.

### Phase 3 — `settings` (496 TS / 809 HTML)
- **Extract:**
  - `SettingsStore` (`profile`, `sessions`, `securityStatus` for Passcode/TOTP, `preferences`, `monthStartDay`).
  - 5 deferred section components matching `activeSection()`: `SettingsProfileSection`, `SettingsAppearanceSection`, `SettingsPreferencesSection`, `SettingsDataSection`, `SettingsSystemSection`.

### Phase 4 — `transaction-list` (955 TS / 503 HTML)
- **Extract:**
  - `TransactionListStore` (uses `rxResource` keyed by `accountId()` for summary, buckets, CC breakdown, and statement cycles; owns `selectedIds` & filter state).
  - `AccountBucketsPanel`, `StatementCycleStrip`, `TransactionFilterBar`, `TransactionBulkToolbar`.

### Phase 5 — `split-group-detail` (1,872 TS / 1,207 HTML)
- **Extract:**
  - `SplitGroupDetailStore` (owns `group`, `expenses`, `balances`, `activity`, SignalR live updates, cursor pagination, and optimistic mutations).
  - `SplitExpenseList`, `SplitBalancesTab`, `SplitActivityTab`, `SplitExpenseDialog` + `SplitItemizeDialog`, `SplitSettleDialog`, `SplitQrDialog`, `SplitImportDialog` (`@defer` on tabs & dialogs).

### Phase 6 — `dashboard` (887 HTML) & Shared Cleanup
- Split `dashboard.html` into `DashboardModernView`, `@defer` `DashboardClassicView`, and `DashboardDetailDrawer`.
- Roll out `OnPush`, `input()`/`output()`, and replace `BehaviorSubject` in `generic-crud.ts` and `session-sync.service.ts` with `signal()`.
