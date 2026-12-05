import { CurrencyPipe, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { firstValueFrom } from 'rxjs';
import { GenericApi } from '../../core/services/generic-api';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { WALLET_TABS } from '../accounts/accounts-tabs';

interface WalletRecommendation {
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
  selector: 'app-cashback-wallet-what-if',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, CurrencyPipe, FormsModule, InputNumberModule, InputTextModule, ModuleTabs, NgClass, SelectModule],
  templateUrl: './cashback-wallet-what-if.html',
})
export class CashbackWalletWhatIf implements OnInit {
  private readonly api = inject(GenericApi);
  readonly tabs = WALLET_TABS;

  optBillAmount = signal<number | null>(1500);
  optCategory = signal<string>('');
  optMode = signal<'MaxSavings' | 'EarliestExpiry' | 'MinOutOfPocket'>('MaxSavings');
  optLoading = signal(false);
  recommendations = signal<WalletRecommendation[]>([]);

  readonly optimiserModeOptions = [
    { label: 'Maximum Net Savings', value: 'MaxSavings' },
    { label: 'Earliest Expiry First', value: 'EarliestExpiry' },
    { label: 'Minimum Out-of-Pocket', value: 'MinOutOfPocket' }
  ];

  ngOnInit(): void {
    void this.runOptimiser();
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
