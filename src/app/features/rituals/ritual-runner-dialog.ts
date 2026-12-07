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
  sourceAccountId?: number | null;
  sourceAccountName?: string | null;
  targetAccountId?: number | null;
  targetAccountName?: string | null;
  targetBucketId?: number | null;
  targetBucketName?: string | null;
  allocationMode: number; // 0=FixedAmount, 1=PercentOfTrigger
  amountOrPercent: number;
  conditionType?: number;
  conditionThreshold?: number | null;
  description?: string | null;
}

export interface PreviewRitualStep {
  stepId: number;
  sourceAccountId?: number | null;
  suggestedAmount: number;
  isSkipped: boolean;
  reason: string;
  sourceBalanceBefore: number;
  sourceBalanceAfter: number;
  insufficientSource: boolean;
}

export interface PreviewRitualResult {
  ritualId: number;
  alreadyRunThisMonth: boolean;
  lastRunAt?: string | null;
  steps: PreviewRitualStep[];
}

export interface MonthlyFundingItem {
  kind: string;
  name: string;
  frequencyLabel: string;
  perOccurrenceAmount: number;
  monthlyEquivalent: number;
  destinationDetail?: string | null;
}

export interface MonthlyAccountFunding {
  accountId: number;
  accountName: string;
  currentBalance: number;
  totalMonthlyNeeded: number;
  shortfall: number;
  items: MonthlyFundingItem[];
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
  templateUrl: './ritual-runner-dialog.html'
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
  readonly sourceOverrides = signal<Record<number, number | null>>({});
  readonly fundingGuide = signal<MonthlyAccountFunding[]>([]);
  readonly loadingGuide = signal(false);
  readonly previewResult = signal<PreviewRitualResult | null>(null);
  readonly showGuide = signal(true);
  readonly running = signal(false);
  readonly runningStepId = signal<number | null>(null);
  readonly completedStepIds = signal<Set<number>>(new Set());

  readonly sourceAccounts = computed(() =>
    this.accountState.accounts()
      .map(a => ({ label: a.name, value: a.id }))
  );

  readonly stepRows = computed(() => {
    const r = this.ritual();
    if (!r) return [];
    const trig = this.triggerAmount() ?? 0;
    const ov = this.overrides();
    const srcOv = this.sourceOverrides();
    const defaultSrc = this.sourceAccountId() ?? r.sourceAccountId ?? null;
    const previewMap = new Map((this.previewResult()?.steps ?? []).map(p => [p.stepId, p]));
    return r.steps.map(s => {
      const prev = previewMap.get(s.id);
      const baseSuggested = prev
        ? prev.suggestedAmount
        : (s.allocationMode === 1 ? Math.round(trig * (s.amountOrPercent / 100)) : s.amountOrPercent);
      const amount = ov[s.id] !== undefined ? ov[s.id] : baseSuggested;
      return {
        step: s,
        sourceAccountId: srcOv[s.id] !== undefined ? srcOv[s.id] : (s.sourceAccountId ?? defaultSrc),
        amount,
        reason: prev?.reason ?? '',
        isSkipped: ov[s.id] !== undefined ? ov[s.id] <= 0 : (prev?.isSkipped ?? false),
        insufficientSource: prev?.insufficientSource ?? false,
        sourceBalanceAfter: prev?.sourceBalanceAfter ?? 0
      };
    });
  });

  readonly totalAmount = computed(() => {
    const done = this.completedStepIds();
    return this.stepRows()
      .filter(x => !done.has(x.step.id))
      .reduce((sum, x) => sum + (x.amount || 0), 0);
  });

  readonly remainingStepsCount = computed(() => {
    const done = this.completedStepIds();
    return this.stepRows().filter(x => !done.has(x.step.id) && (x.amount || 0) > 0).length;
  });

  constructor() {
    effect(() => {
      const r = this.ritual();
      if (r) {
        this.sourceAccountId.set(r.sourceAccountId ?? null);
        this.triggerAmount.set(r.defaultAmount ?? null);
        this.overrides.set({});
        this.sourceOverrides.set({});
        this.completedStepIds.set(new Set());
        this.previewResult.set(null);
        void this.loadFundingGuide();
        void this.loadPreview();
      }
    });
  }

  async loadPreview(): Promise<void> {
    const r = this.ritual();
    if (!r) return;
    try {
      const res = await firstValueFrom(this.api.post<PreviewRitualResult>(`Rituals/${r.id}/preview`, {
        sourceAccountId: this.sourceAccountId(),
        triggerAmount: this.triggerAmount()
      }));
      if (res.isSuccess) this.previewResult.set(res.value ?? null);
    } catch {
      /* non-critical */
    }
  }

  async loadFundingGuide(): Promise<void> {
    this.loadingGuide.set(true);
    try {
      const res = await firstValueFrom(this.api.get<MonthlyAccountFunding[]>('Rituals/funding-guide'));
      if (res.isSuccess) this.fundingGuide.set(res.value ?? []);
    } catch {
      /* non-critical */
    } finally {
      this.loadingGuide.set(false);
    }
  }

  accountName(id: number | null | undefined, fallback?: string | null): string {
    if (id != null) {
      const found = this.accountState.accounts().find(a => a.id === id);
      if (found) return found.name;
    }
    return fallback || 'Default';
  }

  onSourceChange(val: number | null): void {
    this.sourceAccountId.set(val);
    void this.loadPreview();
  }

  onTriggerChange(val: number | null): void {
    this.triggerAmount.set(val);
    this.overrides.set({});
    void this.loadPreview();
  }

  updateRowAmount(stepId: number, val: number | null): void {
    this.overrides.update(prev => ({ ...prev, [stepId]: val ?? 0 }));
  }

  updateRowSource(stepId: number, val: number | null): void {
    this.sourceOverrides.update(prev => ({ ...prev, [stepId]: val }));
  }

  hasMatchingStep(accountId: number): boolean {
    return this.stepRows().some(row => row.step.targetAccountId === accountId && !this.completedStepIds().has(row.step.id));
  }

  applyFundingToStep(acc: MonthlyAccountFunding, useShortfall = false): void {
    const targetAmt = useShortfall ? acc.shortfall : acc.totalMonthlyNeeded;
    const match = this.stepRows().find(row => row.step.targetAccountId === acc.accountId && !this.completedStepIds().has(row.step.id));
    if (!match) return;
    this.updateRowAmount(match.step.id, targetAmt);
    this.notify.showSuccess(`Updated ${acc.accountName} step to ₹${targetAmt.toLocaleString('en-IN')}.`);
  }

  async executeStep(stepId: number): Promise<void> {
    const r = this.ritual();
    const row = this.stepRows().find(x => x.step.id === stepId);
    if (!r || !row) return;
    this.runningStepId.set(stepId);
    try {
      const res = await firstValueFrom(this.api.post<any>(`Rituals/${r.id}/execute`, {
        sourceAccountId: this.sourceAccountId(),
        triggerAmount: this.triggerAmount(),
        stepIds: [stepId],
        stepOverrides: [{
          stepId: row.step.id,
          sourceAccountId: row.sourceAccountId,
          amount: row.amount || 0
        }]
      }));
      if (res.isSuccess) {
        this.completedStepIds.update(prev => {
          const next = new Set(prev);
          next.add(stepId);
          return next;
        });
        this.notify.showSuccess(`Transferred ₹${res.value.totalMoved} for ${row.step.description || row.step.targetAccountName || 'step'}.`);
        await Promise.all([this.accountState.refresh(), this.loadFundingGuide()]);
        this.executed.emit();
      } else {
        this.notify.showError(res.error?.description || 'Could not execute transfer.');
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not execute transfer.');
    } finally {
      this.runningStepId.set(null);
    }
  }

  async execute(): Promise<void> {
    const r = this.ritual();
    if (!r) return;
    const done = this.completedStepIds();
    const pendingRows = this.stepRows().filter(row => !done.has(row.step.id));
    if (pendingRows.length === 0) {
      this.closed.emit();
      return;
    }
    this.running.set(true);
    try {
      const stepOverrides = pendingRows.map(row => ({
        stepId: row.step.id,
        sourceAccountId: row.sourceAccountId,
        amount: row.amount || 0
      }));
      const res = await firstValueFrom(this.api.post<any>(`Rituals/${r.id}/execute`, {
        sourceAccountId: this.sourceAccountId(),
        triggerAmount: this.triggerAmount(),
        stepIds: pendingRows.map(row => row.step.id),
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
