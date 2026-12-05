import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import { GenericApi } from '../../core/services/generic-api';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { INVESTMENT_TABS } from '../accounts/accounts-tabs';
import type { InvestmentOverview } from './investments';

type ProjectionOverview = Pick<InvestmentOverview, 'holdings' | 'totalValue' | 'monthlySipTotal' | 'portfolioXirrPercent'>;

@Component({
  selector: 'app-investment-what-if',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, FormsModule, InputNumberModule, ModuleTabs, RouterLink, SelectModule],
  templateUrl: './investment-what-if.html',
})
export class InvestmentWhatIf {
  private readonly api = inject(GenericApi);
  readonly tabs = INVESTMENT_TABS;
  readonly data = signal<ProjectionOverview | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);

  projReturn: number | null = null;
  projYears = 10;
  projStepUp = 0;
  readonly yearOptions = [5, 10, 15, 20].map(y => ({ label: y + ' years', value: y }));

  /** What today's value plus today's SIPs could become at an assumed yearly return. An illustration, not a forecast. */
  projection(d: ProjectionOverview) {
    const guess = d.portfolioXirrPercent ?? 10;
    const rate = (this.projReturn ?? Math.min(15, Math.max(4, guess))) / 100;
    const m = Math.pow(1 + rate, 1 / 12) - 1;
    let value = d.totalValue, put = 0, sip = d.monthlySipTotal;
    for (let i = 1; i <= this.projYears * 12; i++) {
      value = value * (1 + m) + sip; put += sip;
      if (i % 12 === 0) sip *= 1 + (this.projStepUp || 0) / 100;
    }
    return { value: Math.round(value), contributed: Math.round(put), rate: Math.round(rate * 1000) / 10 };
  }

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.get<ProjectionOverview>('Accounts/investments-overview').subscribe({
      next: response => {
        if (response.isSuccess) this.data.set(response.value);
        else this.failed.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }
}
