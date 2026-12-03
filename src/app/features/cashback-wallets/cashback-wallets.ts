import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PaginatorModule } from 'primeng/paginator';
import { firstValueFrom } from 'rxjs';
import { sharedPrimeModules } from '../../shared/prime-imports';
import { GenericApi, PaginatedResult } from '../../core/services/generic-api';
import { NotificationService } from '../../core/services/notification.service';

export interface WalletLedgerEntry {
  amount: number;
  type: string; // "Earned" or "Applied"
  date: string;
  id: number;
  creditCardPaymentId: number | null;
}

export interface PaymentAppWallet {
  paymentAppName: string;
  currentBalance: number;
}

@Component({
  selector: 'app-cashback-wallets',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginatorModule, ...sharedPrimeModules],
  templateUrl: './cashback-wallets.html',
})
export class CashbackWallets implements OnInit {
  private api = inject(GenericApi);
  private notificationService = inject(NotificationService);

  wallets = signal<PaymentAppWallet[]>([]);
  isLoading = signal(true);
  expandedApp = signal<string | null>(null);
  totalAcrossApps = signal(0);
  history = signal<PaginatedResult<WalletLedgerEntry> | null>(null);
  walletOffset = signal(0);
  visibleWallets = computed(() => this.wallets().slice(this.walletOffset(), this.walletOffset() + 10));
  editing = signal<PaymentAppWallet | null>(null);
  balance = signal<number | null>(null);
  saving = signal(false);
  historyLoading = signal(false);
  private historyRequest = 0;

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.isLoading.set(true);
    try {
      const result = await firstValueFrom(this.api.get<PaymentAppWallet[]>('Accounts/payment-app-wallets?includeRecent=false'));
      if (result.isSuccess) {
        const wallets = result.value ?? [];
        this.wallets.set(wallets);
        this.totalAcrossApps.set(wallets.reduce((sum, w) => sum + w.currentBalance, 0));
      }
    } catch {
      this.notificationService.showError('Could not load cashback wallet data.');
    } finally {
      this.isLoading.set(false);
    }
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
}
