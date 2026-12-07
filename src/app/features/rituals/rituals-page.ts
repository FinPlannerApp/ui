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
  targetAccountId: number | null;
  targetBucketId: number | null;
  allocationMode: number; // 0=FixedAmount, 1=PercentOfTrigger
  amountOrPercent: number | null;
  description: string;
}

@Component({
  selector: 'app-rituals-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RitualRunnerDialog, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="w-full flex flex-col gap-5 py-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-2xl font-extrabold m-0 gradient-text">Money Rituals</h1>
          <p class="text-sm text-[var(--text-muted)] mt-1 mb-0">
            Automate your Salary Day or bonus split in one click — transfer to obligations, MF SIPs, goals, and emergency buckets.
          </p>
        </div>
        <p-button label="New Ritual" icon="pi pi-plus" (onClick)="openForm()"></p-button>
      </div>

      @if (loading()) {
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <p-skeleton height="180px" borderRadius="16px"></p-skeleton>
          <p-skeleton height="180px" borderRadius="16px"></p-skeleton>
        </div>
      } @else if (rituals().length === 0) {
        <div class="glass-card p-8 rounded-2xl text-center flex flex-col items-center gap-3">
          <i class="pi pi-bolt text-4xl text-amber-400"></i>
          <div class="text-lg font-bold text-main">Create your Salary Day Ritual</div>
          <p class="text-sm text-[var(--text-muted)] max-w-md m-0">
            Set up your monthly payday routine once — we can even recommend transfers based on your active SIPs, obligations, and savings buckets.
          </p>
          <p-button label="Create Salary Ritual" icon="pi pi-sparkles" (onClick)="openForm(true)"></p-button>
        </div>
      } @else {
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          @for (r of rituals(); track r.id) {
            <div class="glass-card p-5 rounded-2xl border border-[var(--glass-border)] flex flex-col justify-between gap-4">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <i class="pi text-amber-400" [ngClass]="r.icon || 'pi-bolt'"></i>
                    <h2 class="text-base font-extrabold m-0 text-main truncate">{{ r.name }}</h2>
                  </div>
                  @if (r.description) {
                    <p class="text-xs text-[var(--text-muted)] mt-1 mb-0">{{ r.description }}</p>
                  }
                  <div class="text-xs text-[var(--text-muted)] mt-1">
                    @if (r.sourceAccountName) { From <b>{{ r.sourceAccountName }}</b> }
                    @if (r.defaultAmount) { · Base {{ r.defaultAmount | currency:'INR':'symbol':'1.0-0' }} }
                    @if (r.lastRunAt) { · Last run {{ r.lastRunAt | date:'mediumDate' }} }
                  </div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <p-button icon="pi pi-pencil" [text]="true" [rounded]="true" size="small" pTooltip="Edit ritual" (onClick)="openEdit(r)"></p-button>
                  <p-button icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" size="small" pTooltip="Delete ritual" (onClick)="remove(r)"></p-button>
                </div>
              </div>

              <div class="flex flex-col gap-1.5 text-xs">
                @for (s of r.steps; track s.id) {
                  <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span class="truncate text-main">
                      {{ s.stepType === 0 ? ('Transfer → ' + (s.targetAccountName || 'Account')) : ('Bucket → ' + (s.targetBucketName || 'Bucket')) }}
                    </span>
                    <span class="font-bold text-emerald-400 shrink-0">
                      {{ s.allocationMode === 1 ? (s.amountOrPercent + '%') : (s.amountOrPercent | currency:'INR':'symbol':'1.0-0') }}
                    </span>
                  </div>
                }
              </div>

              <p-button label="Run Ritual Now" icon="pi pi-bolt" styleClass="w-full" (onClick)="runningRitual.set(r)"></p-button>
            </div>
          }
        </div>
      }
    </div>

    <!-- Create / Edit Ritual Dialog -->
    <p-dialog [header]="form.id ? 'Edit Ritual' : 'Create Money Ritual'" [visible]="formOpen()"
              (visibleChange)="formOpen.set($event)" [modal]="true" [style]="{ width: '95vw', maxWidth: '46rem' }" appendTo="body">
      <div class="flex flex-col gap-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label class="flex flex-col gap-1 text-xs font-semibold text-main">
            Ritual Name
            <input pInputText [(ngModel)]="form.name" maxlength="100" placeholder="e.g. Salary Day Ritual" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-semibold text-main">
            Default Source Account
            <p-select [options]="accountOptions()" optionLabel="label" optionValue="value"
                      [(ngModel)]="form.sourceAccountId" [filter]="true" filterBy="label" [showClear]="true"
                      placeholder="Select salary account" appendTo="body" styleClass="w-full" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-semibold text-main">
            Default Trigger Amount (₹, optional)
            <p-inputnumber [(ngModel)]="form.defaultAmount" mode="currency" currency="INR" locale="en-IN" [min]="0" styleClass="w-full" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-semibold text-main">
            Description (optional)
            <input pInputText [(ngModel)]="form.description" maxlength="300" placeholder="Monthly payday distribution" />
          </label>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--glass-border)]">
          <span class="text-xs font-bold text-[var(--text-muted)] uppercase">Distribution Steps</span>
          <div class="flex gap-2 flex-wrap">
            <p-button label="Smart Recommendations" icon="pi pi-sparkles" size="small" severity="help" [outlined]="true"
                      [loading]="recLoading()" (onClick)="loadRecommendations()"></p-button>
            <p-button label="Add Step" icon="pi pi-plus" size="small" severity="secondary" [outlined]="true"
                      (onClick)="addStep()"></p-button>
          </div>
        </div>

        @if (recommendations().length > 0) {
          <div class="p-3 rounded-xl bg-purple-500/10 border border-purple-500/25 flex flex-col gap-2">
            <div class="text-xs font-bold text-purple-200">Recommended from your SIPs, Obligations, Buckets &amp; Goals (click to add):</div>
            <div class="flex flex-wrap gap-2">
              @for (rec of recommendations(); track $index) {
                <button type="button" (click)="applyRecommendation(rec)"
                        class="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-purple-500/20 border border-white/10 text-xs text-left cursor-pointer text-main">
                  <span class="font-bold text-purple-300">[{{ rec.category }}]</span>
                  {{ rec.targetAccountName || rec.targetBucketName }} · <b>{{ rec.suggestedAmount | currency:'INR':'symbol':'1.0-0' }}</b>
                </button>
              }
            </div>
          </div>
        }

        <div class="flex flex-col gap-2">
          @for (s of form.steps; track $index; let i = $index) {
            <div class="p-3 rounded-xl bg-white/5 border border-[var(--glass-border)] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div class="sm:col-span-3">
                <label class="text-[11px] text-[var(--text-muted)] block mb-1">Action</label>
                <p-select [options]="stepTypeOptions" optionLabel="label" optionValue="value"
                          [(ngModel)]="s.stepType" appendTo="body" styleClass="w-full" />
              </div>
              <div class="sm:col-span-4">
                <label class="text-[11px] text-[var(--text-muted)] block mb-1">{{ s.stepType === 0 ? 'To Account' : 'To Savings Bucket' }}</label>
                @if (s.stepType === 0) {
                  <p-select [options]="accountOptions()" optionLabel="label" optionValue="value"
                            [(ngModel)]="s.targetAccountId" [filter]="true" filterBy="label" placeholder="Target account" appendTo="body" styleClass="w-full" />
                } @else {
                  <p-select [options]="bucketOptions()" optionLabel="label" optionValue="value"
                            [(ngModel)]="s.targetBucketId" [filter]="true" filterBy="label" placeholder="Target bucket" appendTo="body" styleClass="w-full" />
                }
              </div>
              <div class="sm:col-span-2">
                <label class="text-[11px] text-[var(--text-muted)] block mb-1">Mode</label>
                <p-select [options]="modeOptions" optionLabel="label" optionValue="value"
                          [(ngModel)]="s.allocationMode" appendTo="body" styleClass="w-full" />
              </div>
              <div class="sm:col-span-2">
                <label class="text-[11px] text-[var(--text-muted)] block mb-1">{{ s.allocationMode === 1 ? '%' : '₹' }}</label>
                <p-inputnumber [(ngModel)]="s.amountOrPercent" [min]="0" [maxFractionDigits]="2" styleClass="w-full" />
              </div>
              <div class="sm:col-span-1 flex justify-end">
                <p-button icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" size="small" (onClick)="removeStep(i)"></p-button>
              </div>
            </div>
          }
        </div>
      </div>
      <ng-template pTemplate="footer">
        <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="formOpen.set(false)"></p-button>
        <p-button label="Save Ritual" icon="pi pi-check" [loading]="saving()" (onClick)="save()"></p-button>
      </ng-template>
    </p-dialog>

    <app-ritual-runner-dialog [ritual]="runningRitual()" (closed)="runningRitual.set(null)" (executed)="load()" />
  `
})
export class RitualsPage implements OnInit {
  private api = inject(GenericApi);
  private notify = inject(NotificationService);
  private accountState = inject(AccountState);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly recLoading = signal(false);
  readonly rituals = signal<MoneyRitual[]>([]);
  readonly buckets = signal<{ id: number; name: string; accountName?: string }[]>([]);
  readonly recommendations = signal<RitualRecommendation[]>([]);
  readonly formOpen = signal(false);
  readonly runningRitual = signal<MoneyRitual | null>(null);

  readonly stepTypeOptions = [
    { label: 'Transfer', value: 0 },
    { label: 'Savings Bucket', value: 1 }
  ];
  readonly modeOptions = [
    { label: 'Fixed ₹', value: 0 },
    { label: '% of Trigger', value: 1 }
  ];

  readonly accountOptions = computed(() =>
    this.accountState.accounts().map(a => ({ label: a.name, value: a.id }))
  );
  readonly bucketOptions = computed(() =>
    this.buckets().map(b => ({ label: b.accountName ? `${b.name} (${b.accountName})` : b.name, value: b.id }))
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
    await Promise.all([this.accountState.loadAccounts(), this.load(), this.loadBuckets()]);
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

  async loadBuckets(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.get<any[]>('SavingsBuckets/all'));
      if (res.isSuccess) this.buckets.set(res.value ?? []);
    } catch { /* non-critical */ }
  }

  openForm(autoRecommend = false): void {
    this.recommendations.set([]);
    this.form = {
      id: null,
      name: autoRecommend ? 'Salary Day Ritual' : '',
      description: '',
      sourceAccountId: null,
      defaultAmount: null,
      steps: autoRecommend ? [] : [{ stepType: 0, targetAccountId: null, targetBucketId: null, allocationMode: 0, amountOrPercent: null, description: '' }]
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
        stepType: s.stepType,
        targetAccountId: s.targetAccountId ?? null,
        targetBucketId: s.targetBucketId ?? null,
        allocationMode: s.allocationMode,
        amountOrPercent: s.amountOrPercent,
        description: s.description ?? ''
      }))
    };
    this.formOpen.set(true);
  }

  addStep(): void {
    this.form.steps.push({ stepType: 0, targetAccountId: null, targetBucketId: null, allocationMode: 0, amountOrPercent: null, description: '' });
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
      stepType: rec.stepType,
      targetAccountId: rec.targetAccountId ?? null,
      targetBucketId: rec.targetBucketId ?? null,
      allocationMode: 0,
      amountOrPercent: rec.suggestedAmount,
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
        steps: this.form.steps.filter(s => (s.amountOrPercent ?? 0) > 0)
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
