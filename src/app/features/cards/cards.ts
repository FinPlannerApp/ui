import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { GenericApi } from '../../core/services/generic-api';
import { AccountState } from '../../core/state/account-state.service';
import { AccountType } from '../../core/models/account-type.model';
import { sharedPrimeModules } from '../../shared/prime-imports';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { CARD_TABS } from '../accounts/accounts-tabs';

interface Card {
  accountId: number; name: string; limit: number | null; outstanding: number; utilisationPercent: number | null;
  remainingBill: number | null; dueDate: string | null; interestRate: number | null; avgMonthlySpend: number; purchases90d: number;
  months: { month: string; spend: number }[]; topCategories: { name: string; amount: number }[]; weekday: number[];
  biggest: { name: string; amount: number } | null;
}
interface Overview { cards: Card[]; totalLimit: number; totalOutstanding: number; utilisationPercent: number | null; }

export interface DebitCardView {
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
  selector: 'app-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, ModuleTabs, ...sharedPrimeModules],
  templateUrl: './cards.html',
})
export class Cards implements OnInit {
  private api = inject(GenericApi);
  private accountState = inject(AccountState);
  readonly tabs = CARD_TABS;

  data = signal<Overview | null>(null);
  loading = signal(true);
  failed = signal(false);
  readonly days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  creditCardMeta = computed(() => {
    const now = new Date();
    const map = new Map<number, { network: string | null; tier: string | null; last4: string | null; expiry: string | null; expiryStatus: 'expired' | 'soon' | 'ok' | null }>();
    for (const a of this.accountState.accounts()) {
      if (a.accountType !== AccountType.CreditCard || !a.creditCardDetails) continue;
      const d = a.creditCardDetails;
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
      map.set(a.id, {
        network: d.cardNetwork ?? null,
        tier: d.cardTier ?? null,
        last4: d.last4 ?? null,
        expiry: this.formatExpiry(m, y),
        expiryStatus
      });
    }
    return map;
  });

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

  label = (k: string) => new Date(k + '-01T00:00:00').toLocaleString('en-IN', { month: 'short' });
  maxOf = (xs: number[]) => Math.max(1, ...xs);
  maxSpend = (c: Card) => Math.max(1, ...c.months.map(m => m.spend));
  pct = (v: number, max: number) => v <= 0 ? 0 : Math.max(3, Math.round(v / max * 100));
  /** Under 30% is the commonly cited comfortable range; this is a rule of thumb, not a verdict. */
  utilClass = (p: number | null) => p === null ? '' : p >= 70 ? 'text-red-500' : p >= 30 ? 'text-amber-600' : 'text-green-600';
  worstDay = (c: Card) => { const m = Math.max(...c.weekday); return m > 0 ? this.days[c.weekday.indexOf(m)] : null; };

  ngOnInit(): void {
    void this.accountState.loadAccounts();
    this.load();
  }

  load() {
    this.loading.set(true); this.failed.set(false);
    this.api.get<Overview>('Forecast/cards').subscribe({
      next: r => { if (r.isSuccess) this.data.set(r.value as Overview); else this.failed.set(true); this.loading.set(false); },
      error: () => { this.failed.set(true); this.loading.set(false); },
    });
  }
}
