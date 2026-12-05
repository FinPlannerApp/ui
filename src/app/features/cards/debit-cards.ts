import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountState } from '../../core/state/account-state.service';
import { AccountType } from '../../core/models/account-type.model';
import { sharedPrimeModules } from '../../shared/prime-imports';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { CARD_TABS } from '../accounts/accounts-tabs';

interface DebitCardView {
  accountId: number;
  bankName: string;
  label: string | null;
  network: string;
  tier: string | null;
  last4: string | null;
  expiryMonth: number | null;
  expiryYear: number | null;
  expiryStatus: 'expired' | 'soon' | 'ok' | null;
}

@Component({
  selector: 'app-debit-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ModuleTabs, ...sharedPrimeModules],
  templateUrl: './debit-cards.html',
})
export class DebitCards implements OnInit {
  private accountState = inject(AccountState);
  readonly tabs = CARD_TABS;
  readonly loading = this.accountState.isLoading;

  debitCards = computed<DebitCardView[]>(() => {
    const now = new Date();
    const views: DebitCardView[] = [];
    for (const a of this.accountState.accounts()) {
      if (a.accountType !== AccountType.Bank || (a as any).isArchived || !a.debitCards?.length) continue;
      for (const d of a.debitCards) {
        const m = d.expiryMonth ?? null;
        const y = d.expiryYear ?? null;
        let expiryStatus: 'expired' | 'soon' | 'ok' | null = null;
        if (m && y) {
          const expEnd = new Date(y, m, 0, 23, 59, 59);
          if (expEnd < now) expiryStatus = 'expired';
          else {
            const diffDays = (expEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
            expiryStatus = diffDays <= 90 ? 'soon' : 'ok';
          }
        }
        views.push({
          accountId: a.id,
          bankName: a.name,
          label: d.label ?? null,
          network: d.cardNetwork || 'Debit Card',
          tier: d.cardTier ?? null,
          last4: d.last4 ?? null,
          expiryMonth: m,
          expiryYear: y,
          expiryStatus
        });
      }
    }
    return views;
  });

  formatExpiry = (m: number | null, y: number | null) => m && y ? `${String(m).padStart(2, '0')}/${y}` : null;

  ngOnInit(): void {
    void this.accountState.loadAccounts();
  }
}
