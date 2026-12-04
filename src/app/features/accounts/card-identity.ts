import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CreditCardDetails } from '../../core/models/account-type.model';

@Component({
  selector: 'app-card-identity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex items-center gap-2.5 min-w-0">
      @if (showIcon()) {
        <span class="flex size-8 shrink-0 items-center justify-center rounded-lg
        border border-[var(--surface-border)] bg-[var(--surface-solid)] text-[var(--primary-color)]"
        aria-hidden="true"><i class="pi pi-credit-card text-sm"></i></span>
      }
      <span class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0 [overflow-wrap:anywhere]">
        <span class="font-semibold" [class.text-sm]="showIcon()" [class.text-xs]="!showIcon()">{{ network() }}</span>
        @if (tier()) {
          <span class="text-xs text-muted">{{ ' ' + tier() }}</span>
        }
        @if (last4()) {
          <span class="text-xs text-muted">· •••• {{ last4() }}</span>
        }
        @if (expiryLabel(); as exp) {
          <span class="text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
                [class]="expiryStatus() === 'expired'
                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  : expiryStatus() === 'soon'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'bg-white/5 text-[var(--text-muted)] border border-[var(--surface-border)]'">
            {{ expiryStatus() === 'expired' ? 'Expired ' : expiryStatus() === 'soon' ? 'Exp soon · ' : 'Exp ' }}{{ exp }}
          </span>
        }
      </span>
    </div>
  `
})
export class CardIdentity {
  readonly details = input<CreditCardDetails | null>();
  readonly showIcon = input(true);
  readonly network = computed(() => this.details()?.cardNetwork?.trim() || 'Credit card');
  readonly tier = computed(() => this.details()?.cardTier?.trim() || '');
  readonly last4 = computed(() => this.details()?.last4?.trim() || '');
  readonly expiryLabel = computed(() => {
    const m = this.details()?.expiryMonth;
    const y = this.details()?.expiryYear;
    return m && y ? `${String(m).padStart(2, '0')}/${y}` : null;
  });
  readonly expiryStatus = computed<'expired' | 'soon' | 'ok' | null>(() => {
    const m = this.details()?.expiryMonth;
    const y = this.details()?.expiryYear;
    if (!m || !y) return null;
    const expEnd = new Date(y, m, 0, 23, 59, 59);
    const now = new Date();
    if (expEnd < now) return 'expired';
    const diffDays = (expEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays <= 90 ? 'soon' : 'ok';
  });
}
