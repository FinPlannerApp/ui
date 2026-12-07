import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { GenericApi } from '../../core/services/generic-api';
import { NotificationService } from '../../core/services/notification.service';
import { AccountState } from '../../core/state/account-state.service';
import { sharedPrimeModules } from '../../shared/prime-imports';

export interface MoneyRitualStep {
  id: number;
  sortOrder: number;
  stepType: number; // 0=Transfer, 1=SavingsBucket
  targetAccountId?: number | null;
  targetAccountName?: string | null;
  targetBucketId?: number | null;
  targetBucketName?: string | null;
  allocationMode: number; // 0=FixedAmount, 1=PercentOfTrigger
  amountOrPercent: number;
  description?: string | null;
}

export interface MoneyRitual {
  id: number;
  name: string;
  description?: string | null;
  icon: string;
  sourceAccountId?: number | null;
  sourceAccountName?: string | null;
  defaultAmount?: number | null;
  isArchived: boolean;
  lastRunAt?: string | null;
  steps: MoneyRitualStep[];
}

@Component({
  selector: 'app-ritual-runner-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog [header]="'Run Ritual — ' + (ritual()?.name ?? '')" [visible]="ritual() !== null"
              (visibleChange)="!$event && closed.emit()" [modal]="true" [style]="{ width: '95vw', maxWidth: '38rem' }" appendTo="body">
      @if (ritual(); as r) {
        <div class="flex flex-col gap-4">
          @if (r.description) {
            <p class="text-xs text-[var(--text-muted)] m-0">{{ r.description }}</p>
          }

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="flex flex-col gap-1 text-xs font-semibold text-main">
              Source Account
              <p-select [options]="sourceAccounts()" optionLabel="label" optionValue="value"
                        [ngModel]="sourceAccountId()" (ngModelChange)="sourceAccountId.set($event)"
                        [filter]="true" filterBy="label" placeholder="Select source account" appendTo="body" styleClass="w-full" />
            </label>
            <label class="flex flex-col gap-1 text-xs font-semibold text-main">
              Salary / Trigger Amount (₹)
              <p-inputnumber [ngModel]="triggerAmount()" (ngModelChange)="onTriggerChange($event)"
                             mode="currency" currency="INR" locale="en-IN" [min]="0" styleClass="w-full" />
            </label>
          </div>

          <div class="flex flex-col gap-2">
            <div class="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Actions to Execute</div>
            @for (row of stepRows(); track row.step.id) {
              <div class="p-3 rounded-xl bg-white/5 border border-[var(--glass-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-sm font-bold text-main flex items-center gap-2">
                    <i class="pi" [class.pi-arrow-right-arrow-left]="row.step.stepType === 0" [class.pi-box]="row.step.stepType === 1"
                       [class.text-emerald-400]="row.step.stepType === 0" [class.text-cyan-400]="row.step.stepType === 1"></i>
                    <span class="truncate">
                      {{ row.step.stepType === 0 ? ('Transfer → ' + (row.step.targetAccountName || 'Account')) : ('Bucket → ' + (row.step.targetBucketName || 'Savings Bucket')) }}
                    </span>
                  </div>
                  @if (row.step.description) {
                    <div class="text-[11px] text-[var(--text-muted)]">{{ row.step.description }}</div>
                  }
                </div>
                <p-inputnumber [ngModel]="row.amount" (ngModelChange)="updateRowAmount(row.step.id, $event)"
                               mode="currency" currency="INR" locale="en-IN" [min]="0" styleClass="w-full sm:w-40 shrink-0" />
              </div>
            }
          </div>

          <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs">
            <span class="font-semibold text-emerald-300">Total Distribution</span>
            <span class="text-base font-extrabold text-emerald-300">{{ totalAmount() | currency:'INR':'symbol':'1.0-2' }}</span>
          </div>
        </div>
      }
      <ng-template pTemplate="footer">
        <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="closed.emit()"></p-button>
        <p-button label="Execute Ritual" icon="pi pi-bolt" [loading]="running()" (onClick)="execute()"></p-button>
      </ng-template>
    </p-dialog>
  `
})
export class RitualRunnerDialog {
  private api = inject(GenericApi);
  private notify = inject(NotificationService);
  private accountState = inject(AccountState);

  readonly ritual = input<MoneyRitual | null>(null);
  readonly closed = output<void>();
  readonly executed = output<void>();

  readonly sourceAccountId = signal<number | null>(null);
  readonly triggerAmount = signal<number | null>(null);
  readonly overrides = signal<Record<number, number>>({});
  readonly running = signal(false);

  readonly sourceAccounts = computed(() =>
    this.accountState.accounts()
      .map(a => ({ label: a.name, value: a.id }))
  );

  readonly stepRows = computed(() => {
    const r = this.ritual();
    if (!r) return [];
    const trig = this.triggerAmount() ?? 0;
    const ov = this.overrides();
    return r.steps.map(s => ({
      step: s,
      amount: ov[s.id] !== undefined
        ? ov[s.id]
        : (s.allocationMode === 1 ? Math.round(trig * (s.amountOrPercent / 100)) : s.amountOrPercent)
    }));
  });

  readonly totalAmount = computed(() =>
    this.stepRows().reduce((sum, x) => sum + (x.amount || 0), 0)
  );

  constructor() {
    effect(() => {
      const r = this.ritual();
      if (r) {
        this.sourceAccountId.set(r.sourceAccountId ?? null);
        this.triggerAmount.set(r.defaultAmount ?? null);
        this.overrides.set({});
      }
    });
  }

  onTriggerChange(val: number | null): void {
    this.triggerAmount.set(val);
    this.overrides.set({});
  }

  updateRowAmount(stepId: number, val: number | null): void {
    this.overrides.update(prev => ({ ...prev, [stepId]: val ?? 0 }));
  }

  async execute(): Promise<void> {
    const r = this.ritual();
    if (!r) return;
    this.running.set(true);
    try {
      const stepOverrides = this.stepRows().map(row => ({ stepId: row.step.id, amount: row.amount || 0 }));
      const res = await firstValueFrom(this.api.post<any>(`Rituals/${r.id}/execute`, {
        sourceAccountId: this.sourceAccountId(),
        triggerAmount: this.triggerAmount(),
        stepOverrides
      }));
      if (res.isSuccess) {
        this.notify.showSuccess(`Ritual "${r.name}" executed (${res.value.executedSteps} step(s), ₹${res.value.totalMoved}).`);
        await this.accountState.refresh();
        this.executed.emit();
        this.closed.emit();
      } else {
        this.notify.showError(res.error?.description || 'Could not execute ritual.');
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not execute ritual.');
    } finally {
      this.running.set(false);
    }
  }
}
