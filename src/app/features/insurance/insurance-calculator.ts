import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { GenericApi } from '../../core/services/generic-api';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { INSURANCE_TABS } from './insurance-tabs';

const INCOME_KEY = 'fp.insurance.annualIncome';

@Component({
  selector: 'app-insurance-calculator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule, CurrencyPipe, FormsModule, InputNumberModule, ModuleTabs],
  templateUrl: './insurance-calculator.html',
})
export class InsuranceCalculator {
  readonly tabs = INSURANCE_TABS;
  readonly termMode = inject(ActivatedRoute).snapshot.data['calculator'] === 'term';
  readonly recordedTermCover = signal<number | null>(null);

  annualIncome: number | null = this.termMode ? this.readIncome() : null;
  term = { years: 20, inflation: 5, returnRate: 5, debts: 0, goals: 0, savings: 0, existingCover: 0 };
  health = { bill: null as number | null, years: 3, inflation: 6, excludedToday: 0, eligibleLimit: null as number | null, remainingCover: 0, deductible: 0, copay: 0 };

  constructor() {
    if (this.termMode) {
      inject(GenericApi).get<{ byKind: { kind: number; sumAssured: number }[] }>('Insurance/overview')
        .pipe(takeUntilDestroyed())
        .subscribe({
          next: response => {
            if (!response.isSuccess) return;
            this.recordedTermCover.set(response.value.byKind.find(item => item.kind === 1)?.sumAssured ?? null);
          },
          error: () => { /* Existing cover can still be entered manually. */ },
        });
    }
  }

  setIncome(amount: number | null): void {
    this.annualIncome = amount;
    try {
      if (amount && amount > 0) localStorage.setItem(INCOME_KEY, String(amount));
      else localStorage.removeItem(INCOME_KEY);
    } catch { /* Storage may be unavailable. */ }
  }

  private readIncome(): number | null {
    try {
      const amount = Number(localStorage.getItem(INCOME_KEY));
      return Number.isFinite(amount) && amount > 0 ? amount : null;
    } catch { return null; }
  }

  termEstimate() {
    const t = this.term;
    const years = Math.min(50, Math.max(0, Math.trunc(t.years ?? 0)));
    const inflation = 1 + (t.inflation ?? 0) / 100;
    const discount = 1 + (t.returnRate ?? 0) / 100;
    let incomePresentValue = 0;
    for (let year = 1; year <= years; year++) {
      incomePresentValue += (this.annualIncome ?? 0) * Math.pow(inflation / discount, year);
    }
    const needed = Math.max(0, incomePresentValue + (t.debts ?? 0) + (t.goals ?? 0) - (t.savings ?? 0));
    return { incomePresentValue, needed, gap: Math.max(0, needed - (t.existingCover ?? 0)) };
  }

  healthEstimate() {
    const h = this.health;
    const growth = Math.pow(1 + (h.inflation ?? 0) / 100, h.years ?? 0);
    const projectedBill = (h.bill ?? 0) * growth;
    const eligibleBeforeLimit = Math.max(0, projectedBill - (h.excludedToday ?? 0) * growth);
    const eligible = Math.min(eligibleBeforeLimit, h.eligibleLimit ?? eligibleBeforeLimit);
    const aboveDeductible = Math.max(0, eligible - (h.deductible ?? 0));
    const payout = Math.min(h.remainingCover ?? 0, aboveDeductible * (1 - (h.copay ?? 0) / 100));
    return { projectedBill, payout, outOfPocket: projectedBill - payout };
  }
}
