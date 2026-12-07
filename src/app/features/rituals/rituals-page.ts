import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { GenericApi } from '../../core/services/generic-api';
import { NotificationService } from '../../core/services/notification.service';
import { AccountState } from '../../core/state/account-state.service';
import { sharedPrimeModules } from '../../shared/prime-imports';
import { MoneyRitual, RitualRunnerDialog } from './ritual-runner-dialog';

interface RitualRecommendation {
  category: string;
  stepType: number;
  targetAccountId?: number | null;
  targetAccountName?: string | null;
  targetBucketId?: number | null;
  targetBucketName?: string | null;
  suggestedAmount: number;
  reason: string;
}

interface EditableStep {
  stepType: number; // 0=Transfer, 1=SavingsBucket
  sourceAccountId: number | null;
  targetAccountId: number | null;
  targetBucketId: number | null;
  allocationMode: number; // 0=FixedAmount, 1=PercentOfTrigger
  amountOrPercent: number | null;
  conditionType: number; // 0=Always, 1=TopUpToMinBalance, 2=CoverMonthlyShortfall, 3=PayCreditCardDue, 4=CapAtTarget, 5=SweepSourceAboveFloor, 6=SourceMinBalanceGuard, 7=RemainderOfTrigger
  conditionThreshold: number | null;
  description: string;
}

@Component({
  selector: 'app-rituals-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RitualRunnerDialog, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rituals-page.html'
})
export class RitualsPage implements OnInit {
  private api = inject(GenericApi);
  private notify = inject(NotificationService);
  private accountState = inject(AccountState);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly recLoading = signal(false);
  readonly rituals = signal<MoneyRitual[]>([]);
  readonly recommendations = signal<RitualRecommendation[]>([]);
  readonly formOpen = signal(false);
  readonly runningRitual = signal<MoneyRitual | null>(null);

  readonly modeOptions = [
    { label: 'Fixed ₹', value: 0 },
    { label: '% of Trigger', value: 1 }
  ];

  readonly conditionOptions = [
    { label: 'Always (Fixed / %)', value: 0 },
    { label: 'Top up to Min Balance', value: 1 },
    { label: 'Cover Monthly SIP & EMI Shortfall', value: 2 },
    { label: 'Pay Credit Card Full Due', value: 3 },
    { label: 'Cap at Goal / Target', value: 4 },
    { label: 'Sweep Source Above Floor', value: 5 },
    { label: 'Only if Source ≥ Floor', value: 6 },
    { label: 'Remainder of Trigger', value: 7 }
  ];

  conditionLabel(c?: number, threshold?: number | null): string {
    switch (c) {
      case 1: return `Min Bal ₹${(threshold ?? 0).toLocaleString('en-IN')}`;
      case 2: return 'SIP & EMI Shortfall';
      case 3: return 'CC Full Due';
      case 4: return `Cap ₹${(threshold ?? 0).toLocaleString('en-IN')}`;
      case 5: return `Sweep > ₹${(threshold ?? 0).toLocaleString('en-IN')}`;
      case 6: return `If Src ≥ ₹${(threshold ?? 0).toLocaleString('en-IN')}`;
      case 7: return 'Remainder';
      default: return '';
    }
  }

  readonly accountOptions = computed(() =>
    this.accountState.accounts().map(a => ({ label: a.name, value: a.id }))
  );

  form = {
    id: null as number | null,
    name: '',
    description: '',
    sourceAccountId: null as number | null,
    defaultAmount: null as number | null,
    steps: [] as EditableStep[]
  };

  async ngOnInit(): Promise<void> {
    await Promise.all([this.accountState.loadAccounts(), this.load()]);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await firstValueFrom(this.api.get<MoneyRitual[]>('Rituals'));
      if (res.isSuccess) this.rituals.set(res.value ?? []);
    } finally {
      this.loading.set(false);
    }
  }

  openForm(autoRecommend = false): void {
    this.recommendations.set([]);
    this.form = {
      id: null,
      name: autoRecommend ? 'Salary Day Ritual' : '',
      description: '',
      sourceAccountId: null,
      defaultAmount: null,
      steps: autoRecommend ? [] : [{ stepType: 0, sourceAccountId: null, targetAccountId: null, targetBucketId: null, allocationMode: 0, amountOrPercent: null, conditionType: 0, conditionThreshold: null, description: '' }]
    };
    this.formOpen.set(true);
    if (autoRecommend) void this.loadRecommendations();
  }

  openEdit(r: MoneyRitual): void {
    this.recommendations.set([]);
    this.form = {
      id: r.id,
      name: r.name,
      description: r.description ?? '',
      sourceAccountId: r.sourceAccountId ?? null,
      defaultAmount: r.defaultAmount ?? null,
      steps: r.steps.map(s => ({
        stepType: 0,
        sourceAccountId: s.sourceAccountId ?? null,
        targetAccountId: s.targetAccountId ?? null,
        targetBucketId: null,
        allocationMode: s.allocationMode,
        amountOrPercent: s.amountOrPercent,
        conditionType: s.conditionType ?? 0,
        conditionThreshold: s.conditionThreshold ?? null,
        description: s.description ?? ''
      }))
    };
    this.formOpen.set(true);
  }

  addStep(): void {
    this.form.steps.push({ stepType: 0, sourceAccountId: null, targetAccountId: null, targetBucketId: null, allocationMode: 0, amountOrPercent: null, conditionType: 0, conditionThreshold: null, description: '' });
  }

  removeStep(i: number): void {
    this.form.steps.splice(i, 1);
  }

  async loadRecommendations(): Promise<void> {
    this.recLoading.set(true);
    try {
      const q = this.form.sourceAccountId ? `?sourceAccountId=${this.form.sourceAccountId}` : '';
      const res = await firstValueFrom(this.api.get<RitualRecommendation[]>(`Rituals/recommendations${q}`));
      if (res.isSuccess) this.recommendations.set(res.value ?? []);
    } finally {
      this.recLoading.set(false);
    }
  }

  applyRecommendation(rec: RitualRecommendation): void {
    this.form.steps.push({
      stepType: 0,
      sourceAccountId: null,
      targetAccountId: rec.targetAccountId ?? null,
      targetBucketId: null,
      allocationMode: 0,
      amountOrPercent: rec.suggestedAmount,
      conditionType: 0,
      conditionThreshold: null,
      description: rec.reason
    });
  }

  async save(): Promise<void> {
    if (!this.form.name.trim()) {
      this.notify.showError('Give the ritual a name.');
      return;
    }
    this.saving.set(true);
    try {
      const res = await firstValueFrom(this.api.post<MoneyRitual>('Rituals/upsert', {
        id: this.form.id,
        name: this.form.name,
        description: this.form.description || null,
        sourceAccountId: this.form.sourceAccountId,
        defaultAmount: this.form.defaultAmount,
        steps: this.form.steps
          .filter(s => s.conditionType !== 0 || (s.amountOrPercent ?? 0) > 0)
          .map(s => ({ ...s, amountOrPercent: s.amountOrPercent ?? 0 }))
      }));
      if (res.isSuccess) {
        this.formOpen.set(false);
        this.notify.showSuccess('Ritual saved.');
        await this.load();
      } else {
        this.notify.showError(res.error?.description || 'Could not save ritual.');
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not save ritual.');
    } finally {
      this.saving.set(false);
    }
  }

  async remove(r: MoneyRitual): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.post<boolean>(`Rituals/${r.id}/delete`, {}));
      if (res.isSuccess) {
        this.notify.showSuccess(`Ritual "${r.name}" deleted.`);
        await this.load();
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not delete ritual.');
    }
  }
}
