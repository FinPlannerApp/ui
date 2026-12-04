import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Account } from '../account';
import { CardIdentity } from '../card-identity';
import { CreditUtilization } from '../credit-utilization';

@Component({
  selector: 'app-cc-account-card',
  standalone: true,
  imports: [CommonModule, CardIdentity, CreditUtilization, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="h-full rounded-xl p-4 flex flex-col border border-[var(--surface-border)] bg-[var(--surface)] min-w-0 cursor-pointer hover:bg-[var(--surface-solid)] transition-colors"
         (click)="onCardClick($event)" (keydown.enter)="onCardClick($event)" tabindex="0" role="link" [attr.aria-label]="'Open ' + account().name + ' transactions'">
      <div class="flex flex-col grow min-w-0">
        <div class="flex !flex-nowrap items-center gap-3 mb-3">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 bg-[var(--surface-solid)] text-muted">
            <i class="pi pi-credit-card"></i>
          </div>
          <div class="grow min-w-0">
            <h3 class="font-bold text-base m-0 leading-snug text-main truncate" [title]="account().name">
              {{ account().name }}
            </h3>
            <app-card-identity [details]="account().creditCardDetails ?? null" [showIcon]="false" />
          </div>
          <p-button icon="pi pi-cog" [text]="true" [rounded]="true" size="small" styleClass="shrink-0"
            [pTooltip]="'Settings for ' + account().name" [attr.aria-label]="'Settings for ' + account().name" (onClick)="settings.emit()"></p-button>
        </div>

        <app-credit-utilization class="block mt-3 pt-3 border-t border-[var(--surface-border)]"
          [account]="account()" [showIdentity]="false" />

        <div class="text-xs border-t border-[var(--surface-border)] pt-2 flex flex-col gap-2">
          @if (isPaid()) {
            <button type="button" (click)="openTransactions.emit()"
              class="self-start py-2 px-0 border-0 bg-transparent text-[var(--primary-color)] font-medium text-xs flex items-center gap-1.5 cursor-pointer hover:underline">
              <i class="pi pi-check-circle text-emerald-400 text-xs"></i>
              <span>Paid</span>
            </button>
            @if (account().creditCardDetails?.hasOlderUnpaidBills) {
              <p-button label="Settle older statements" icon="pi pi-history" severity="secondary"
                [outlined]="true" (onClick)="payBill.emit()" styleClass="w-full" />
            }
          } @else {
            @if (account().creditCardDetails; as details) {
              <div class="flex flex-col gap-1.5">
                @if (details.latestBillAmount !== null && details.latestBillAmount !== undefined) {
                  <div class="flex justify-between items-center">
                    <span class="text-muted">Statement amount</span>
                    <div class="flex items-center gap-1.5">
                      <span class="money font-semibold text-main">{{ details.latestBillAmount | currency:'INR' }}</span>
                      @if (isPostBillDate()) {
                        <button type="button" (click)="recordBill.emit()" pTooltip="Edit Bill Amount"
                          class="text-[10px] text-purple-400 hover:text-purple-300 bg-transparent border-none p-0 cursor-pointer">
                          <i class="pi pi-pencil text-[10px]"></i>
                        </button>
                      }
                    </div>
                  </div>
                  @if (details.remainingBillAmount != null) {
                    <div class="cluster-between">
                      <span class="text-muted">Remaining statement balance</span>
                      <span class="money font-extrabold text-main">{{ details.remainingBillAmount | currency:'INR' }}</span>
                    </div>
                  }
                  @if (remainingMinimumDue(); as minimumDue) {
                    <div class="cluster-between text-[11px] text-muted">
                      <span>Remaining minimum due</span>
                      <span class="money font-semibold text-main">{{ minimumDue | currency:'INR' }}</span>
                    </div>
                  }
                  @if (details.dueDate) {
                    <div class="flex justify-between items-center text-[11px] text-[var(--text-muted)]">
                      <span>Due Date:</span>
                      <span class="font-medium text-white">{{ details.dueDate | date:'mediumDate' }}</span>
                    </div>
                  }
                } @else {
                  <div class="flex justify-between items-center text-[11px]">
                    <span class="text-[var(--text-muted)]">Bill Status:</span>
                    <span class="text-amber-300/80 italic">No bill set for cycle</span>
                  </div>
                }
              </div>
            }

            @if (isPostBillDate() && !account().creditCardDetails?.latestBillAmount) {
              <button type="button" (click)="recordBill.emit()"
                class="w-full py-1.5 px-3 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/30 font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer">
                <i class="pi pi-receipt text-xs"></i>
                <span>Set CC Bill Amount</span>
              </button>
            }

            <button type="button" (click)="payBill.emit()"
              class="mt-1 w-full py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs shadow-md hover:shadow-emerald-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer border-0">
              <i class="pi pi-check-circle text-xs"></i>
              <span>1-Tap Settlement</span>
            </button>
          }
        </div>
      </div>
    </div>
  `
})
export class CcAccountCard {
  readonly account = input.required<Account>();
  readonly settings = output<void>();
  readonly openTransactions = output<void>();
  readonly recordBill = output<void>();
  readonly payBill = output<void>();

  readonly isPaid = computed(() => {
    const acc = this.account();
    const details = acc.creditCardDetails;
    if (details?.isPaid !== undefined && details.isPaid !== null) return details.isPaid;
    if (details?.latestBillIsPaid) return true;
    if (details?.remainingBillAmount !== undefined && details.remainingBillAmount !== null && details.remainingBillAmount <= 0) return true;
    if (details?.latestBillAmount && details.latestBillAmount > 0 && details.totalPaidForCycle != null && details.totalPaidForCycle >= details.latestBillAmount) return true;
    return acc.balance >= 0;
  });

  readonly isPostBillDate = computed(() => {
    const details = this.account().creditCardDetails;
    if (!details?.statementClosingDate) return true;
    try {
      const stmtDate = new Date(details.statementClosingDate);
      if (isNaN(stmtDate.getTime())) return true;
      if (new Date().getDate() >= stmtDate.getDate()) return true;
      return !details.latestBillAmount || !details.latestBillIsPaid;
    } catch {
      return true;
    }
  });

  readonly remainingMinimumDue = computed(() => {
    const details = this.account().creditCardDetails;
    const remaining = Math.max(0, (details?.minimumDueAmount ?? 0) - (details?.totalPaidForCycle ?? 0));
    return Math.min(remaining, details?.remainingBillAmount ?? remaining);
  });

  onCardClick(ev: Event): void {
    if ((ev.target as HTMLElement).closest('button, a, input, .p-button, .p-select')) return;
    this.openTransactions.emit();
  }
}
