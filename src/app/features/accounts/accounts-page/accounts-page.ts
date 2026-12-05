import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { AccountState } from '../../../core/state/account-state.service';
import { GenericApi } from '../../../core/services/generic-api';
import { Account, CashRole, isBankAccount, isOwnMoney } from '../account';
import { AccountForm } from '../account-form/account-form';
import { AdjustBalance } from '../adjust-balance/adjust-balance';
import { NotificationService } from '../../../core/services/notification.service';
import { BreadcrumbService } from '../../../core/layout/breadcrumb.service';
import { Category, AccountCategory } from '../../categories/category';
import { firstValueFrom } from 'rxjs';

export interface CategoryFilterOption {
  label: string;
  value: string;
  icon: string;
}

export type { AccountScope } from '../accounts-tabs';

export interface CashbackWalletSummary {
  paymentAppName: string;
  currentBalance: number;
  rupeeValue: number;
  walletType: number;
  pointsToRupeeRatio: number;
  expiryMode: number;
  expiryDuration?: number | null;
  status: number;
  expiringIn30Days: number;
  expiringIn7Days: number;
  nextExpiryDate?: string | null;
}

import { EmptyState } from '../../../shared/components/empty-state/empty-state';
import { PayCcBill } from '../pay-cc-bill/pay-cc-bill';
import { RecordCcBill } from '../record-cc-bill/record-cc-bill';
import { AccountType, DebitCard, LoanInterestType } from '../../../core/models/account-type.model';
import { loanProgress, LoanProgressSummary, yearsMonths } from '../../../core/utils/debt-math';
import { ModuleTabs } from '../../../shared/components/module-tabs/module-tabs';
import { AccountScope, routeForScope, tabsForScope } from '../accounts-tabs';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { CardIdentity } from '../card-identity';
import { CcAccountCard } from '../cards/cc-account-card';
import { LoanAccountCard } from '../cards/loan-account-card';
import { BankAccountCard } from '../cards/bank-account-card';
import { SearchField } from '../../../shared/components/search-field/search-field';

@Component({
  selector: 'app-accounts-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ModuleTabs, EmptyState, CardIdentity, CcAccountCard, LoanAccountCard, BankAccountCard, SearchField, ...sharedPrimeModules],
  templateUrl: './accounts-page.html',
  providers: [DialogService, ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccountsPage implements OnInit {
  public accountState = inject(AccountState);
  private api = inject(GenericApi);
  private route = inject(ActivatedRoute);
  private categoryService = inject(Category);
  private dialogService = inject(DialogService);
  private confirmationService = inject(ConfirmationService);
  private notificationService = inject(NotificationService);
  private breadcrumbService = inject(BreadcrumbService);
  private router = inject(Router);

  // State & Filter Signals
  readonly tabs = computed(() => tabsForScope(this.accountScope()));
  readonly returnUrl = computed(() => routeForScope(this.accountScope()));
  readonly ym = yearsMonths;
  readonly LoanInterestType = LoanInterestType;
  private userSettings = inject(UserSettingsService);
  /** From Account settings → Hide balances; the eye button reveals temporarily. */
  hideBalancesSetting = signal(false);
  revealed = signal(false);
  hidden = computed(() => this.hideBalancesSetting() && !this.revealed());

  accountScope = signal<AccountScope>('all');
  scopeTitle = computed(() => {
    switch (this.accountScope()) {
      case 'bank': return 'Bank Accounts';
      case 'card': return 'Cards';
      case 'loan': return 'Loans';
      case 'wallet': return 'Wallets & Cash';
      case 'investment': return 'Investments';
      default: return 'Accounts & Balances';
    }
  });

  searchTerm = signal<string>('');
  selectedCategoryFilter = signal<string>('all'); // 'all' or category ID/name
  viewMode = signal<'grid' | 'table'>('grid');
  sortBy = signal<'name' | 'balance_desc' | 'balance_asc' | 'category'>('balance_desc');
  ref: DynamicDialogRef | null = null;
  userCategories = signal<AccountCategory[]>([]);
  cashbackWallets = signal<CashbackWalletSummary[]>([]);

  sortOptions = [
    { label: 'Highest Balance', value: 'balance_desc' },
    { label: 'Lowest Balance', value: 'balance_asc' },
    { label: 'Account Name', value: 'name' },
    { label: 'Category', value: 'category' }
  ];

  // Dynamic category filter options created directly from user's account categories
  categoryFilterOptions = computed<CategoryFilterOption[]>(() => {
    const options: CategoryFilterOption[] = [
      { label: 'All Categories', value: 'all', icon: 'pi pi-th-large' }
    ];

    const cats = this.userCategories();
    cats.forEach(cat => {
      options.push({
        label: cat.name,
        value: cat.id ? cat.id.toString() : cat.name,
        icon: this.getCategoryIconByName(cat.name)
      });
    });

    return options;
  });

  // Computed Financial Overview KPIs
  rawAccounts = this.accountState.accounts;
  isLoading = this.accountState.isLoading;

  scopedAccounts = computed(() => {
    const scope = this.accountScope();
    const list = this.rawAccounts();
    if (scope === 'all') return list;
    return list.filter(a => {
      const catLower = (a.accountCategoryName || '').toLowerCase();
      const hasLegacyType = a.accountType == null || a.accountType === AccountType.Other;
      if (scope === 'bank') return isBankAccount(a);
      if (scope === 'card') return hasLegacyType ? this.isCreditCard(a) : a.accountType === AccountType.CreditCard;
      if (scope === 'loan') return hasLegacyType ? this.isLoanAccount(a) : a.accountType === AccountType.Loan;
      if (scope === 'wallet') return !this.isCreditCard(a) && !this.isLoanAccount(a) && a.accountType !== AccountType.Bank && a.accountType !== AccountType.Investment &&
        (a.accountType === AccountType.Cash || catLower.includes('cash') || catLower.includes('wallet') || catLower.includes('upi') || catLower.includes('prepaid') || catLower.includes('pay'));
      if (scope === 'investment') return a.accountType === AccountType.Investment ||
        (hasLegacyType && (catLower.includes('investment') || catLower.includes('stock') || catLower.includes('fund')));
      return true;
    });
  });

  filteredCashbackWallets = computed(() => {
    const scope = this.accountScope();
    if (scope !== 'all' && scope !== 'wallet') return [];
    if (scope === 'all' && this.selectedCategoryFilter() !== 'all') {
      const catFilter = this.selectedCategoryFilter().toLowerCase();
      if (!catFilter.includes('wallet') && !catFilter.includes('cash')) return [];
    }
    let list = this.cashbackWallets().filter(w => w.status !== 2);
    const query = this.searchTerm().trim().toLowerCase();
    if (query) {
      list = list.filter(w =>
        w.paymentAppName.toLowerCase().includes(query) ||
        'cashback wallet'.includes(query)
      );
    }
    const sort = this.sortBy();
    list.sort((a, b) => {
      if (sort === 'balance_desc') return b.currentBalance - a.currentBalance;
      if (sort === 'balance_asc') return a.currentBalance - b.currentBalance;
      return a.paymentAppName.localeCompare(b.paymentAppName);
    });
    return list;
  });

  readonly summaryAmounts = computed(() => {
    const scoped = this.scopedAccounts();
    const owned = scoped.filter(isOwnMoney);
    const sumBalances = (accounts: Account[]) => accounts.reduce((total, account) => total + account.balance, 0);
    const ownedBalance = sumBalances(owned);

    switch (this.accountScope()) {
      case 'bank': {
        const spendable = owned.filter(account => !account.isLiability &&
          ((account.cashRole ?? CashRole.Auto) === CashRole.Auto || account.cashRole === CashRole.Spendable));
        const emergency = owned.filter(account => !account.isLiability && account.cashRole === CashRole.EmergencyFund);
        const held = scoped.filter(account => !isOwnMoney(account));
        return [
          { label: 'Your bank balance', amount: ownedBalance },
          { label: 'Spendable cash', amount: sumBalances(spendable) },
          { label: 'Emergency funds', amount: sumBalances(emergency) },
          ...(held.length ? [{ label: 'Held for someone else', amount: sumBalances(held) }] : []),
        ];
      }
      case 'card':
        return [
          { label: 'Card balances owed', amount: owned.reduce((total, a) => total + Math.max(0, -a.balance), 0) },
          { label: 'Bills remaining', amount: owned.reduce((total, a) => {
            const details = a.creditCardDetails;
            return total + (details?.isPaid || details?.latestBillIsPaid ? 0 : Math.max(0, details?.remainingBillAmount ?? 0));
          }, 0) },
        ];
      case 'loan':
        return [{
          label: 'Outstanding principal',
          amount: owned.reduce((total, a) => total + (this.getLoanSummary(a)?.outstandingPrincipal ?? Math.abs(a.balance)), 0),
        }];
      case 'wallet':
        return [
          { label: 'Wallet & cash balances', amount: ownedBalance },
          { label: 'Cashback value', amount: this.filteredCashbackWallets().reduce((total, wallet) => total + wallet.rupeeValue, 0) },
        ];
      case 'investment':
        return [{ label: 'Investment account balances', amount: ownedBalance }];
      default: {
        const assets = sumBalances(owned.filter(a => !this.isLiabilityAccount(a) && a.balance > 0));
        const liabilities = owned.reduce((total, a) =>
          total + (this.isLiabilityAccount(a) || a.balance < 0 ? Math.abs(a.balance) : 0), 0);
        return [
          { label: 'Net worth', amount: assets - liabilities },
          { label: 'Assets', amount: assets },
          { label: 'Liabilities & debt', amount: liabilities },
        ];
      }
    }
  });

  totalAccountsCount = computed(() => this.scopedAccounts().length + this.filteredCashbackWallets().length);

  // Filtered & Sorted Accounts List
  filteredAccounts = computed(() => {
    let list = [...this.scopedAccounts()];

    // Search filter
    const query = this.searchTerm().trim().toLowerCase();
    if (query) {
      list = list.filter(a =>
        a.name.toLowerCase().includes(query) ||
        (a.accountCategoryName && a.accountCategoryName.toLowerCase().includes(query))
      );
    }

    // Category filter (only when viewing all accounts)
    const catFilter = this.selectedCategoryFilter();
    if (this.accountScope() === 'all' && catFilter !== 'all') {
      const catId = parseInt(catFilter, 10);
      if (!isNaN(catId)) {
        list = list.filter(a => a.accountCategoryId === catId);
      } else {
        list = list.filter(a => a.accountCategoryName && a.accountCategoryName.toLowerCase() === catFilter.toLowerCase());
      }
    }

    // Sort
    const sort = this.sortBy();
    list.sort((a, b) => {
      if (sort === 'balance_desc') return b.balance - a.balance;
      if (sort === 'balance_asc') return a.balance - b.balance;
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'category') return (a.accountCategoryName || '').localeCompare(b.accountCategoryName || '');
      return 0;
    });

    return list;
  });

  async ngOnInit(): Promise<void> {
    this.route.data.subscribe(data => {
      const scope = (data['accountScope'] as AccountScope) ?? 'all';
      this.accountScope.set(scope);
      this.breadcrumbService.setItems([
        { label: this.scopeTitle() }
      ]);
    });

    // Handle soft refresh from breadcrumb button
    this.breadcrumbService.refresh$.subscribe(() => {
      this.refreshData();
    });

    this.userSettings.getAccounts().then(s => this.hideBalancesSetting.set(s.hideBalances)).catch(() => { /* default: shown */ });

    await Promise.all([
      this.loadCategories(),
      this.loadCashbackWallets(),
      this.accountState.loadAccounts()
    ]);
  }

  async loadCashbackWallets(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.get<CashbackWalletSummary[]>('Accounts/payment-app-wallets?includeRecent=false'));
      if (res.isSuccess) {
        this.cashbackWallets.set(res.value ?? []);
      }
    } catch {
      // Non-critical wallets load
    }
  }

  selectedWallet = signal<CashbackWalletSummary | null>(null);
  walletManageOpen = signal(false);
  walletAdjustBalance = signal<number | null>(null);
  walletSaving = signal(false);

  openWalletManage(wallet: CashbackWalletSummary, ev?: Event): void {
    ev?.stopPropagation();
    this.selectedWallet.set(wallet);
    this.walletAdjustBalance.set(wallet.currentBalance);
    this.walletManageOpen.set(true);
  }

  async saveWalletAdjustment(): Promise<void> {
    const w = this.selectedWallet();
    const bal = this.walletAdjustBalance();
    if (!w || bal === null || bal < 0 || this.walletSaving()) return;
    this.walletSaving.set(true);
    try {
      const res = await firstValueFrom(this.api.post<number>('Accounts/payment-app-wallets/adjust', {
        paymentAppName: w.paymentAppName,
        balance: bal,
        expectedBalance: w.currentBalance
      }));
      if (!res.isSuccess) throw new Error(res.error?.description || 'Could not update wallet balance.');
      this.notificationService.showSuccess('Cashback wallet balance updated.');
      this.walletManageOpen.set(false);
      await this.loadCashbackWallets();
    } catch (err: any) {
      this.notificationService.showError(err?.message || 'Could not update wallet balance.');
      await this.loadCashbackWallets();
    } finally {
      this.walletSaving.set(false);
    }
  }

  openCashbackWallets(): void {
    this.walletManageOpen.set(false);
    this.router.navigate(['/app/cashback-wallets']);
  }

  async loadCategories(): Promise<void> {
    try {
      const cats = await firstValueFrom(this.categoryService.getAccountCategories());
      if (cats) {
        this.userCategories.set(cats);
      }
    } catch {
      // Non-critical categories load
    }
  }

  async refreshData(): Promise<void> {
    await Promise.all([
      this.loadCategories(),
      this.loadCashbackWallets(),
      this.accountState.refresh()
    ]);
  }

  isLoanAccount(acc: Account): boolean {
    if (acc.accountType === AccountType.Loan || acc.loanDetails != null) return true;
    const catLower = (acc.accountCategoryName || '').toLowerCase();
    return catLower.includes('loan') || catLower.includes('mortgage') || catLower.includes('emi');
  }

  getLoanSummary(acc: Account): LoanProgressSummary | null {
    const d = acc.loanDetails;
    if (!d) return null;
    return loanProgress({
      principal: d.principalAmount,
      annualRate: d.interestRate,
      emiAmount: d.emiAmount,
      tenureMonths: d.tenureMonths,
      startDate: d.startDate,
      interestType: d.interestType ?? LoanInterestType.ReducingBalance,
      recordedBalance: acc.balance
    });
  }

  debitCardExpiryStatus(card: DebitCard): 'expired' | 'soon' | 'ok' | null {
    if (!card?.expiryMonth || !card?.expiryYear) return null;
    const expEnd = new Date(card.expiryYear, card.expiryMonth, 0, 23, 59, 59);
    const now = new Date();
    if (expEnd < now) return 'expired';
    const diffDays = (expEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays <= 90 ? 'soon' : 'ok';
  }

  formatDebitExpiry(m?: number | null, y?: number | null): string | null {
    if (!m || !y) return null;
    return `${String(m).padStart(2, '0')}/${y}`;
  }

  isLiabilityAccount(acc: Account): boolean {
    if (acc.isLiability) return true;
    const catLower = (acc.accountCategoryName || '').toLowerCase();
    return catLower.includes('card') || catLower.includes('credit') || catLower.includes('loan') || catLower.includes('mortgage') || catLower.includes('debt');
  }

  getCategoryIconByName(catName: string): string {
    const lower = (catName || '').toLowerCase();
    if (lower.includes('card') || lower.includes('credit')) return 'pi pi-credit-card';
    if (lower.includes('bank') || lower.includes('savings') || lower.includes('checking')) return 'pi pi-wallet';
    if (lower.includes('cash') || lower.includes('wallet')) return 'pi pi-money-bill';
    if (lower.includes('loan') || lower.includes('debt') || lower.includes('mortgage')) return 'pi pi-building-columns';
    if (lower.includes('investment') || lower.includes('stock')) return 'pi pi-chart-line';
    return 'pi pi-box';
  }

  getAccountIcon(acc: Account): string {
    return this.getCategoryIconByName(acc.accountCategoryName || '');
  }

  getAccountBadgeColor(acc: Account): { bg: string, text: string, border: string, badgeSeverity: 'success' | 'warn' | 'danger' | 'info' | 'secondary' } {
    const catLower = (acc.accountCategoryName || '').toLowerCase();
    if (catLower.includes('card') || catLower.includes('credit')) {
      return { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/20', badgeSeverity: 'warn' };
    }
    if (catLower.includes('loan') || catLower.includes('debt')) {
      return { bg: 'bg-amber-500/10', text: 'text-amber-400', border: 'border-amber-500/20', badgeSeverity: 'danger' };
    }
    if (catLower.includes('bank') || catLower.includes('savings')) {
      return { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/20', badgeSeverity: 'success' };
    }
    if (catLower.includes('cash') || catLower.includes('wallet')) {
      return { bg: 'bg-cyan-500/10', text: 'text-cyan-400', border: 'border-cyan-500/20', badgeSeverity: 'info' };
    }
    return { bg: 'bg-blue-500/10', text: 'text-blue-400', border: 'border-blue-500/20', badgeSeverity: 'secondary' };
  }

  openCreateForm(): void {
    this.ref = this.dialogService.open(AccountForm, {
      header: 'Create New Account',
      width: '560px',
      style: { maxWidth: '94vw' },
      modal: true,
      closable: true,
      dismissableMask: false
    });

    if (this.ref) {
      this.ref.onClose.subscribe((result: boolean) => {
        if (result) {
          this.refreshData();
        }
      });
    }
  }



  openSettings(acc: Account): void {
    this.router.navigate(['/app/accounts', acc.id, 'settings'], { state: { returnTo: this.returnUrl() } });
  }

  /** The whole card opens the account's transactions; inner buttons/links keep their own action. */
  onCardClick(ev: Event, acc: Account): void {
    if ((ev.target as HTMLElement).closest('button, a, input, .p-button, .p-select')) return;
    this.viewTransactions(acc);
  }

  viewTransactions(acc: Account): void {
    this.router.navigate(['/app/accounts', acc.id, 'transactions'], { state: { returnTo: this.returnUrl() } });
  }

  openCcPaymentHistory(acc: Account): void {
    this.viewTransactions(acc);
  }

  isCreditCard(acc: Account): boolean {
    if (acc.accountType === AccountType.CreditCard) return true;
    if (acc.creditCardDetails != null) return true;
    const catLower = (acc.accountCategoryName || '').toLowerCase();
    return catLower.includes('credit') || (catLower.includes('card') && !catLower.includes('debit'));
  }

  isCreditCardPaid(acc: Account): boolean {
    if (!this.isCreditCard(acc)) return true;
    const details = acc.creditCardDetails;

    // 1. Check backend-computed isPaid
    if (details?.isPaid !== undefined && details.isPaid !== null) {
      return details.isPaid;
    }

    // 2. Check if latest recorded bill is marked paid
    if (details?.latestBillIsPaid) {
      return true;
    }

    // 3. Check if remaining bill amount is 0 or less
    if (details?.remainingBillAmount !== undefined && details.remainingBillAmount !== null) {
      if (details.remainingBillAmount <= 0) return true;
    }

    // 4. Check if total payments for cycle cover the bill
    if (details?.latestBillAmount && details.latestBillAmount > 0 && details.totalPaidForCycle !== undefined && details.totalPaidForCycle !== null) {
      if (details.totalPaidForCycle >= details.latestBillAmount) return true;
    }

    // 5. If balance is zero or positive (no debt)
    if (acc.balance >= 0) {
      return true;
    }

    return false;
  }

  isPostBillDate(acc: Account): boolean {
    if (!this.isCreditCard(acc)) return false;
    const details = acc.creditCardDetails;
    if (!details?.statementClosingDate) return true;

    try {
      const stmtDate = new Date(details.statementClosingDate);
      if (isNaN(stmtDate.getTime())) return true;

      const billDay = stmtDate.getDate();
      const today = new Date();
      const todayDay = today.getDate();

      // If current day of month is on or after the bill closing day,
      // statement has closed for this monthly cycle
      if (todayDay >= billDay) return true;

      // If before bill closing day, but cycle bill wasn't set or remains unpaid
      if (!details.latestBillAmount || !details.latestBillIsPaid) return true;

      return false;
    } catch {
      return true;
    }
  }

  openRecordCcBill(acc: Account): void {
    const details = acc.creditCardDetails;
    this.ref = this.dialogService.open(RecordCcBill, {
      header: `Set CC Bill Amount — ${acc.name}`,
      width: '90%',
      style: { maxWidth: '480px' },
      modal: true,
      closable: true,
      data: {
        accountId: acc.id,
        accountName: acc.name,
        billAmount: details?.latestBillAmount ?? null,
        minimumDue: details?.minimumDueAmount ?? null,
        dueDate: details?.dueDate ? new Date(details.dueDate) : null
      }
    });

    if (this.ref) {
      this.ref.onClose.subscribe(async (result: boolean) => {
        if (result) {
          await this.refreshData();
        }
      });
    }
  }

  remainingMinimumDue(acc: Account): number {
    const details = acc.creditCardDetails;
    const remaining = Math.max(0, (details?.minimumDueAmount ?? 0) - (details?.totalPaidForCycle ?? 0));
    return Math.min(remaining, details?.remainingBillAmount ?? remaining);
  }

  openPayCcBillModal(acc: Account): void {
    const details = acc.creditCardDetails;
    let outstanding = 0;
    if (details?.remainingBillAmount !== undefined && details.remainingBillAmount !== null && details.remainingBillAmount > 0) {
      outstanding = details.remainingBillAmount;
    } else if (details?.latestBillAmount && !details.latestBillIsPaid) {
      outstanding = details.latestBillAmount;
    } else {
      outstanding = Math.max(0, -acc.balance);
    }

    this.ref = this.dialogService.open(PayCcBill, {
      header: `1-Tap Settlement — ${acc.name}`,
      width: '92vw',
      styleClass: 'max-w-2xl text-left pay-cc-dialog',
      breakpoints: {
        '960px': '90vw',
        '640px': '95vw'
      },
      modal: true,
      data: {
        accountId: acc.id,
        accountName: acc.name,
        outstandingBalance: outstanding
      }
    });
  }

}
