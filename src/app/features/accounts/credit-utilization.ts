import { Component, computed, input } from '@angular/core';
import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Account } from './account';

@Component({
  selector: 'app-credit-utilization',
  imports: [CurrencyPipe, DecimalPipe],
  template: `
    <section class="glass-card rounded-xl p-3 flex flex-col gap-2 min-w-0">
      @if (cardLabel()) {
        <span class="text-xs font-semibold text-muted">{{ cardLabel() }}</span>
      }
      <dl class="grid-auto m-0 text-sm" style="--min: 7rem">
        <div>
          <dt class="text-xs text-muted">Limit used</dt>
          <dd class="money m-0 font-bold">{{ used() | currency:'INR' }}
            @if (limit() > 0) { <span class="text-xs text-muted">· {{ percent() | number:'1.0-1' }}%</span> }
          </dd>
        </div>
        <div>
          <dt class="text-xs text-muted">Credit limit</dt>
          <dd class="money m-0 font-semibold">{{ limit() > 0 ? (limit() | currency:'INR') : '—' }}</dd>
        </div>
        @if (limit() > 0) {
          <div>
            <dt class="text-xs text-muted">Limit left</dt>
            <dd class="money m-0 font-semibold">{{ left() | currency:'INR' }}</dd>
          </div>
        }
      </dl>
      @if (limit() > 0) {
        <div class="money h-2 rounded-full overflow-hidden bg-[var(--surface-border)]"
          role="progressbar" aria-label="Credit limit used" [attr.aria-valuenow]="barPercent()"
          [attr.aria-valuetext]="(percent() | number:'1.0-1') + '% used'">
          <div class="h-full bg-[var(--primary-color)]" [style.width.%]="barPercent()"></div>
        </div>
      }
      @if (account().balance > 0) {
        <span class="money text-xs text-muted">Credit balance {{ account().balance | currency:'INR' }}</span>
      }
    </section>
  `
})
export class CreditUtilization {
  account = input.required<Account>();
  limit = computed(() => this.account().creditCardDetails?.creditLimit ?? 0);
  used = computed(() => Math.max(0, -this.account().balance));
  left = computed(() => Math.max(0, this.limit() - this.used()));
  percent = computed(() => this.limit() > 0 ? this.used() / this.limit() * 100 : 0);
  barPercent = computed(() => Math.min(100, this.percent()));
  cardLabel = computed(() => {
    const details = this.account().creditCardDetails;
    return [details?.cardNetwork, details?.cardTier].filter(Boolean).join(' ');
  });
}
