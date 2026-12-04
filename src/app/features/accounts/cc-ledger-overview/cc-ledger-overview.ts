import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Account } from '../account';
import { CreditUtilization } from '../credit-utilization';
import { CcHistory } from '../cc-history/cc-history';

/** Credit Card ledger header: utilization, statement bill/due summary, quick actions, and lazy payment history. */
@Component({
  selector: 'app-cc-ledger-overview',
  standalone: true,
  imports: [CommonModule, RouterLink, CreditUtilization, CcHistory, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div class="lg:col-span-4">
          <app-credit-utilization [account]="account()" />
        </div>

        <div class="lg:col-span-8 glass-card p-4 sm:p-5 rounded-2xl border border-purple-500/30 bg-gradient-to-r from-purple-950/20 via-purple-900/10 to-black/20 shadow-lg flex flex-col justify-between gap-4">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center">
                <i class="pi pi-credit-card text-purple-300 text-base"></i>
              </div>
              <span class="font-extrabold text-sm sm:text-base text-purple-200">Credit Card Overview</span>
            </div>
            <div class="flex items-center gap-2 flex-wrap">
              <p-button label="Record Statement Bill" icon="pi pi-receipt" severity="help" [outlined]="true" size="small" (onClick)="recordBill.emit()" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
              <p-button label="Pay Bill" icon="pi pi-wallet" severity="success" [outlined]="true" size="small" (onClick)="payBill.emit()" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
              <a [routerLink]="['/app/accounts', account().id, 'settings']" [state]="{ returnTo: returnTo() }" class="no-underline">
                <p-button label="Settings" icon="pi pi-cog" severity="secondary" [outlined]="true" size="small" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
              </a>
            </div>
          </div>

          @if (account().creditCardDetails; as details) {
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Recorded Bill Amount</span>
                @if (ccBreakdown()?.latestBillAmount !== null && ccBreakdown()?.latestBillAmount !== undefined) {
                  <div class="flex flex-col items-start gap-1">
                    <span class="font-black text-white text-sm sm:text-base">{{ ccBreakdown()!.latestBillAmount | currency:'INR':'symbol':'1.0-0' }}</span>
                    @if (ccBreakdown()?.latestBillIsPaid) {
                      <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 border border-emerald-500/30">
                        <i class="pi pi-check-circle"></i> Obligation Cleared
                      </span>
                    } @else if ((ccBreakdown()?.totalPaidForCycle ?? 0) > 0) {
                      <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                        {{ ccBreakdown()!.totalPaidForCycle | currency:'INR':'symbol':'1.0-0' }} Paid ({{ ccBreakdown()!.remainingBillAmount | currency:'INR':'symbol':'1.0-0' }} Pending)
                      </span>
                    } @else {
                      <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                        Unpaid ({{ ccBreakdown()!.latestBillAmount | currency:'INR':'symbol':'1.0-0' }} Pending)
                      </span>
                    }
                  </div>
                } @else if (ccBreakdown()?.statementOutstanding) {
                  <span class="font-black text-white text-sm sm:text-base">{{ ccBreakdown()!.statementOutstanding | currency:'INR':'symbol':'1.0-0' }}</span>
                } @else {
                  <span class="font-bold text-white text-sm">—</span>
                }
              </div>

              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Minimum Due</span>
                <div class="flex flex-col items-start gap-1">
                  <span class="font-black text-sm sm:text-base" [class.text-emerald-400]="ccBreakdown()?.isMinimumDuePaid" [class.text-rose-400]="!ccBreakdown()?.isMinimumDuePaid">
                    {{ (ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount) ? ((ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount) | currency:'INR':'symbol':'1.0-0') : '—' }}
                  </span>
                  @if ((ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount) && (ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount)! > 0) {
                    @if (ccBreakdown()?.isMinimumDuePaid || ccBreakdown()?.latestBillIsPaid) {
                      <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 border border-emerald-500/30">
                        <i class="pi pi-check text-[9px]"></i> Min Due Paid
                      </span>
                    } @else {
                      <span class="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold border border-rose-500/30">
                        Unpaid
                      </span>
                    }
                  }
                </div>
              </div>

              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Due Date</span>
                <span class="font-bold text-amber-300 text-sm sm:text-base">
                  {{ (ccBreakdown()?.dueDate ?? details.dueDate) ? ((ccBreakdown()?.dueDate ?? details.dueDate) | date:'mediumDate') : '—' }}
                </span>
              </div>

              @if (details.interestRate) {
                <div>
                  <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Interest Rate</span>
                  <span class="font-bold text-white text-sm sm:text-base">{{ details.interestRate }}% APR</span>
                </div>
              }
            </div>
          }
        </div>
      </div>

      <app-cc-history [accountId]="account().id" [selectedDate]="selectedDate()" [refreshKey]="ccBreakdown()" />
    </div>
  `
})
export class CcLedgerOverview {
  readonly account = input.required<Account>();
  readonly ccBreakdown = input<any | null>(null);
  readonly selectedDate = input<Date | null>(null);
  readonly returnTo = input<string>('/app/accounts');

  readonly recordBill = output<void>();
  readonly payBill = output<void>();
}
