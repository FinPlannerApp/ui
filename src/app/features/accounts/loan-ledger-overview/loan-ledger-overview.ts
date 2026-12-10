import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaginatorModule } from 'primeng/paginator';
import { firstValueFrom } from 'rxjs';
import { GenericApi } from '../../../core/services/generic-api';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Account } from '../account';
import { LoanInterestType } from '../../../core/models/account-type.model';
import { emi, flatRateEmi, loanProgress, payoff, yearsMonths } from '../../../core/utils/debt-math';
import { Attachments } from '../../../shared/components/attachments/attachments';

interface LoanHistoryItem {
  id: number;
  date: string;
  description: string;
  totalAmount: number;
  principalPortion: number;
  interestPortion: number;
  payingAccountName?: string | null;
  source: string;
}
interface LoanHistory {
  items: LoanHistoryItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

/** Loan ledger header: loan summary, progress, settings shortcut, inline prepayment/foreclosure what-if calculator, and lazy EMI payment history. */
@Component({
  selector: 'app-loan-ledger-overview',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, PaginatorModule, Attachments, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4">
      <div class="glass-card p-4 sm:p-5 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-950/20 via-amber-900/10 to-black/20 shadow-lg flex flex-col gap-4">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
              <i class="pi pi-building-columns text-amber-300 text-base"></i>
            </div>
            <div>
              <span class="font-extrabold text-sm sm:text-base text-amber-200 block">Loan Overview</span>
              @if (account().loanDetails; as details) {
                <span class="text-[11px] text-[var(--text-muted)] flex items-center gap-2 flex-wrap">
                  <span>{{ details.interestType === LoanInterestType.FlatRate ? 'Flat-rate' : 'Reducing balance' }}@if (details.tenureMonths) { · {{ ym(details.tenureMonths) }} tenure }@if (details.maskedAccountNumber) { · A/c {{ details.maskedAccountNumber }} }</span>
                  @if (details.designatedPayingAccountId) {
                    <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold"
                          [ngClass]="details.autoDeduct !== false ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-white/5 text-[var(--text-muted)] border border-white/10'">
                      {{ details.autoDeduct !== false ? 'Auto-Pay EMI' : 'Manual EMI' }}
                    </span>
                  }
                </span>
              }
            </div>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <p-button
              [label]="showWhatIf() ? 'Hide What-If & Foreclosure' : 'What-If & Foreclosure'"
              icon="pi pi-calculator"
              severity="warn"
              [outlined]="!showWhatIf()"
              size="small"
              (onClick)="showWhatIf.set(!showWhatIf())"
              styleClass="rounded-xl font-bold px-3 py-1.5 text-xs">
            </p-button>
            <a [routerLink]="['/app/accounts', account().id, 'settings']" [state]="{ returnTo: returnTo() }" class="no-underline">
              <p-button label="Settings" icon="pi pi-cog" severity="secondary" [outlined]="true" size="small" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
            </a>
          </div>
        </div>

        @if (account().loanDetails; as details) {
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
            <div>
              <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Outstanding</span>
              <span class="font-black text-rose-400 text-sm sm:text-base">{{ outstanding() | currency:'INR':'symbol':'1.0-0' }}</span>
            </div>
            @if (details.principalAmount) {
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Principal</span>
                <span class="font-bold text-white text-sm sm:text-base">{{ details.principalAmount | currency:'INR':'symbol':'1.0-0' }}</span>
              </div>
            }
            @if (details.emiAmount) {
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Monthly EMI</span>
                <span class="font-bold text-amber-300 text-sm sm:text-base">{{ details.emiAmount | currency:'INR':'symbol':'1.0-0' }}</span>
              </div>
            }
            @if (details.nextEmiDueDate) {
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Next Due Date</span>
                <span class="font-bold text-cyan-300 text-sm sm:text-base">{{ details.nextEmiDueDate | date:'mediumDate' }}</span>
              </div>
            }
            @if (details.interestRate !== null && details.interestRate !== undefined) {
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Interest Rate</span>
                <span class="font-bold text-white text-sm sm:text-base">{{ details.interestRate }}% p.a.</span>
              </div>
            }
            @if (details.prepaymentChargePercent || details.foreclosureChargePercent) {
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Prepay / Foreclose</span>
                <span class="font-bold text-white text-sm">
                  {{ details.prepaymentChargePercent ?? 0 }}% / {{ details.foreclosureChargePercent ?? 0 }}%
                </span>
              </div>
            }
          </div>

          @if (progress(); as p) {
            <div class="flex flex-col gap-1.5 pt-2 border-t border-amber-500/20">
              <div class="flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Repaid {{ p.percentPaidOff }}% ({{ (p.originalPrincipal - p.outstandingPrincipal) | currency:'INR':'symbol':'1.0-0' }} principal cleared)</span>
                @if (p.monthsLeft !== null) { <span>{{ p.monthsLeft }} months left</span> }
              </div>
              <div class="h-2 rounded-full bg-black/30 overflow-hidden">
                <div class="h-full bg-amber-400 rounded-full transition-all" [style.width.%]="p.percentPaidOff"></div>
              </div>
            </div>
          }
        }
        <div class="pt-2 border-t border-amber-500/20">
          <app-attachments entityType="Loan" [entityId]="account().id" [lazy]="true" [folder]="['Loans', account().name]"></app-attachments>
        </div>
      </div>

      @if (showWhatIf()) {
        <div class="glass-card p-4 sm:p-5 rounded-2xl border border-amber-500/25 flex flex-col gap-4">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 class="text-sm sm:text-base font-extrabold m-0 text-white">Loan What-If &amp; Foreclosure Calculator</h2>
              <p class="text-xs text-[var(--text-muted)] m-0 mt-0.5">Estimate extra EMI savings, lump-sum prepayment impact, and total foreclosure payout.</p>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="flex flex-col gap-1">
              <label for="loanExtraEmi" class="text-xs font-semibold text-[var(--text-muted)]">Extra Monthly EMI (₹)</label>
              <p-inputnumber inputId="loanExtraEmi" [ngModel]="extraMonthly()" (ngModelChange)="extraMonthly.set($event ?? 0)"
                             mode="currency" currency="INR" locale="en-IN" [min]="0" [maxFractionDigits]="0" styleClass="w-full" />
            </div>
            <div class="flex flex-col gap-1">
              <label for="loanPrepayAmt" class="text-xs font-semibold text-[var(--text-muted)]">Lump-sum Prepayment (₹)</label>
              <p-inputnumber inputId="loanPrepayAmt" [ngModel]="prepayment()" (ngModelChange)="prepayment.set($event ?? 0)"
                             mode="currency" currency="INR" locale="en-IN" [min]="0" [maxFractionDigits]="0" styleClass="w-full" />
            </div>
            <div class="flex flex-col gap-1">
              <label for="loanForecloseFee" class="text-xs font-semibold text-[var(--text-muted)]">Foreclosure Charge (%)</label>
              <p-inputnumber inputId="loanForecloseFee" [ngModel]="foreclosurePct()" (ngModelChange)="foreclosurePct.set($event ?? 0)"
                             [min]="0" [max]="20" [maxFractionDigits]="2" suffix="%" styleClass="w-full" />
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div class="p-3.5 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-1">
              <span class="text-[var(--text-muted)] font-semibold">Current Payoff Path</span>
              <span class="text-base font-extrabold text-white">{{ basePayoff().months !== null ? ym(basePayoff().months!) : 'EMI too low' }}</span>
              <span class="text-[var(--text-muted)]">Remaining interest: <strong class="text-amber-300">{{ basePayoff().totalInterest | currency:'INR':'symbol':'1.0-0' }}</strong></span>
            </div>

            <div class="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex flex-col gap-1">
              <span class="text-emerald-300 font-semibold">With Extra EMI / Prepayment</span>
              @if (prepaySaved(); as s) {
                <span class="text-base font-extrabold text-emerald-300">Save {{ s.interest | currency:'INR':'symbol':'1.0-0' }}</span>
                <span class="text-[var(--text-muted)]">
                  {{ s.months }} months faster
                  @if (prepaymentFee() > 0) { · Prepay fee ~{{ prepaymentFee() | currency:'INR':'symbol':'1.0-0' }} }
                </span>
              } @else {
                <span class="text-sm font-bold text-[var(--text-muted)]">Adjust values above</span>
              }
            </div>

            <div class="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex flex-col gap-1">
              <span class="text-amber-300 font-semibold">Foreclose Today</span>
              <span class="text-base font-extrabold text-white">{{ foreclosureTotal() | currency:'INR':'symbol':'1.0-0' }}</span>
              <span class="text-[var(--text-muted)]">
                Principal + {{ foreclosureFee() | currency:'INR':'symbol':'1.0-0' }} fee · Net interest saved:
                <strong [class.text-emerald-400]="foreclosureNetSavings() > 0" [class.text-rose-400]="foreclosureNetSavings() <= 0">
                  {{ foreclosureNetSavings() | currency:'INR':'symbol':'1.0-0' }}
                </strong>
              </span>
            </div>
          </div>
        </div>
      }

      <div class="glass-card p-4 sm:p-5 rounded-2xl border border-amber-500/25">
        <button type="button" (click)="toggleHistory()" [attr.aria-expanded]="historyExpanded()"
                class="w-full flex items-center justify-between gap-2 bg-transparent border-0 p-0 cursor-pointer text-left">
          <div class="font-extrabold text-sm sm:text-base text-amber-200 flex items-center gap-2">
            <i class="pi pi-history"></i>
            <span>EMI &amp; Linked Bank Payment History</span>
          </div>
          <span class="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            @if (!historyExpanded()) { <span>Click to load</span> }
            <i class="pi" [class.pi-chevron-down]="!historyExpanded()" [class.pi-chevron-up]="historyExpanded()"></i>
          </span>
        </button>

        @if (historyExpanded()) {
          <div class="mt-3 flex flex-col gap-2">
            @if (historyLoading()) {
              <p class="text-xs text-[var(--text-muted)] m-0">Loading…</p>
            } @else if (history(); as h) {
              @if (!h.items.length) {
                <p class="text-xs text-[var(--text-muted)] m-0">No loan payments or linked recurring EMI deductions found yet.</p>
              } @else {
                @for (item of h.items; track item.id + '-' + item.source) {
                  <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white/5 border border-white/10 text-xs">
                    <div class="min-w-0">
                      <div class="font-bold text-white truncate">{{ item.description }}</div>
                      <div class="text-[11px] text-[var(--text-muted)]">
                        {{ item.date | date:'mediumDate' }} · {{ item.source }}
                        @if (item.payingAccountName) { · from {{ item.payingAccountName }} }
                        @if (item.principalPortion || item.interestPortion) {
                          · Principal {{ item.principalPortion | currency:'INR':'symbol':'1.0-0' }} / Interest {{ item.interestPortion | currency:'INR':'symbol':'1.0-0' }}
                        }
                      </div>
                    </div>
                    <span class="font-extrabold text-sm text-amber-300 shrink-0">{{ item.totalAmount | currency:'INR':'symbol':'1.2-2' }}</span>
                  </div>
                }
                @if (h.totalCount > h.pageSize) {
                  <p-paginator [rows]="h.pageSize" [first]="(h.page - 1) * h.pageSize" [totalRecords]="h.totalCount"
                               (onPageChange)="loadHistory(($event.page ?? 0) + 1)" />
                }
              }
            }
          </div>
        }
      </div>
    </div>
  `
})
export class LoanLedgerOverview {
  private api = inject(GenericApi);
  readonly account = input.required<Account>();
  readonly returnTo = input<string>('/app/accounts');

  readonly LoanInterestType = LoanInterestType;
  readonly ym = yearsMonths;

  readonly showWhatIf = signal(false);
  readonly extraMonthly = signal(2000);
  readonly prepayment = signal(50000);
  readonly foreclosurePct = signal(0);

  readonly historyExpanded = signal(false);
  readonly historyLoading = signal(false);
  readonly history = signal<LoanHistory | null>(null);
  private loadedForAccountId: number | null = null;

  constructor() {
    effect(() => {
      const a = this.account();
      this.foreclosurePct.set(a.loanDetails?.foreclosureChargePercent ?? 0);
      if (this.loadedForAccountId !== a.id) {
        this.history.set(null);
        this.loadedForAccountId = a.id;
        if (this.historyExpanded()) void this.loadHistory(1);
      }
    });
  }

  toggleHistory(): void {
    const next = !this.historyExpanded();
    this.historyExpanded.set(next);
    if (next && this.history() === null) {
      void this.loadHistory(1);
    }
  }

  async loadHistory(page = 1): Promise<void> {
    this.historyLoading.set(true);
    try {
      const res = await firstValueFrom(this.api.get<LoanHistory>(`Accounts/${this.account().id}/loan-history?page=${page}&pageSize=10`));
      if (res.isSuccess) this.history.set(res.value);
    } catch { /* non-critical */ } finally {
      this.historyLoading.set(false);
    }
  }

  readonly progress = computed(() => {
    const a = this.account();
    const d = a.loanDetails;
    if (!d) return null;
    return loanProgress({
      principal: d.principalAmount,
      annualRate: d.interestRate,
      emiAmount: d.emiAmount,
      tenureMonths: d.tenureMonths,
      startDate: d.startDate,
      interestType: d.interestType,
      recordedBalance: a.balance
    });
  });

  readonly outstanding = computed(() => {
    const a = this.account();
    return this.progress()?.outstandingPrincipal ?? Math.abs(a.balance || 0);
  });

  private effectiveEmi = computed(() => {
    const d = this.account().loanDetails;
    const out = this.outstanding();
    if (d?.emiAmount && d.emiAmount > 0) return d.emiAmount;
    const rate = d?.interestRate ?? 10;
    const tenure = d?.tenureMonths ?? 120;
    return d?.interestType === LoanInterestType.FlatRate
      ? flatRateEmi(d?.principalAmount || out, rate, tenure)
      : emi(d?.principalAmount || out, rate, tenure);
  });

  readonly basePayoff = computed(() =>
    payoff(this.outstanding(), this.account().loanDetails?.interestRate ?? 0, this.effectiveEmi())
  );

  readonly combinedPayoff = computed(() =>
    payoff(
      this.outstanding(),
      this.account().loanDetails?.interestRate ?? 0,
      this.effectiveEmi() + (this.extraMonthly() || 0),
      this.prepayment() || 0
    )
  );

  readonly prepaySaved = computed(() => {
    const b = this.basePayoff();
    const c = this.combinedPayoff();
    if (b.months === null || c.months === null) return null;
    return { months: Math.max(0, b.months - c.months), interest: Math.max(0, b.totalInterest - c.totalInterest) };
  });

  readonly prepaymentFee = computed(() => {
    const pct = this.account().loanDetails?.prepaymentChargePercent ?? 0;
    return Math.round((this.prepayment() || 0) * (pct / 100));
  });

  readonly foreclosureFee = computed(() =>
    Math.round(this.outstanding() * ((this.foreclosurePct() || 0) / 100))
  );

  readonly foreclosureTotal = computed(() => this.outstanding() + this.foreclosureFee());

  readonly foreclosureNetSavings = computed(() =>
    Math.round(this.basePayoff().totalInterest - this.foreclosureFee())
  );
}
