import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Account } from '../account';
import { DebitCard } from '../../../core/models/account-type.model';

@Component({
  selector: 'app-bank-account-card',
  standalone: true,
  imports: [CommonModule, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="h-full rounded-xl p-4 flex flex-col border border-[var(--surface-border)] bg-[var(--surface)] min-w-0 cursor-pointer hover:bg-[var(--surface-solid)] transition-colors"
         (click)="onCardClick($event)" (keydown.enter)="onCardClick($event)" tabindex="0" role="link" [attr.aria-label]="'Open ' + account().name + ' transactions'">
      <div class="flex flex-col grow min-w-0">
        <div class="flex !flex-nowrap items-center gap-3 mb-3">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 bg-[var(--surface-solid)] text-muted">
            <i [class]="icon()"></i>
          </div>
          <div class="grow min-w-0">
            <h3 class="font-bold text-base m-0 leading-snug text-main truncate" [title]="account().name">
              {{ account().name }}
            </h3>
            @if (account().accountCategoryName) {
              <span class="block text-xs text-muted truncate">{{ account().accountCategoryName }}</span>
            }
            @if (account().investmentDetails?.maskedAccountNumber; as invNum) {
              <span class="inline-block text-[10px] font-medium px-1.5 py-0.5 mt-0.5 rounded bg-white/5 border border-[var(--surface-border)] text-muted">
                {{ invNum }}
              </span>
            }
          </div>
          <p-button icon="pi pi-cog" [text]="true" [rounded]="true" size="small" styleClass="shrink-0"
            [pTooltip]="'Settings for ' + account().name" [attr.aria-label]="'Settings for ' + account().name" (onClick)="settings.emit()"></p-button>
        </div>

        <div class="mt-3 pt-3 border-t border-[var(--surface-border)] flex flex-col min-w-0">
          <span class="text-xs text-muted">Current balance</span>
          <span class="money text-xl font-semibold tabular-nums mt-1 [overflow-wrap:anywhere]"
                [title]="account().balance | currency:'INR':'symbol':'1.2-2'">
            {{ account().balance | currency:'INR':'symbol':'1.2-2' }}
          </span>
          @if (account().bankAccountDetails?.minimumBalance && account().balance < account().bankAccountDetails!.minimumBalance!) {
            <span class="text-xs text-amber-400 font-semibold mt-1 flex items-center gap-1">
              <i class="pi pi-exclamation-triangle text-xs"></i>
              Below minimum ({{ account().bankAccountDetails!.minimumBalance | currency:'INR':'symbol':'1.0-0' }})
            </span>
          }
          @if (account().debitCards && account().debitCards!.length > 0) {
            <div class="mt-2 pt-2 border-t border-[var(--surface-border)] flex flex-col gap-1.5">
              @for (dc of account().debitCards!; track $index) {
                <div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                  <span class="text-muted flex items-center gap-1 truncate min-w-0">
                    <i class="pi pi-credit-card text-sky-400 text-[11px] shrink-0"></i>
                    <span class="truncate">
                      @if (dc.label) { {{ dc.label }} · }
                      {{ dc.cardNetwork || 'Debit' }}
                      @if (dc.cardTier) { {{ dc.cardTier }} }
                      @if (dc.last4) { · •••• {{ dc.last4 }} }
                    </span>
                  </span>
                  @if (formatExpiry(dc.expiryMonth, dc.expiryYear); as exp) {
                    <span class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                          [ngClass]="expiryStatus(dc) === 'expired'
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                            : expiryStatus(dc) === 'soon'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-white/5 text-[var(--text-muted)] border border-[var(--surface-border)]'">
                      {{ expiryStatus(dc) === 'expired' ? 'Expired ' : expiryStatus(dc) === 'soon' ? 'Exp soon · ' : 'Exp ' }}{{ exp }}
                    </span>
                  }
                </div>
              }
            </div>
          }
        </div>
      </div>
    </div>
  `
})
export class BankAccountCard {
  readonly account = input.required<Account>();
  readonly icon = input<string>('pi pi-wallet');
  readonly settings = output<void>();
  readonly openTransactions = output<void>();

  formatExpiry(month?: number | null, year?: number | null): string | null {
    if (!month || !year) return null;
    return `${String(month).padStart(2, '0')}/${String(year).slice(-2)}`;
  }

  expiryStatus(dc: DebitCard): 'expired' | 'soon' | 'ok' | null {
    if (!dc.expiryMonth || !dc.expiryYear) return null;
    const now = new Date();
    const monthsLeft = (dc.expiryYear - now.getFullYear()) * 12 + (dc.expiryMonth - (now.getMonth() + 1));
    if (monthsLeft < 0) return 'expired';
    if (monthsLeft <= 3) return 'soon';
    return 'ok';
  }

  onCardClick(ev: Event): void {
    if ((ev.target as HTMLElement).closest('button, a, input, .p-button, .p-select')) return;
    this.openTransactions.emit();
  }
}
