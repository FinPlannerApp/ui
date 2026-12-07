import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { GenericApi } from '../../../core/services/generic-api';
import { NotificationService } from '../../../core/services/notification.service';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { Account } from '../account';
import { CreditUtilization } from '../credit-utilization';
import { CcHistory } from '../cc-history/cc-history';

interface CardRewardEntry {
  id: number;
  rewardType: string;
  pointsEarned: number;
  pointsRedeemed: number;
  pointsExpired: number;
  pointsRemaining: number;
  cashbackAmount: number;
  expiryDate?: string | null;
  sourceNote?: string | null;
  redemptionNote?: string | null;
  createdAt: string;
}

interface CardRewardsOverview {
  accountId: number;
  pointValueRupees: number;
  availablePoints: number;
  estimatedPointsRupeeValue: number;
  totalPointsEarned: number;
  totalPointsRedeemed: number;
  totalPointsExpired: number;
  totalCardCashback: number;
  nextExpiryDate?: string | null;
  expiringIn30Days: number;
  entries: CardRewardEntry[];
}

/** Credit Card ledger header: utilization, statement bill/due summary, card rewards & cashback, quick actions, and lazy payment history. */
@Component({
  selector: 'app-cc-ledger-overview',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, CreditUtilization, CcHistory, ...sharedPrimeModules],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div class="lg:col-span-4">
          <app-credit-utilization [account]="account()" />
        </div>

        <div class="lg:col-span-8 glass-card p-4 sm:p-5 rounded-2xl border border-purple-500/30 bg-gradient-to-r from-purple-950/20 via-purple-900/10 to-black/20 shadow-lg flex flex-col justify-between gap-4">
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center">
                <i class="pi pi-credit-card text-purple-300 text-base"></i>
              </div>
              <span class="font-extrabold text-sm sm:text-base text-purple-200">Credit Card Overview</span>
            </div>
            <div class="flex items-center gap-2 flex-wrap">
              <p-button label="Record Statement Bill" icon="pi pi-receipt" severity="help" [outlined]="true" size="small" (onClick)="recordBill.emit()" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
              <p-button label="Pay Bill" icon="pi pi-wallet" severity="success" [outlined]="true" size="small" (onClick)="payBill.emit()" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
              <a [routerLink]="['/app/accounts', account().id, 'settings']" [state]="{ returnTo: returnTo() }" class="no-underline">
                <p-button label="Settings" icon="pi pi-cog" severity="secondary" [outlined]="true" size="small" styleClass="rounded-xl font-bold px-3 py-1.5 text-xs"></p-button>
              </a>
            </div>
          </div>

          @if (account().creditCardDetails; as details) {
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Recorded Bill Amount</span>
                @if (ccBreakdown()?.latestBillAmount !== null && ccBreakdown()?.latestBillAmount !== undefined) {
                  <div class="flex flex-col items-start gap-1">
                    <span class="font-black text-white text-sm sm:text-base">{{ ccBreakdown()!.latestBillAmount | currency:'INR':'symbol':'1.0-0' }}</span>
                    @if (ccBreakdown()?.latestBillIsPaid) {
                      <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 border border-emerald-500/30">
                        <i class="pi pi-check-circle"></i> Obligation Cleared
                      </span>
                    } @else if ((ccBreakdown()?.totalPaidForCycle ?? 0) > 0) {
                      <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                        {{ ccBreakdown()!.totalPaidForCycle | currency:'INR':'symbol':'1.0-0' }} Paid ({{ ccBreakdown()!.remainingBillAmount | currency:'INR':'symbol':'1.0-0' }} Pending)
                      </span>
                    } @else {
                      <span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30">
                        Unpaid ({{ ccBreakdown()!.latestBillAmount | currency:'INR':'symbol':'1.0-0' }} Pending)
                      </span>
                    }
                  </div>
                } @else if (ccBreakdown()?.statementOutstanding) {
                  <span class="font-black text-white text-sm sm:text-base">{{ ccBreakdown()!.statementOutstanding | currency:'INR':'symbol':'1.0-0' }}</span>
                } @else {
                  <span class="font-bold text-white text-sm">—</span>
                }
              </div>

              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Minimum Due</span>
                <div class="flex flex-col items-start gap-1">
                  <span class="font-black text-sm sm:text-base" [class.text-emerald-400]="ccBreakdown()?.isMinimumDuePaid" [class.text-rose-400]="!ccBreakdown()?.isMinimumDuePaid">
                    {{ (ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount) ? ((ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount) | currency:'INR':'symbol':'1.0-0') : '—' }}
                  </span>
                  @if ((ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount) && (ccBreakdown()?.minimumDueAmount ?? details.minimumDueAmount)! > 0) {
                    @if (ccBreakdown()?.isMinimumDuePaid || ccBreakdown()?.latestBillIsPaid) {
                      <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1 border border-emerald-500/30">
                        <i class="pi pi-check text-[9px]"></i> Min Due Paid
                      </span>
                    } @else {
                      <span class="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold border border-rose-500/30">
                        Unpaid
                      </span>
                    }
                  }
                </div>
              </div>

              <div>
                <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Due Date</span>
                <span class="font-bold text-amber-300 text-sm sm:text-base">
                  {{ (ccBreakdown()?.dueDate ?? details.dueDate) ? ((ccBreakdown()?.dueDate ?? details.dueDate) | date:'mediumDate') : '—' }}
                </span>
              </div>

              @if (details.interestRate) {
                <div>
                  <span class="text-[var(--text-muted)] font-semibold block mb-0.5">Interest Rate</span>
                  <span class="font-bold text-white text-sm sm:text-base">{{ details.interestRate }}% APR</span>
                </div>
              }
            </div>
          }
        </div>
      </div>

      <!-- Card-Level Rewards & Cashback Tracker (not bill payment tracking) -->
      <div class="glass-card p-4 sm:p-5 rounded-2xl border border-amber-500/25">
        <div class="flex items-center justify-between flex-wrap gap-2">
          <button type="button" (click)="toggleRewards()" [attr.aria-expanded]="rewardsExpanded()"
                  class="flex items-center gap-2 bg-transparent border-0 p-0 cursor-pointer text-left">
            <i class="pi pi-gift text-amber-300"></i>
            <span class="font-extrabold text-sm sm:text-base text-amber-200">Card Rewards &amp; Cashback</span>
            <span class="text-xs text-[var(--text-muted)]">({{ rewardsExpanded() ? 'Hide' : 'Click to load' }})</span>
            <i class="pi text-xs text-[var(--text-muted)]" [class.pi-chevron-down]="!rewardsExpanded()" [class.pi-chevron-up]="rewardsExpanded()"></i>
          </button>

          <div class="flex items-center gap-2 flex-wrap">
            <p-button label="Add Reward / Cashback" icon="pi pi-plus" size="small" severity="warn" [outlined]="true"
                      (onClick)="openRecordReward()"></p-button>
            @if ((rewards()?.availablePoints ?? 0) > 0) {
              <p-button label="Redeem Points" icon="pi pi-sparkles" size="small" severity="success" [outlined]="true"
                        (onClick)="openRedeem()"></p-button>
            }
          </div>
        </div>

        @if (rewardsExpanded()) {
          <div class="mt-3 flex flex-col gap-3">
            @if (rewardsLoading()) {
              <p class="text-xs text-[var(--text-muted)] m-0">Loading rewards…</p>
            } @else if (rewards(); as r) {
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div class="p-3 rounded-xl bg-white/5 border border-white/10">
                  <span class="text-[var(--text-muted)] block">Available Points</span>
                  <span class="text-base font-extrabold text-amber-300">{{ r.availablePoints | number:'1.0-2' }} pts</span>
                  <span class="block text-[11px] text-[var(--text-muted)]">≈ {{ r.estimatedPointsRupeeValue | currency:'INR':'symbol':'1.0-0' }} (₹{{ r.pointValueRupees }}/pt)</span>
                </div>
                <div class="p-3 rounded-xl bg-white/5 border border-white/10">
                  <span class="text-[var(--text-muted)] block">Card Cashback</span>
                  <span class="text-base font-extrabold text-emerald-400">{{ r.totalCardCashback | currency:'INR':'symbol':'1.0-2' }}</span>
                  <span class="block text-[11px] text-[var(--text-muted)]">From card spend &amp; offers</span>
                </div>
                <div class="p-3 rounded-xl bg-white/5 border border-white/10">
                  <span class="text-[var(--text-muted)] block">Points Redeemed</span>
                  <span class="text-base font-extrabold text-white">{{ r.totalPointsRedeemed | number:'1.0-2' }} pts</span>
                </div>
                <div class="p-3 rounded-xl bg-white/5 border border-white/10">
                  <span class="text-[var(--text-muted)] block">Expiring (30d)</span>
                  <span class="text-base font-extrabold" [class.text-rose-400]="r.expiringIn30Days > 0" [class.text-white]="r.expiringIn30Days === 0">
                    {{ r.expiringIn30Days | number:'1.0-2' }} pts
                  </span>
                  @if (r.nextExpiryDate) {
                    <span class="block text-[11px] text-[var(--text-muted)]">Next: {{ r.nextExpiryDate | date:'dd MMM yy' }}</span>
                  }
                </div>
              </div>

              @if (r.entries.length === 0) {
                <p class="text-xs text-[var(--text-muted)] m-0">No card rewards or cashback logged yet. Use “Add Reward / Cashback” to track points, milestones, or spend cashback.</p>
              } @else {
                <div class="flex flex-col gap-1.5">
                  @for (e of r.entries; track e.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/5 border border-white/10 text-xs">
                      <div class="min-w-0">
                        <div class="font-bold text-white flex items-center gap-2 flex-wrap">
                          <span class="px-1.5 py-0.5 rounded text-[10px] font-bold"
                                [ngClass]="e.rewardType === 'Cashback' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'">
                            {{ e.rewardType }}
                          </span>
                          <span>{{ e.sourceNote || (e.rewardType === 'Cashback' ? 'Card Cashback' : 'Reward Points') }}</span>
                        </div>
                        <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {{ e.createdAt | date:'mediumDate' }}
                          @if (e.expiryDate) { · Expires {{ e.expiryDate | date:'mediumDate' }} }
                          @if (e.redemptionNote) { · {{ e.redemptionNote }} }
                        </div>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                        @if (e.rewardType === 'Cashback') {
                          <span class="font-extrabold text-emerald-400">+{{ e.cashbackAmount | currency:'INR':'symbol':'1.0-2' }}</span>
                        } @else {
                          <span class="font-extrabold text-amber-300">{{ e.pointsRemaining | number:'1.0-2' }} / {{ e.pointsEarned | number:'1.0-2' }} pts</span>
                        }
                        <p-button icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" size="small"
                                  pTooltip="Remove entry" (onClick)="deleteReward(e.id)"></p-button>
                      </div>
                    </div>
                  }
                </div>
              }
            }
          </div>
        }
      </div>

      <app-cc-history [accountId]="account().id" [selectedDate]="selectedDate()" [refreshKey]="ccBreakdown()" />
    </div>

    <!-- Record Card Reward / Cashback Modal -->
    <p-dialog header="Record Card Reward or Cashback" [visible]="recordOpen()" (visibleChange)="recordOpen.set($event)"
              [modal]="true" [style]="{ width: '94vw', maxWidth: '28rem' }" appendTo="body">
      <div class="flex flex-col gap-3">
        <div class="flex gap-2">
          <p-button label="Reward Points" size="small" [outlined]="rewardForm.rewardType !== 'Points'" (onClick)="rewardForm.rewardType = 'Points'"></p-button>
          <p-button label="Card Cashback (₹)" size="small" [outlined]="rewardForm.rewardType !== 'Cashback'" (onClick)="rewardForm.rewardType = 'Cashback'"></p-button>
        </div>
        <label class="flex flex-col gap-1 text-xs font-semibold text-main">
          {{ rewardForm.rewardType === 'Cashback' ? 'Cashback Amount (₹)' : 'Points Earned' }}
          <p-inputnumber [(ngModel)]="rewardForm.amount" [min]="0" [maxFractionDigits]="2" styleClass="w-full" />
        </label>
        @if (rewardForm.rewardType === 'Points') {
          <label class="flex flex-col gap-1 text-xs font-semibold text-main">
            Point Value (₹ per point)
            <p-inputnumber [(ngModel)]="rewardForm.pointValueRupees" [min]="0.01" [maxFractionDigits]="4" styleClass="w-full" />
          </label>
          <label class="flex flex-col gap-1 text-xs font-semibold text-main">
            Expiry Date (optional)
            <input pInputText type="date" [(ngModel)]="rewardForm.expiryDate" class="w-full" />
          </label>
        }
        <label class="flex flex-col gap-1 text-xs font-semibold text-main">
          Note (e.g. Dining 5x, Milestone bonus)
          <input pInputText [(ngModel)]="rewardForm.sourceNote" maxlength="200" class="w-full" placeholder="Optional note" />
        </label>
      </div>
      <ng-template pTemplate="footer">
        <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="recordOpen.set(false)"></p-button>
        <p-button label="Save" icon="pi pi-check" [loading]="rewardSaving()" (onClick)="saveReward()"></p-button>
      </ng-template>
    </p-dialog>

    <!-- Redeem Points Modal -->
    <p-dialog header="Redeem Reward Points" [visible]="redeemOpen()" (visibleChange)="redeemOpen.set($event)"
              [modal]="true" [style]="{ width: '94vw', maxWidth: '26rem' }" appendTo="body">
      <div class="flex flex-col gap-3">
        <p class="text-xs text-[var(--text-muted)] m-0">Available: <strong>{{ rewards()?.availablePoints ?? 0 | number:'1.0-2' }} pts</strong></p>
        <label class="flex flex-col gap-1 text-xs font-semibold text-main">
          Points to Redeem
          <p-inputnumber [(ngModel)]="redeemForm.points" [min]="1" [max]="rewards()?.availablePoints ?? 0" [maxFractionDigits]="2" styleClass="w-full" />
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-main">
          Statement Credit (₹, optional — credits card balance)
          <p-inputnumber [(ngModel)]="redeemForm.statementCreditAmount" mode="currency" currency="INR" locale="en-IN" [min]="0" styleClass="w-full" />
        </label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-main">
          Redemption Note (e.g. Amazon voucher, Statement credit)
          <input pInputText [(ngModel)]="redeemForm.redemptionNote" maxlength="200" class="w-full" />
        </label>
      </div>
      <ng-template pTemplate="footer">
        <p-button label="Cancel" severity="secondary" [text]="true" (onClick)="redeemOpen.set(false)"></p-button>
        <p-button label="Redeem" icon="pi pi-check" [loading]="rewardSaving()" (onClick)="saveRedeem()"></p-button>
      </ng-template>
    </p-dialog>
  `
})
export class CcLedgerOverview {
  private api = inject(GenericApi);
  private notify = inject(NotificationService);

  readonly account = input.required<Account>();
  readonly ccBreakdown = input<any | null>(null);
  readonly selectedDate = input<Date | null>(null);
  readonly returnTo = input<string>('/app/accounts');

  readonly recordBill = output<void>();
  readonly payBill = output<void>();

  readonly rewardsExpanded = signal(false);
  readonly rewardsLoading = signal(false);
  readonly rewardSaving = signal(false);
  readonly rewards = signal<CardRewardsOverview | null>(null);
  readonly recordOpen = signal(false);
  readonly redeemOpen = signal(false);

  rewardForm = { rewardType: 'Points', amount: null as number | null, expiryDate: '', sourceNote: '', pointValueRupees: 0.25 as number | null };
  redeemForm = { points: null as number | null, statementCreditAmount: null as number | null, redemptionNote: '' };
  private loadedForId: number | null = null;

  constructor() {
    effect(() => {
      const a = this.account();
      if (this.loadedForId !== a.id) {
        this.rewards.set(null);
        this.loadedForId = a.id;
        this.rewardForm.pointValueRupees = a.creditCardDetails?.rewardPointValueRupees ?? 0.25;
        if (this.rewardsExpanded()) void this.loadRewards();
      }
    });
  }

  toggleRewards(): void {
    const next = !this.rewardsExpanded();
    this.rewardsExpanded.set(next);
    if (next && this.rewards() === null) void this.loadRewards();
  }

  async loadRewards(): Promise<void> {
    this.rewardsLoading.set(true);
    try {
      const res = await firstValueFrom(this.api.get<CardRewardsOverview>(`Accounts/${this.account().id}/card-rewards`));
      if (res.isSuccess) this.rewards.set(res.value);
    } catch { /* non-critical */ } finally {
      this.rewardsLoading.set(false);
    }
  }

  openRecordReward(): void {
    this.rewardForm = {
      rewardType: 'Points',
      amount: null,
      expiryDate: '',
      sourceNote: '',
      pointValueRupees: this.rewards()?.pointValueRupees ?? this.account().creditCardDetails?.rewardPointValueRupees ?? 0.25
    };
    this.recordOpen.set(true);
  }

  openRedeem(): void {
    this.redeemForm = { points: null, statementCreditAmount: null, redemptionNote: '' };
    this.redeemOpen.set(true);
  }

  async saveReward(): Promise<void> {
    if (!this.rewardForm.amount || this.rewardForm.amount <= 0) {
      this.notify.showError('Enter a positive reward amount.');
      return;
    }
    this.rewardSaving.set(true);
    try {
      const res = await firstValueFrom(this.api.post<any>(`Accounts/${this.account().id}/card-rewards/record`, {
        rewardType: this.rewardForm.rewardType,
        amount: this.rewardForm.amount,
        expiryDate: this.rewardForm.expiryDate || null,
        sourceNote: this.rewardForm.sourceNote || null,
        pointValueRupees: this.rewardForm.pointValueRupees
      }));
      if (res.isSuccess) {
        this.recordOpen.set(false);
        this.rewardsExpanded.set(true);
        this.notify.showSuccess('Card reward recorded.');
        await this.loadRewards();
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not record reward.');
    } finally {
      this.rewardSaving.set(false);
    }
  }

  async saveRedeem(): Promise<void> {
    if (!this.redeemForm.points || this.redeemForm.points <= 0) {
      this.notify.showError('Enter points to redeem.');
      return;
    }
    this.rewardSaving.set(true);
    try {
      const res = await firstValueFrom(this.api.post<any>(`Accounts/${this.account().id}/card-rewards/redeem`, {
        points: this.redeemForm.points,
        statementCreditAmount: this.redeemForm.statementCreditAmount || null,
        redemptionNote: this.redeemForm.redemptionNote || null
      }));
      if (res.isSuccess) {
        this.redeemOpen.set(false);
        this.notify.showSuccess('Points redeemed.');
        await this.loadRewards();
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not redeem points.');
    } finally {
      this.rewardSaving.set(false);
    }
  }

  async deleteReward(entryId: number): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.post<any>(`Accounts/${this.account().id}/card-rewards/delete`, { id: entryId }));
      if (res.isSuccess) {
        this.notify.showSuccess('Reward entry removed.');
        await this.loadRewards();
      }
    } catch (err: any) {
      this.notify.showError(err?.message || 'Could not delete entry.');
    }
  }
}
