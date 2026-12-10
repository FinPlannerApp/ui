import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Account } from '../account';
import { loanProgress, yearsMonths } from '../../../core/utils/debt-math';

@Component({
  selector: 'app-loan-account-card',
  standalone: true,
  imports: [CommonModule, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="h-full rounded-xl p-4 flex flex-col border border-[var(--surface-border)] bg-[var(--surface)] min-w-0 cursor-pointer hover:bg-[var(--surface-solid)] transition-colors"
         (click)="onCardClick($event)" (keydown.enter)="onCardClick($event)" tabindex="0" role="link" [attr.aria-label]="'Open ' + account().name + ' transactions'">
      <div class="flex flex-col grow min-w-0">
        <div class="flex !flex-nowrap items-center gap-3 mb-3">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 bg-[var(--surface-solid)] text-muted">
            <i class="pi pi-percentage"></i>
          </div>
          <div class="grow min-w-0">
            <h3 class="font-bold text-base m-0 leading-snug text-main truncate" [title]="account().name">
              {{ account().name }}
            </h3>
            @if (account().accountCategoryName) {
              <span class="block text-xs text-muted truncate">{{ account().accountCategoryName }}</span>
            }
            @if (account().loanDetails?.maskedAccountNumber; as loanNum) {
              <span class="inline-block text-[10px] font-medium px-1.5 py-0.5 mt-0.5 rounded bg-white/5 border border-[var(--surface-border)] text-muted">
                A/c {{ loanNum }}
              </span>
            }
          </div>
          <p-button icon="pi pi-cog" [text]="true" [rounded]="true" size="small" styleClass="shrink-0"
            [pTooltip]="'Settings for ' + account().name" [attr.aria-label]="'Settings for ' + account().name" (onClick)="settings.emit()"></p-button>
        </div>

        @if (loanSummary(); as loan) {
          <div class="mt-3 pt-3 border-t border-[var(--surface-border)] flex flex-col gap-2 min-w-0">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs text-muted">Principal left</span>
              <span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 font-semibold">
                {{ loan.isFlatRate ? 'Flat' : 'Reducing' }}@if (account().loanDetails?.interestRate) { · {{ account().loanDetails!.interestRate }}% }
              </span>
            </div>
            <span class="money text-xl font-semibold tabular-nums [overflow-wrap:anywhere]"
                  [title]="loan.outstandingPrincipal | currency:'INR':'symbol':'1.2-2'">
              {{ loan.outstandingPrincipal | currency:'INR':'symbol':'1.2-2' }}
            </span>
            <div class="h-1.5 rounded-full overflow-hidden bg-[var(--surface-border)]"
                 role="progressbar" [attr.aria-valuenow]="loan.percentPaidOff" aria-label="Loan paid off">
              <div class="h-full bg-amber-400" [style.width.%]="loan.percentPaidOff"></div>
            </div>
            <div class="flex justify-between items-center text-[11px] text-muted">
              <span>{{ loan.percentPaidOff }}% paid off</span>
              <span>of {{ loan.originalPrincipal | currency:'INR':'symbol':'1.0-0' }}</span>
            </div>
          </div>
        }

        @if (account().loanDetails; as details) {
          @let loanMeta = loanSummary();
          <div class="text-xs bg-amber-500/5 p-3 rounded-xl border border-amber-500/10 mt-2 flex flex-col gap-1.5">
            @if (loanMeta?.monthlyEmi || details.emiAmount) {
              <div class="flex justify-between items-center text-[var(--text-muted)]">
                <span>Monthly EMI</span>
                <span class="font-semibold text-amber-300">{{ (loanMeta?.monthlyEmi || details.emiAmount) | currency:'INR':'symbol':'1.0-0' }}</span>
              </div>
            }
            @if (loanMeta && loanMeta.remainingInterest > 0) {
              <div class="flex justify-between items-center text-[var(--text-muted)]">
                <span>Est. interest left</span>
                <span class="font-semibold text-main">{{ loanMeta.remainingInterest | currency:'INR':'symbol':'1.0-0' }}</span>
              </div>
            }
            @if (loanMeta?.monthsLeft !== null && loanMeta?.monthsLeft !== undefined) {
              <div class="flex justify-between items-center text-[var(--text-muted)]">
                <span>Time left</span>
                <span>{{ ym(loanMeta!.monthsLeft) }}</span>
              </div>
            } @else if (details.tenureMonths) {
              <div class="flex justify-between items-center text-[var(--text-muted)]">
                <span>Tenure</span>
                <span>{{ details.tenureMonths }} months</span>
              </div>
            }
            @if (details.prepaymentChargePercent || details.foreclosureChargePercent) {
              <div class="flex justify-between items-center text-[11px] text-[var(--text-muted)] pt-1 border-t border-amber-500/10">
                <span>Prepay / Foreclosure</span>
                <span>{{ details.prepaymentChargePercent ?? 0 }}% / {{ details.foreclosureChargePercent ?? 0 }}%</span>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `
})
export class LoanAccountCard {
  readonly account = input.required<Account>();
  readonly settings = output<void>();
  readonly openTransactions = output<void>();
  readonly ym = yearsMonths;

  readonly loanSummary = computed(() => {
    const acc = this.account();
    const d = acc.loanDetails;
    if (!d) return null;
    return loanProgress({
      principal: d.principalAmount,
      annualRate: d.interestRate,
      emiAmount: d.emiAmount,
      tenureMonths: d.tenureMonths,
      startDate: d.startDate,
      interestType: d.interestType,
      recordedBalance: acc.balance
    });
  });

  onCardClick(ev: Event): void {
    if ((ev.target as HTMLElement).closest('button, a, input, .p-button, .p-select')) return;
    this.openTransactions.emit();
  }
}
