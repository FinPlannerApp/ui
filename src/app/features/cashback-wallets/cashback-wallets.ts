import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PaginatorModule } from 'primeng/paginator';
import { firstValueFrom } from 'rxjs';
import { sharedPrimeModules } from '../../shared/prime-imports';
import { GenericApi, PaginatedResult } from '../../core/services/generic-api';
import { NotificationService } from '../../core/services/notification.service';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { WALLET_TABS } from '../accounts/accounts-tabs';

export interface WalletLedgerEntry {
  id: number;
  amount: number;
  type: string; // "Earned" | "Applied" | "Expired" | "Reversal" | "Refund"
  date: string;
  expiresAt?: string | null;
  source?: string | null;
  notes?: string | null;
  creditCardPaymentId: number | null;
}

export interface PaymentAppWallet {
  paymentAppName: string;
  currentBalance: number;
  rupeeValue: number;
  walletType: number; // 0=Cash, 1=Points, 2=Promotional
  pointsToRupeeRatio: number;
  expiryMode: number; // 0=Lifetime, 1=FixedDays, 2=FixedMonths, 3=FixedYears, 4=Unknown
  expiryDuration?: number | null;
  status: number; // 0=Active, 1=Inactive, 2=Archived
  expiringIn30Days: number;
  expiringIn7Days: number;
  nextExpiryDate?: string | null;
  totalEarned: number;
  totalApplied: number;
  totalExpired: number;
  earnedThisMonth: number;
  usedThisMonth: number;
  minBillAmount?: number | null;
  maxRedemptionAmount?: number | null;
  maxRedemptionPercent?: number | null;
  convenienceFee?: number | null;
  expectedNewCashbackPercent?: number | null;
  eligibleCategories?: string | null;
  notes?: string | null;
  lastVerifiedAt?: string | null;
}

export interface WalletRecommendation {
  paymentAppName: string;
  walletType: number;
  availableRupeeValue: number;
  cashbackUsable: number;
  expectedNewCashback: number;
  convenienceFee: number;
  payFromPocket: number;
  netBenefit: number;
  nextExpiryDate?: string | null;
  daysUntilExpiry?: number | null;
  eligibilityNote?: string | null;
  isEligible: boolean;
}

@Component({
  selector: 'app-cashback-wallets',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginatorModule, ModuleTabs, ...sharedPrimeModules],
  templateUrl: './cashback-wallets.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CashbackWallets implements OnInit {
  readonly tabs = WALLET_TABS;
  private api = inject(GenericApi);
  private notificationService = inject(NotificationService);

  wallets = signal<PaymentAppWallet[]>([]);
  isLoading = signal(true);
  showArchived = signal(false);
  expandedApp = signal<string | null>(null);
  history = signal<PaginatedResult<WalletLedgerEntry> | null>(null);
  walletOffset = signal(0);
  historyLoading = signal(false);
  private historyRequest = 0;

  // Balance adjustment inline
  editing = signal<PaymentAppWallet | null>(null);
  balance = signal<number | null>(null);
  saving = signal(false);

  // Add / Edit Wallet Profile Dialog
  profileDialogOpen = signal(false);
  profileSaving = signal(false);
  profileForm = {
    originalPaymentAppName: null as string | null,
    paymentAppName: '',
    walletType: 0,
    pointsToRupeeRatio: 1.0,
    expiryMode: 0,
    expiryDuration: null as number | null,
    status: 0,
    minBillAmount: null as number | null,
    maxRedemptionAmount: null as number | null,
    maxRedemptionPercent: null as number | null,
    convenienceFee: null as number | null,
    expectedNewCashbackPercent: null as number | null,
    eligibleCategories: '',
    notes: '',
    initialBalance: null as number | null
  };

  // Record Transaction Dialog
  txDialogOpen = signal(false);
  txSaving = signal(false);
  txForm = {
    paymentAppName: '',
    type: 0, // 0=Earned, 1=Applied, 2=Expired, 3=Reversal, 4=Refund
    amount: null as number | null,
    source: '',
    notes: '',
    expiresAt: null as Date | null
  };

  // Smart Optimiser
  optBillAmount = signal<number | null>(1500);
  optCategory = signal<string>('');
  optMode = signal<'MaxSavings' | 'EarliestExpiry' | 'MinOutOfPocket'>('MaxSavings');
  optLoading = signal(false);
  recommendations = signal<WalletRecommendation[]>([]);

  readonly walletTypeOptions = [
    { label: 'Cashback (₹)', value: 0 },
    { label: 'Reward Points', value: 1 },
    { label: 'Promotional Credits', value: 2 }
  ];

  readonly expiryModeOptions = [
    { label: 'Lifetime (No Expiry)', value: 0 },
    { label: 'Expires after X Days', value: 1 },
    { label: 'Expires after X Months', value: 2 },
    { label: 'Expires after X Years', value: 3 },
    { label: 'Unknown', value: 4 }
  ];

  readonly statusOptions = [
    { label: 'Active', value: 0 },
    { label: 'Inactive', value: 1 },
    { label: 'Archived', value: 2 }
  ];

  readonly txTypeOptions = [
    { label: 'Earned (+)', value: 0 },
    { label: 'Utilised / Paid (−)', value: 1 },
    { label: 'Refund (+)', value: 4 },
    { label: 'Reversal (−)', value: 3 },
    { label: 'Expired (−)', value: 2 }
  ];

  readonly optimiserModeOptions = [
    { label: 'Maximum Net Savings', value: 'MaxSavings' },
    { label: 'Earliest Expiry First', value: 'EarliestExpiry' },
    { label: 'Minimum Out-of-Pocket', value: 'MinOutOfPocket' }
  ];

  filteredWallets = computed(() => {
    const list = this.wallets();
    return this.showArchived() ? list : list.filter(w => w.status !== 2);
  });

  visibleWallets = computed(() => this.filteredWallets().slice(this.walletOffset(), this.walletOffset() + 10));

  activeWalletsCount = computed(() => this.wallets().filter(w => w.status === 0).length);
  totalAcrossApps = computed(() => this.wallets().filter(w => w.status !== 2).reduce((s, w) => s + w.rupeeValue, 0));
  totalEarnedThisMonth = computed(() => this.wallets().reduce((s, w) => s + w.earnedThisMonth, 0));
  totalUsedThisMonth = computed(() => this.wallets().reduce((s, w) => s + w.usedThisMonth, 0));
  totalExpiring30d = computed(() => this.wallets().filter(w => w.status === 0).reduce((s, w) => s + w.expiringIn30Days, 0));
  totalExpiredLifetime = computed(() => this.wallets().reduce((s, w) => s + w.totalExpired, 0));
  expiringWallets = computed(() => this.wallets().filter(w => w.status === 0 && w.expiringIn30Days > 0));

  async ngOnInit(): Promise<void> {
    await this.load();
    void this.runOptimiser();
  }

  private async load(): Promise<void> {
    this.isLoading.set(true);
    try {
      const result = await firstValueFrom(this.api.get<PaymentAppWallet[]>('Accounts/payment-app-wallets?includeRecent=false'));
      if (result.isSuccess) {
        this.wallets.set(result.value ?? []);
      }
    } catch {
      this.notificationService.showError('Could not load cashback wallet data.');
    } finally {
      this.isLoading.set(false);
    }
  }

  expiryLabel(w: PaymentAppWallet): string {
    if (w.expiryMode === 1 && w.expiryDuration) return `${w.expiryDuration}d validity`;
    if (w.expiryMode === 2 && w.expiryDuration) return `${w.expiryDuration}mo validity`;
    if (w.expiryMode === 3 && w.expiryDuration) return `${w.expiryDuration}yr validity`;
    if (w.expiryMode === 4) return 'Expiry unknown';
    return 'Lifetime';
  }

  daysUntil(dateStr?: string | null): number | null {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    return Math.max(0, Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
  }

  toggleExpanded(appName: string): void {
    const next = this.expandedApp() === appName ? null : appName;
    this.expandedApp.set(next);
    this.history.set(null);
    if (next) void this.loadHistory(next, 1);
  }

  async loadHistory(app: string, page: number): Promise<void> {
    const request = ++this.historyRequest;
    this.historyLoading.set(true);
    try {
      const result = await firstValueFrom(this.api.get<PaginatedResult<WalletLedgerEntry>>(
        `Accounts/payment-app-wallets/history?app=${encodeURIComponent(app)}&page=${page}`
      ));
      if (!result.isSuccess) throw new Error(result.error?.description);
      if (request === this.historyRequest && this.expandedApp() === app) this.history.set(result.value);
    } catch {
      if (request === this.historyRequest) this.notificationService.showError('Could not load wallet history.');
    } finally {
      if (request === this.historyRequest) this.historyLoading.set(false);
    }
  }

  edit(wallet: PaymentAppWallet): void {
    this.editing.set(wallet);
    this.balance.set(wallet.currentBalance);
  }

  async saveBalance(): Promise<void> {
    const wallet = this.editing();
    const balance = this.balance();
    if (!wallet || balance === null || balance < 0 || this.saving()) return;
    this.saving.set(true);
    try {
      const result = await firstValueFrom(this.api.post<number>('Accounts/payment-app-wallets/adjust', {
        paymentAppName: wallet.paymentAppName,
        balance,
        expectedBalance: wallet.currentBalance
      }));
      if (!result.isSuccess) throw new Error(result.error?.description || 'Could not update wallet balance.');
      this.editing.set(null);
      await this.load();
      if (this.expandedApp() === wallet.paymentAppName) await this.loadHistory(wallet.paymentAppName, 1);
      void this.runOptimiser();
      this.notificationService.showSuccess('Wallet balance updated.');
    } catch (error) {
      this.notificationService.showError(error instanceof Error ? error.message : 'Could not update wallet balance.');
      await this.load();
      const latest = this.wallets().find(item => item.paymentAppName === wallet.paymentAppName);
      this.editing.set(latest ?? null);
    } finally {
      this.saving.set(false);
    }
  }

  openAddWallet(): void {
    this.profileForm = {
      originalPaymentAppName: null,
      paymentAppName: '',
      walletType: 0,
      pointsToRupeeRatio: 1.0,
      expiryMode: 0,
      expiryDuration: null,
      status: 0,
      minBillAmount: null,
      maxRedemptionAmount: null,
      maxRedemptionPercent: null,
      convenienceFee: null,
      expectedNewCashbackPercent: null,
      eligibleCategories: '',
      notes: '',
      initialBalance: null
    };
    this.profileDialogOpen.set(true);
  }

  openEditWallet(w: PaymentAppWallet): void {
    this.profileForm = {
      originalPaymentAppName: w.paymentAppName,
      paymentAppName: w.paymentAppName,
      walletType: w.walletType,
      pointsToRupeeRatio: w.pointsToRupeeRatio || 1.0,
      expiryMode: w.expiryMode,
      expiryDuration: w.expiryDuration ?? null,
      status: w.status,
      minBillAmount: w.minBillAmount ?? null,
      maxRedemptionAmount: w.maxRedemptionAmount ?? null,
      maxRedemptionPercent: w.maxRedemptionPercent ?? null,
      convenienceFee: w.convenienceFee ?? null,
      expectedNewCashbackPercent: w.expectedNewCashbackPercent ?? null,
      eligibleCategories: w.eligibleCategories ?? '',
      notes: w.notes ?? '',
      initialBalance: null
    };
    this.profileDialogOpen.set(true);
  }

  async saveProfile(): Promise<void> {
    if (!this.profileForm.paymentAppName.trim() || this.profileSaving()) return;
    this.profileSaving.set(true);
    try {
      const res = await firstValueFrom(this.api.post<PaymentAppWallet>('Accounts/payment-app-wallets/upsert', {
        ...this.profileForm,
        paymentAppName: this.profileForm.paymentAppName.trim()
      }));
      if (!res.isSuccess) throw new Error(res.error?.description || 'Could not save wallet.');
      this.profileDialogOpen.set(false);
      this.notificationService.showSuccess('Wallet saved.');
      await this.load();
      void this.runOptimiser();
    } catch (err: any) {
      this.notificationService.showError(err?.message || 'Could not save wallet.');
    } finally {
      this.profileSaving.set(false);
    }
  }

  openRecordTx(w: PaymentAppWallet): void {
    this.txForm = {
      paymentAppName: w.paymentAppName,
      type: 0,
      amount: null,
      source: '',
      notes: '',
      expiresAt: null
    };
    this.txDialogOpen.set(true);
  }

  async saveTransaction(): Promise<void> {
    if (!this.txForm.paymentAppName || !this.txForm.amount || this.txForm.amount <= 0 || this.txSaving()) return;
    this.txSaving.set(true);
    try {
      const res = await firstValueFrom(this.api.post<WalletLedgerEntry>('Accounts/payment-app-wallets/transaction', {
        paymentAppName: this.txForm.paymentAppName,
        type: this.txForm.type,
        amount: this.txForm.amount,
        source: this.txForm.source || null,
        notes: this.txForm.notes || null,
        expiresAt: this.txForm.expiresAt ? this.txForm.expiresAt.toISOString() : null
      }));
      if (!res.isSuccess) throw new Error(res.error?.description || 'Could not record transaction.');
      this.txDialogOpen.set(false);
      this.notificationService.showSuccess('Wallet transaction recorded.');
      await this.load();
      if (this.expandedApp() === this.txForm.paymentAppName) await this.loadHistory(this.txForm.paymentAppName, 1);
      void this.runOptimiser();
    } catch (err: any) {
      this.notificationService.showError(err?.message || 'Could not record transaction.');
    } finally {
      this.txSaving.set(false);
    }
  }

  async runOptimiser(): Promise<void> {
    const amount = this.optBillAmount();
    if (!amount || amount <= 0) {
      this.recommendations.set([]);
      return;
    }
    this.optLoading.set(true);
    try {
      const res = await firstValueFrom(this.api.post<WalletRecommendation[]>('Accounts/payment-app-wallets/recommend', {
        billAmount: amount,
        category: this.optCategory().trim() || null,
        mode: this.optMode()
      }));
      if (res.isSuccess) {
        this.recommendations.set(res.value ?? []);
      }
    } catch {
      // ignore
    } finally {
      this.optLoading.set(false);
    }
  }
}
