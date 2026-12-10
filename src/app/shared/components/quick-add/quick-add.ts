import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AccountState } from '../../../core/state/account-state.service';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CategorySuggestionService } from '../../../core/services/category-suggestion.service';
import { TransactionService } from '../../../features/transactions/transaction';
import { Category } from '../../../features/categories/category';
import { TransactionType } from '../../../core/models/transaction-type';
import { toDateOnlyString } from '../../../core/utils/date-utils';
import { sharedPrimeModules } from '../../prime-imports';
import { QuickAddService } from './quick-add.service';

const LAST_KEY = 'finplanner_quickadd_last';

/**
 * Fast entry: amount first, everything else remembered. The account and category default to what you used last
 * (or your defaults from Transaction settings). Rules still fill category/merchant/tags on the server when left empty.
 */
@Component({
  selector: 'app-quick-add',
  standalone: true,
  imports: [CommonModule, FormsModule, ...sharedPrimeModules],
  templateUrl: './quick-add.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class QuickAdd {
  readonly svc = inject(QuickAddService);
  private accountState = inject(AccountState);
  private transactions = inject(TransactionService);
  private categoryService = inject(Category);
  private settings = inject(UserSettingsService);
  private notify = inject(NotificationService);
  private categorySuggestion = inject(CategorySuggestionService);

  categoryTouched = signal(false);
  categoryAuto = signal(false);

  readonly TransactionType = TransactionType;
  amount = signal<number | null>(null);
  description = signal('');
  type = signal<TransactionType>(TransactionType.Expense);
  isTransfer = signal(false);
  accountId = signal<number | null>(null);
  destinationAccountId = signal<number | null>(null);
  categoryId = signal<number | null>(null);
  saving = signal(false);
  categories = signal<any[]>([]);
  private loaded = false;

  accounts = computed(() => this.accountState.accounts().filter((a: any) => !a.isArchived));
  destinationAccounts = computed(() => this.accounts().filter((a: any) => a.id !== this.accountId()));
  canSave = computed(() => {
    const baseValid = !!this.amount() && this.amount()! > 0 && !!this.description().trim() && !!this.accountId() && !this.saving();
    if (!baseValid) return false;
    if (this.isTransfer()) {
      return !!this.destinationAccountId() && this.destinationAccountId() !== this.accountId();
    }
    return true;
  });

  constructor() {
    effect(() => { if (this.svc.visible()) void this.prepare(); });
  }

  private readLast(): { accountId?: number; categoryId?: number } {
    try { return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') ?? {}; } catch { return {}; }
  }

  setMode(mode: 'expense' | 'income' | 'transfer'): void {
    if (mode === 'transfer') {
      this.isTransfer.set(true);
      this.type.set(TransactionType.Expense);
      const currentCat = this.categories().find(c => c.id === this.categoryId());
      if (!currentCat?.isTransferCategory) {
        const transferCat = this.categories().find(c => c.isTransferCategory);
        if (transferCat) this.categoryId.set(transferCat.id);
      }
      if (this.destinationAccountId() === this.accountId()) {
        this.destinationAccountId.set(null);
      }
      return;
    }

    this.isTransfer.set(false);
    this.type.set(mode === 'income' ? TransactionType.Income : TransactionType.Expense);
    const currentCat = this.categories().find(c => c.id === this.categoryId());
    if (currentCat?.isTransferCategory) {
      this.categoryId.set(null);
    }
  }

  onAccountChange(id: number | null): void {
    this.accountId.set(id);
    if (this.destinationAccountId() === id) {
      this.destinationAccountId.set(null);
    }
  }

  onCategoryChange(id: number | null): void {
    this.categoryTouched.set(id !== null);
    this.categoryAuto.set(false);
    this.categoryId.set(id);
    const cat = this.categories().find(c => c.id === id);
    if (cat?.isTransferCategory) {
      this.isTransfer.set(true);
      this.type.set(TransactionType.Expense);
      if (this.destinationAccountId() === this.accountId()) {
        this.destinationAccountId.set(null);
      }
    } else if (id !== null && this.isTransfer()) {
      this.isTransfer.set(false);
    }
  }

  onDescriptionChange(val: string): void {
    this.description.set(val);
    if (!this.isTransfer() && !this.categoryTouched() && val.trim().length >= 2) {
      const sug = this.categorySuggestion.suggest(val, this.amount() ?? 0, this.type(), this.categories());
      if (sug.categoryId) {
        this.categoryId.set(sug.categoryId);
        this.categoryAuto.set(true);
      }
    }
  }

  private async prepare(): Promise<void> {
    this.amount.set(null);
    this.description.set('');
    this.categoryTouched.set(false);
    this.categoryAuto.set(false);
    void this.categorySuggestion.ensureLoaded();
    this.type.set(TransactionType.Expense);
    this.isTransfer.set(false);
    this.destinationAccountId.set(null);
    if (!this.loaded) {
      this.loaded = true;
      try { await this.accountState.loadAccounts(); } catch { /* picker may be empty */ }
      try {
        const cats = await firstValueFrom(this.categoryService.getTransactionCategories());
        this.categories.set((cats ?? []).map((c: any) => ({ ...c, path: c.path ?? c.name })));
      } catch { /* optional */ }
    }
    let def: { defaultAccountId?: number | null; defaultCategoryId?: number | null } = {};
    try { def = await this.settings.getTransactions(); } catch { /* defaults */ }
    const last = this.readLast();
    const ids = new Set(this.accounts().map((a: any) => a.id));
    const acc = [last.accountId, def.defaultAccountId, this.accounts()[0]?.id].find(x => x && ids.has(x)) ?? null;
    this.accountId.set(acc as number | null);
    const nonTransferCats = new Set(this.categories().filter(c => !c.isTransferCategory).map(c => c.id));
    const cat = [last.categoryId, def.defaultCategoryId].find(x => x && nonTransferCats.has(x)) ?? null;
    this.categoryId.set(cat as number | null);
  }

  async save(again = false): Promise<void> {
    if (!this.canSave()) return;
    this.saving.set(true);
    try {
      if (this.isTransfer()) {
        await firstValueFrom(this.transactions.createTransfer(this.accountId()!, {
          amount: this.amount()!,
          date: toDateOnlyString(new Date())!,
          destinationAccountId: this.destinationAccountId()!,
          description: this.description().trim(),
          transactionCategoryId: this.categoryId()
        }));
      } else {
        await firstValueFrom(this.transactions.upsertTransaction(this.accountId()!, {
          description: this.description().trim(),
          amount: this.amount()!,
          date: toDateOnlyString(new Date())!,
          type: this.type(),
          transactionCategoryId: this.categoryId(),
          merchantId: null,
          notes: null,
          tags: []
        } as any));
      }
      try { localStorage.setItem(LAST_KEY, JSON.stringify({ accountId: this.accountId(), categoryId: this.categoryId() })); } catch { /* storage blocked */ }
      this.categorySuggestion.invalidate();
      await this.accountState.refresh();
      this.notify.showSuccess(this.isTransfer() ? 'Transfer recorded.' : 'Transaction added.');
      if (again) {
        this.amount.set(null);
        this.description.set('');
        this.categoryTouched.set(false);
        this.categoryAuto.set(false);
        void this.categorySuggestion.ensureLoaded(true);
      } else {
        this.svc.close();
      }
    } catch (err: any) {
      this.notify.showError(err?.error?.message || err?.message || 'Could not save the transaction.');
    } finally { this.saving.set(false); }
  }
}
