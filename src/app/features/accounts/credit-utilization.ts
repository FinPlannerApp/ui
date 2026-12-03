import { Component, computed, input } from '@angular/core';
import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Account } from './account';
import { CardIdentity } from './card-identity';

@Component({
  selector: 'app-credit-utilization',
  imports: [CurrencyPipe, DecimalPipe, CardIdentity],
  template: `
    <section class="flex flex-col gap-1.5 min-w-0">
      @if (showIdentity()) {
        <app-card-identity [details]="account().creditCardDetails ?? null" />
      }
      <dl class="m-0 text-sm tabular-nums">
        <div class="cluster-between">
          <dt class="text-xs text-muted">Total limit</dt>
          <dd class="money m-0 font-medium">{{ limit() > 0 ? (limit() | currency:'INR') : '—' }}</dd>
        </div>
      </dl>
      @if (limit() > 0) {
        <div class="money h-1.5 rounded-full overflow-hidden bg-[var(--surface-border)]"
          role="progressbar" aria-label="Credit limit used" [attr.aria-valuenow]="barPercent()"
          [attr.aria-valuetext]="(percent() | number:'1.0-1') + '% used'">
          <div class="h-full bg-[var(--primary-color)]" [style.width.%]="barPercent()"></div>
        </div>
      }
      <dl class="grid grid-cols-2 gap-2 m-0 text-sm tabular-nums [&_dd]:break-words">
        <div class="min-w-0">
          <dt class="text-xs text-muted">Used
            @if (limit() > 0) { <span class="money">· {{ percent() | number:'1.0-1' }}%</span> }
          </dt>
          <dd class="money m-0 font-semibold">{{ used() | currency:'INR' }}</dd>
        </div>
        @if (limit() > 0) {
          <div class="min-w-0 text-end">
            <dt class="text-xs text-muted">Limit left</dt>
            <dd class="money m-0 font-semibold">{{ left() | currency:'INR' }}</dd>
          </div>
        }
      </dl>
      @if (account().balance > 0) {
        <span class="money text-xs text-muted">Credit balance {{ account().balance | currency:'INR' }}</span>
      }
    </section>
  `
})
export class CreditUtilization {
  account = input.required<Account>();
  showIdentity = input(true);
  limit = computed(() => this.account().creditCardDetails?.creditLimit ?? 0);
  used = computed(() => Math.max(0, -this.account().balance));
  left = computed(() => Math.max(0, this.limit() - this.used()));
  percent = computed(() => this.limit() > 0 ? this.used() / this.limit() * 100 : 0);
  barPercent = computed(() => Math.min(100, this.percent()));
}
