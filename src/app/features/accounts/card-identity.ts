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
      </span>
    </div>
  `
})
export class CardIdentity {
  readonly details = input<CreditCardDetails | null>();
  readonly showIcon = input(true);
  readonly network = computed(() => this.details()?.cardNetwork?.trim() || 'Credit card');
  readonly tier = computed(() => this.details()?.cardTier?.trim() || '');
}
