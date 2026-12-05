import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InputNumberModule } from 'primeng/inputnumber';
import { SelectModule } from 'primeng/select';
import type { Goal } from '../../core/models/goal.model';
import { fromDateOnlyString } from '../../core/utils/date-utils';
import { ModuleTabs } from '../../shared/components/module-tabs/module-tabs';
import { GOAL_TABS } from './goal-tabs';
import { GoalService } from './goal.service';

@Component({
  selector: 'app-goal-calculator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CurrencyPipe, FormsModule, InputNumberModule, ModuleTabs, SelectModule],
  templateUrl: './goal-calculator.html',
})
export class GoalCalculator implements OnInit {
  private readonly goalService = inject(GoalService);
  readonly tabs = GOAL_TABS;
  readonly goals = signal<Goal[]>([]);

  selectedGoalId: number | null = null;
  target: number | null = null;
  savings = 0;
  months = 12;
  inflation = 0;
  annualReturn = 0;
  monthlyContribution: number | null = null;

  async ngOnInit(): Promise<void> {
    try {
      this.goals.set(await this.goalService.getAll());
    } catch {
      // Manual planning is available independently of saved goals.
    }
  }

  useGoal(id: number | null): void {
    this.selectedGoalId = id;
    const goal = this.goals().find(item => item.id === id);
    if (!goal) return;

    this.target = goal.targetAmount;
    this.savings = Math.max(0, goal.currentAmount);
    this.inflation = 0;

    const due = fromDateOnlyString(goal.targetDate);
    const today = new Date();
    const monthsUntilDue = due
      ? (due.getFullYear() - today.getFullYear()) * 12 + due.getMonth() - today.getMonth() + (due.getDate() > today.getDate() ? 1 : 0)
      : 0;
    this.months = due && monthsUntilDue >= 0 && due >= new Date(today.getFullYear(), today.getMonth(), today.getDate())
      ? Math.min(600, Math.max(1, monthsUntilDue))
      : 12;
  }

  estimate() {
    if (!this.target || this.target <= 0 || !this.months || this.months < 1) return null;

    const monthlyRate = Math.expm1(Math.log1p((this.annualReturn ?? 0) / 100) / 12);
    const growth = Math.exp(this.months * Math.log1p(monthlyRate));
    const contributionFactor = monthlyRate === 0 ? this.months : Math.expm1(this.months * Math.log1p(monthlyRate)) / monthlyRate;
    const futureTarget = this.target * Math.pow(1 + (this.inflation ?? 0) / 100, this.months / 12);
    const futureSavings = (this.savings ?? 0) * growth;
    const monthlyRequired = Math.max(0, (futureTarget - futureSavings) / contributionFactor);
    const projected = this.monthlyContribution === null ? null : futureSavings + this.monthlyContribution * contributionFactor;

    return {
      futureTarget,
      monthlyRequired,
      projected,
      shortfall: projected === null ? null : Math.max(0, futureTarget - projected),
    };
  }
}
