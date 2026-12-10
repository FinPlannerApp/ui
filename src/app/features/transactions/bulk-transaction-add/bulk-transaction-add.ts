import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MessageService, ConfirmationService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { Transaction, TransactionService } from '../transaction';
import { TransactionType } from '../../../core/models/transaction-type';
import { CategoryForm } from '../../categories/category-form/category-form';
import { findCategoryByText, withPaths } from '../../categories/category';
import { AccountForm } from '../../accounts/account-form/account-form';
import { Account } from '../../accounts/account';
import { toDateOnlyString } from '../../../core/utils/date-utils';
import { Observable, firstValueFrom } from 'rxjs';
import { GenericApi, PaginatedResult } from '../../../core/services/generic-api';
import { UserSettingsService } from '../../../core/services/user-settings.service';
import { CategorySuggestionService } from '../../../core/services/category-suggestion.service';
import { sharedPrimeModules } from '../../../shared/prime-imports';

interface BulkTransactionRow {
    index: number;
    date: Date;
    accountId: any | null;
    transactionCategoryId: any | null;
    destinationAccountId: any | null;
    description: string;
    type: TransactionType;
    amount: number | null;
    status: 'empty' | 'valid' | 'invalid' | 'saving' | 'error';
    errorMessage?: string;
    isDeleted: boolean;
    categoryTouched?: boolean;
    categoryAuto?: boolean;
}

/** A habitual entry (same description, amount, category and account, repeated) offered as a one-tap card. */
interface QuickCard {
    description: string;
    amount: number;
    type: TransactionType;
    transactionCategoryId: number | null;
    accountId: number;
    count: number;
    lastUsed: string;
}
const HIDDEN_CARDS_KEY = 'finplanner_hidden_quick_cards';

@Component({
    selector: 'app-bulk-transaction-add',
    imports: [
        CommonModule,
        FormsModule,
        ...sharedPrimeModules
    ],
    templateUrl: './bulk-transaction-add.html',
      providers: [DialogService]
})
export class BulkTransactionAdd {
    private transactionService = inject(TransactionService);
    private messageService = inject(MessageService);
    private apiService = inject(GenericApi);
    private userSettings = inject(UserSettingsService);
    private dialogService = inject(DialogService);
    private confirmationService = inject(ConfirmationService);
    private router = inject(Router);

    rows = signal<BulkTransactionRow[]>([]);
    viewMode = signal<'grid' | 'card'>('grid');
    
    transactionTypes = [
        { label: 'Expense', value: TransactionType.Expense },
        { label: 'Income', value: TransactionType.Income }
    ];

    accounts = signal<any[]>([]);
    categories = signal<any[]>([]);

    filteredAccounts = signal<any[]>([]);
    filteredCategories = signal<any[]>([]);

    showAccountModal = signal(false);
    activeRowIndex = signal<number | null>(null);

    isSaving = signal(false);

    showImportSummary = signal(false);
    isChecking = signal(false);
    importSummaryData = signal({ total: 0, valid: 0, invalid: 0 });
    saveConfirmOpen = signal(false);
    saveConfirmCount = signal(0);
    saveWarnings = signal<{ rowNum: number; description: string; amount: number; date: string; message: string }[]>([]);

    private categorySuggestion = inject(CategorySuggestionService);

    /** Defaults from Transaction settings (loaded once). */
    private defaults: { accountId?: number | null; categoryId?: number | null } = {};
    batchAccount = signal<any>(null);
    batchCategory = signal<any>(null);

    constructor() {
        this.loadInitialData();
        this.addEmptyRow();
        void this.loadQuickCards();
    }

    // ── Quick Cards: your most repeated entries, one tap to add today's copy ──
    quickCards = signal<QuickCard[]>([]);
    private hiddenCards = signal<string[]>(this.readHidden());
    /** How many times each card was tapped in this session (shown as a ×N badge). */
    cardTaps = signal<Record<string, number>>({});

    visibleQuickCards = computed(() => {
        const hidden = new Set(this.hiddenCards());
        const accs = this.accounts();
        return this.quickCards().filter(c => !hidden.has(this.cardKey(c)) && accs.some(a => a.id === c.accountId));
    });

    cardKey(c: QuickCard): string {
        return [c.description.toLowerCase(), c.amount, c.type, c.transactionCategoryId ?? '', c.accountId].join('|');
    }
    cardCategoryName(c: QuickCard): string {
        return this.categories().find(x => x.id === c.transactionCategoryId)?.path
            ?? this.categories().find(x => x.id === c.transactionCategoryId)?.name ?? '';
    }
    cardAccountName(c: QuickCard): string {
        return this.accounts().find(a => a.id === c.accountId)?.name ?? '';
    }

    private readHidden(): string[] {
        try { return JSON.parse(localStorage.getItem(HIDDEN_CARDS_KEY) || '[]'); } catch { return []; }
    }

    private async loadQuickCards(): Promise<void> {
        try {
            let cfg: any = { quickCardsMax: 12, quickCardsMinUses: 3, quickCardsDays: 120 };
            try { cfg = { ...cfg, ...(await this.userSettings.getTransactions()) }; } catch { /* defaults */ }
            this.defaults = { accountId: cfg.defaultAccountId, categoryId: cfg.defaultCategoryId };
            if (!cfg.quickCardsMax) return;
            const res = await firstValueFrom(this.apiService.get<QuickCard[]>(
                `Transactions/quick-cards?days=${cfg.quickCardsDays}&minCount=${cfg.quickCardsMinUses}&limit=${cfg.quickCardsMax}`));
            if (res.isSuccess) this.quickCards.set(res.value ?? []);
        } catch { /* optional helper */ }
    }

    /** Adds a row with the card's values and today's date; the empty trailing row is reused. */
    addQuickCard(c: QuickCard): void {
        const account = this.accounts().find(a => a.id === c.accountId);
        if (!account) return;
        const category = this.categories().find(x => x.id === c.transactionCategoryId) ?? null;
        this.rows.update(current => {
            // First untouched row (re-validation can flag an empty row as 'invalid', so don't rely on its status).
            const spare = current.find(r => !r.isDeleted && !r.amount && !r.description?.trim() && !r.accountId);
            const row: BulkTransactionRow = spare ?? {
                index: current.length, date: new Date(), accountId: null, transactionCategoryId: null, destinationAccountId: null,
                description: '', type: TransactionType.Expense, amount: null, status: 'empty', isDeleted: false
            };
            row.date = new Date();
            row.accountId = account;
            row.transactionCategoryId = category;
            row.description = c.description;
            row.type = c.type;
            row.amount = c.amount;
            row.status = this.isValid(row) ? 'valid' : 'invalid';
            return spare ? [...current] : [...current, row];
        });
        const taps = { ...this.cardTaps() };
        const k = this.cardKey(c);
        taps[k] = (taps[k] ?? 0) + 1;
        this.cardTaps.set(taps);
        const active = this.activeRows;
        const last = active[active.length - 1];
        if (last && (last.amount !== null || last.description || last.accountId)) this.addEmptyRow();
    }

    hideQuickCard(c: QuickCard, ev: Event): void {
        ev.stopPropagation();
        const next = [...this.hiddenCards(), this.cardKey(c)];
        this.hiddenCards.set(next);
        try { localStorage.setItem(HIDDEN_CARDS_KEY, JSON.stringify(next)); } catch { /* per-device convenience */ }
    }

    loadInitialData() {
        void this.categorySuggestion.ensureLoaded();
        // Load active accounts
        this.apiService.search<any>('Accounts', { pageSize: 100 }).subscribe({
            next: (res) => {
                this.accounts.set(res.value?.data || []);
                this.reEvaluateRows();
            },
            error: () => this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load accounts.' })
        });

        // Load active categories
        this.apiService.search<any>('TransactionCategories', { pageSize: 100 }).subscribe({
            next: (res) => {
                this.categories.set(withPaths(res.value?.data || []));
                this.reEvaluateRows();
            },
            error: () => this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load categories.' })
        });
    }

    reEvaluateRows() {
        if (!this.rows()) return;
        this.rows.update(current => {
            current.forEach(r => {
                const untouched = !r.amount && !r.description?.trim() && !r.accountId && !r.transactionCategoryId;
                if (!r.isDeleted && !untouched) {   // a blank row stays blank: no warning icon on a row nobody typed in
                    this.onRowChange(r); // Re-run validation mapping
                }
            });
            return [...current];
        });
    }

    addEmptyRow() {
        const defaultDate = new Date();
        this.rows.update(current => [
            ...current,
            {
                index: current.length,
                date: defaultDate,
                accountId: null,
                transactionCategoryId: null,
                destinationAccountId: null,
                description: '',
                type: TransactionType.Expense,
                amount: null,
                status: 'empty',
                isDeleted: false
            }
        ]);
    }

    get activeRows() {
        return this.rows().filter(r => !r.isDeleted);
    }

    validRowsCount = computed(() => {
        return this.activeRows.filter(r => this.isValid(r)).length;
    });

    invalidRowsCount = computed(() => {
        return this.activeRows.filter(r => !this.isValid(r) && (r.amount !== null || (r.description && r.description.trim() !== '') || r.accountId !== null)).length;
    });

    totalRowsCount = computed(() => {
        return this.activeRows.length;
    });

    totalIncome = computed(() => {
        return this.activeRows
            .filter(r => r.type === TransactionType.Income)
            .reduce((sum, row) => sum + (row.amount || 0), 0);
    });

    totalExpenses = computed(() => {
        return this.activeRows
            .filter(r => r.type === TransactionType.Expense)
            .reduce((sum, row) => sum + (row.amount || 0), 0);
    });

    netAmount = computed(() => {
        return this.totalIncome() - this.totalExpenses();
    });

    duplicateRow(index: number) {
        this.rows.update(current => {
            const targetIdx = current.findIndex(r => r.index === index);
            if (targetIdx !== -1) {
                const target = current[targetIdx];
                const cloned: BulkTransactionRow = {
                    index: current.length,
                    date: new Date(target.date),
                    accountId: target.accountId,
                    transactionCategoryId: target.transactionCategoryId,
                    destinationAccountId: target.destinationAccountId,
                    description: target.description ? `${target.description} (Copy)` : '',
                    type: target.type,
                    amount: target.amount,
                    status: 'invalid',
                    isDeleted: false
                };
                cloned.status = this.isValid(cloned) ? 'valid' : 'invalid';
                current.splice(targetIdx + 1, 0, cloned);
            }
            return [...current];
        });
        this.messageService.add({ severity: 'info', summary: 'Row Duplicated', detail: 'Created copy of selected transaction row.' });
    }

    addMultipleRows(count: number = 5) {
        for (let i = 0; i < count; i++) {
            this.addEmptyRow();
        }
        this.messageService.add({ severity: 'info', summary: 'Rows Added', detail: `Added ${count} new spreadsheet rows.` });
    }

    clearInvalidRows() {
        this.rows.update(current => {
            current.forEach(r => {
                if (!r.isDeleted && !this.isValid(r)) {
                    r.isDeleted = true;
                }
            });
            return [...current];
        });
        if (this.activeRows.length === 0) {
            this.addEmptyRow();
        }
        this.messageService.add({ severity: 'info', summary: 'Grid Cleaned', detail: 'Removed all incomplete and unpopulated rows.' });
    }

    applyBatchAccount(account: any) {
        if (!account) return;
        this.rows.update(current => {
            current.forEach(r => {
                if (!r.isDeleted && (!r.accountId || typeof r.accountId === 'string')) {
                    r.accountId = account;
                    r.status = this.isValid(r) ? 'valid' : 'invalid';
                }
            });
            return [...current];
        });
        this.messageService.add({ severity: 'info', summary: 'Batch Account Applied', detail: `Assigned ${account.name} to unassigned rows.` });
    }

    applyBatchCategory(category: any) {
        if (!category) return;
        this.rows.update(current => {
            current.forEach(r => {
                if (!r.isDeleted && (!r.transactionCategoryId || typeof r.transactionCategoryId === 'string')) {
                    r.transactionCategoryId = category;
                    r.status = this.isValid(r) ? 'valid' : 'invalid';
                }
            });
            return [...current];
        });
        this.messageService.add({ severity: 'info', summary: 'Batch Category Applied', detail: `Assigned ${category.name} to unassigned rows.` });
    }

    resolveStringsToObject(row: BulkTransactionRow) {
        if (typeof row.accountId === 'string' && row.accountId.trim().length > 0) {
            const query = (row.accountId as string).trim().toLowerCase();
            const match = this.accounts().find(a => a.name.trim().toLowerCase() === query);
            if (match) row.accountId = match;
        }
        if (typeof row.transactionCategoryId === 'string' && row.transactionCategoryId.trim().length > 0) {
            let query = (row.transactionCategoryId as string).trim();
            // Capitalize first letter
            query = query.charAt(0).toUpperCase() + query.slice(1);
            // Accepts a sub-category on its own ("Groceries") or with its parent ("Food › Groceries" / "Food > Groceries").
            const match = findCategoryByText(this.categories(), query);
            if (match) row.transactionCategoryId = match;
            else row.transactionCategoryId = query; // Keep as string for now, will be created on save
        }
        if (typeof row.destinationAccountId === 'string' && row.destinationAccountId.trim().length > 0) {
            const query = (row.destinationAccountId as string).trim().toLowerCase();
            const match = this.accounts().find(a => a.name.trim().toLowerCase() === query);
            if (match) row.destinationAccountId = match;
        }
    }

    /** Fills the default account/category once a row is being typed in and those fields are still empty. */
    private applyDefaults(row: BulkTransactionRow): void {
        if (!row.amount && !row.description?.trim()) return;
        if (!row.accountId && this.defaults.accountId) {
            const a = this.accounts().find(x => x.id === this.defaults.accountId);
            if (a) row.accountId = a;
        }
        if (!row.transactionCategoryId && this.defaults.categoryId && row.type === TransactionType.Expense) {
            const c = this.categories().find(x => x.id === this.defaults.categoryId);
            if (c) row.transactionCategoryId = c;
        }
    }

    onCategoryPicked(row: BulkTransactionRow): void {
        row.categoryTouched = true;
        row.categoryAuto = false;
        this.onRowChange(row);
    }

    onCategoryCleared(row: BulkTransactionRow): void {
        row.categoryTouched = false;
        row.categoryAuto = false;
        this.onRowChange(row);
    }

    onRowChange(row: BulkTransactionRow) {
        this.resolveStringsToObject(row);
        if (!row.categoryTouched && (!row.transactionCategoryId || row.categoryAuto) && row.description?.trim().length >= 2) {
            const sug = this.categorySuggestion.suggest(row.description, row.amount ?? 0, row.type, this.categories());
            if (sug.categoryId) {
                const cat = this.categories().find(c => c.id === sug.categoryId);
                if (cat) {
                    row.transactionCategoryId = cat;
                    row.categoryAuto = true;
                }
            }
        }
        this.applyDefaults(row);

        // Auto-detect type if amount is negative
        if (row.amount !== null && row.amount < 0) {
            row.amount = Math.abs(row.amount);
            // Flip type if it was default
            row.type = row.type === TransactionType.Expense ? TransactionType.Income : TransactionType.Expense;
        }

        // Validation check happens here
        row.status = this.isValid(row) ? 'valid' : 'invalid';

        // Check if the last row is no longer empty, add a new one
        const active = this.activeRows;
        const lastRow = active[active.length - 1];
        if (lastRow && (lastRow.amount !== null || (lastRow.description && lastRow.description.trim()) || lastRow.accountId)) {
            this.addEmptyRow();
        }

        // Force reactivity for totalAmount
        this.rows.update(r => [...r]);
    }

    cancel() {
        this.router.navigate(['/app/dashboard']);
    }

    isMissingItem(val: any): boolean {
        return typeof val === 'string' && val.trim().length > 0;
    }

    isTransferCategory(categoryObj: any): boolean {
        return categoryObj?.isTransferCategory === true;
    }

    isValid(row: BulkTransactionRow): boolean {
        if (row.status === 'empty' && !row.amount && !row.description && !row.accountId) return false;

        const hasValidAccount = !!(row.accountId && typeof row.accountId === 'object' && row.accountId.id);
        const hasValidCategory = !!(row.transactionCategoryId && typeof row.transactionCategoryId === 'object' && row.transactionCategoryId.id);

        const isTransfer = this.isTransferCategory(row.transactionCategoryId);
        const hasValidDest = isTransfer ? !!(row.destinationAccountId && typeof row.destinationAccountId === 'object' && row.destinationAccountId.id) : true;
        const hasValidType = isTransfer ? true : (row.type !== undefined && row.type !== null);

        if (isTransfer && hasValidDest && row.destinationAccountId.id === row.accountId.id) return false;

        const amountValue = row.amount !== null ? Math.abs(row.amount) : 0;
        return !!(row.date && hasValidAccount && hasValidCategory && amountValue > 0 && row.description && hasValidDest && hasValidType);
    }

    filterAccounts(event: any) {
        const query = event.query.toLowerCase();
        this.filteredAccounts.set(this.accounts().filter(a => a.name.toLowerCase().includes(query)));
    }

    filterCategories(event: any) {
        const query = event.query.toLowerCase();
        this.filteredCategories.set(this.categories().filter(c => (c.path ?? c.name).toLowerCase().includes(query)));
    }

    deleteRow(index: number) {
        this.rows.update(current => {
            const idx = current.findIndex(r => r.index === index);
            if (idx !== -1) current[idx].isDeleted = true;
            return [...current];
        });

        // Ensure at least one empty row remains
        if (this.activeRows.length === 0) {
            this.addEmptyRow();
        }
    }

    openAccountModal(rowIndex: number, initialName?: any) {
        this.activeRowIndex.set(rowIndex);
        const nameToInject = typeof initialName === 'string' ? initialName.trim() : '';
        const ref = this.dialogService.open(AccountForm, {
            header: 'Add New Account',
            width: '460px',
            style: { maxWidth: '92vw' },
            data: { endpoint: 'Accounts', itemToEdit: nameToInject ? { name: nameToInject } : undefined }
        });

        if (ref) {
            ref.onClose.subscribe((result: any) => {
                if (result) {
                    // Assume true means it saved, refresh lists
                    this.onAccountCreated(result);
                }
            });
        }
    }

    openCategoryModal(rowIndex: number, initialName?: any) {
        this.activeRowIndex.set(rowIndex);
        const nameToInject = typeof initialName === 'string' ? initialName.trim() : '';
        const ref = this.dialogService.open(CategoryForm, {
            header: 'Add New Category',
            width: '460px',
            style: { maxWidth: '92vw' },
            data: { endpoint: 'TransactionCategories', itemToEdit: nameToInject ? { name: nameToInject } : undefined }
        });

        if (ref) {
            ref.onClose.subscribe((result: any) => {
                if (result) {
                    this.onCategoryCreated(result);
                }
            });
        }
    }

    onAccountCreated(saved: boolean) {
        this.loadInitialData(); // Refresh list to get real ID
        // Note: since we only get boolean `true` back right now per typical prime dialogs without returning the object,
        // auto-selecting the exact new account is tough without the new ID. Let's just refresh.
    }

    onCategoryCreated(result: any) {
        this.loadInitialData();

        // result is the real saved category — auto-select it back into
        // whichever row's "+" button triggered the modal, same as the
        // transaction form now does. Falls back to just refreshing the
        // list if an older dialog version still returns a bare boolean.
        if (result && typeof result === 'object' && result.id) {
            const idx = this.activeRowIndex();
            if (idx !== null && idx !== undefined) {
                const row = this.activeRows[idx];
                if (row) {
                    row.transactionCategoryId = { ...result, path: result.parentCategoryName ? `${result.parentCategoryName} › ${result.name}` : result.name };
                    this.onRowChange(row);
                }
            }
        }
    }

    /** One id per attempt: a double click or retry of the same submit can never save twice. */
    private batchId: string = crypto.randomUUID();

    private buildPayload(rows: BulkTransactionRow[]) {
        return {
            batchId: this.batchId,
            transactions: rows.map(r => {
                const isTransfer = this.isTransferCategory(r.transactionCategoryId);
                return {
                    accountId: r.accountId?.id,
                    destinationAccountId: isTransfer ? r.destinationAccountId?.id : undefined,
                    transaction: {
                        description: r.description,
                        amount: r.amount,
                        date: toDateOnlyString(r.date)!,
                        type: isTransfer ? TransactionType.Expense : r.type,
                        transactionCategoryId: r.transactionCategoryId?.id
                    }
                };
            })
        };
    }

    confirmSave(event: Event) {
        if (this.isSaving() || this.isChecking()) return;
        const rowsToCheck = this.activeRows.filter(r => this.isValid(r));
        if (rowsToCheck.length === 0) {
            this.messageService.add({ severity: 'warn', summary: 'No valid rows', detail: 'Please enter at least one valid transaction.' });
            return;
        }

        // Dry run on the server first: balances replayed in date order, duplicates flagged. Nothing is saved yet.
        this.isChecking.set(true);
        this.transactionService.bulkValidateTransactions(this.buildPayload(rowsToCheck)).subscribe({
            next: (res: any) => {
                this.isChecking.set(false);
                const issues: { index: number; severity: string; message: string }[] = res.issues ?? [];
                const errors = issues.filter(i => i.severity === 'error');
                const warnings = issues.filter(i => i.severity === 'warning');

                rowsToCheck.forEach((r, i) => {
                    const mine = issues.filter(x => x.index === i);
                    r.errorMessage = mine.map(x => x.message).join(' ') || undefined;
                    r.status = mine.some(x => x.severity === 'error') ? 'error' : 'valid';
                });
                this.rows.update(r => [...r]);

                if (errors.length > 0) {
                    this.messageService.add({ severity: 'error', summary: 'Fix before saving', detail: `${errors.length} row(s) would fail. Nothing was saved. Hover the red icon on each row for the reason.`, life: 8000 });
                    return;
                }
                this.saveConfirmCount.set(rowsToCheck.length);
                this.saveWarnings.set(warnings.map(w => {
                    const row = rowsToCheck[w.index];
                    return {
                        rowNum: w.index + 1,
                        description: row?.description || '(No description)',
                        amount: row?.amount ?? 0,
                        date: row?.date ? new Date(row.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '',
                        message: w.message
                    };
                }));
                this.saveConfirmOpen.set(true);
            },
            error: (err: any) => {
                this.isChecking.set(false);
                const detail = err?.error?.description ?? err?.message ?? 'Could not check the rows. Nothing was saved.';
                this.messageService.add({ severity: 'error', summary: 'Check failed', detail });
            }
        });
    }

    saveAll() {
        const validRowsToSave = this.activeRows.filter(r => this.isValid(r));

        if (validRowsToSave.length === 0) {
            this.messageService.add({ severity: 'warn', summary: 'No valid rows', detail: 'Please enter at least one valid transaction.' });
            this.isSaving.set(false);
            return;
        }

        this.isSaving.set(true);
        validRowsToSave.forEach(r => r.status = 'saving');

        const payload = this.buildPayload(validRowsToSave);

        this.transactionService.bulkUpsertTransactions(payload).subscribe({
            next: (res) => {
                this.isSaving.set(false);
                const { successfulCount, failedCount, failedTransactions, rolledBack } = res;

                if (failedCount === 0) {
                    this.categorySuggestion.invalidate();
                    this.messageService.add({ severity: 'success', summary: 'Saved', detail: `Successfully saved ${successfulCount} transactions.` });
                    this.router.navigate(['/app/dashboard']);
                } else {
                    this.messageService.add({ severity: 'warn', summary: 'Partial Success', detail: rolledBack
                        ? `Nothing was saved: ${failedCount} row(s) failed, so the whole batch was cancelled. Fix the highlighted rows and save again.`
                        : `Saved ${successfulCount}, failed ${failedCount}. Please review highlighted rows.` });

                    this.rows.update(current => {
                        // Remove successful rows by marking deleted
                        validRowsToSave.forEach((validRow, validArrayIdx) => {
                            const failedInfo = failedTransactions.find((f: any) => f.index === validArrayIdx);
                            const realRow = current.find(cr => cr.index === validRow.index);

                            if (realRow) {
                                if (failedInfo) {
                                    realRow.status = 'error';
                                    realRow.errorMessage = failedInfo.errors.join(', ');
                                } else if (rolledBack) {
                                    // The server rolls the whole batch back when any row fails: this row was NOT saved.
                                    realRow.status = 'valid';
                                    realRow.errorMessage = undefined;
                                } else {
                                    realRow.isDeleted = true; // Was successful
                                }
                            }
                        });
                        return [...current];
                    });
                }
            },
            error: (err) => {
                this.isSaving.set(false);
                let detail = 'Bulk save failed entirely.';
                // Handle different error shapes (thrown ApiResult or standard HttpErrorResponse)
                if (err?.error?.description) {
                    detail = err.error.description;
                } else if (err?.error?.error?.description) {
                    detail = err.error.error.description;
                } else if (err?.message) {
                    detail = err.message;
                }

                this.messageService.add({ severity: 'error', summary: 'Error', detail });
                validRowsToSave.forEach(r => {
                    r.status = 'error';
                    r.errorMessage = detail;
                });
            }
        });

    }

    // --- Spreadsheet features (Paste, Keyboard Nav) ---

    onPaste(event: ClipboardEvent) {
        const clipboardData = event.clipboardData;
        const pastedText = clipboardData?.getData('text');
        if (!pastedText) return;

        // Optional: Stop default paste if we are taking over
        // event.preventDefault(); 

        // ... Parsing raw text handling can be complex, skipping full implementation for initial scaffolding
        // but the structure exists.
    }

    // --- Excel Template Import / Export ---

    async exportTemplate() {
        const ExcelJS = await import('exceljs');
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Transactions');

        // Add headers
        sheet.columns = [
            { header: 'Date (YYYY-MM-DD)', key: 'date', width: 15 },
            { header: 'Account', key: 'account', width: 25 },
            { header: 'Category', key: 'category', width: 25 },
            { header: 'Description', key: 'description', width: 30 },
            { header: 'Type', key: 'type', width: 15 },
            { header: 'Amount', key: 'amount', width: 15 },
            { header: 'Transfer To Account (Optional)', key: 'transferTo', width: 30 }
        ];

        // Format Date column
        sheet.getColumn('A').numFmt = 'yyyy-mm-dd';
        // Format Amount column
        sheet.getColumn('F').numFmt = '0.00';

        // Get array of names for dropdowns
        const accountNames = this.accounts().map(a => a.name) || ['None Available'];
        const categoryNames = this.categories().map(c => c.name) || ['None Available'];
        const typeNames = ['Expense', 'Income'];

        // Add 50 empty rows with data validations (dropdowns)
        for (let i = 2; i <= 51; i++) {
            // Add an empty row so we can style/validate it
            sheet.addRow({});

            // Account Dropdown (Column B)
            sheet.getCell(`B${i}`).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`"${accountNames.join(',')}"`]
            };

            // Category Dropdown (Column C)
            sheet.getCell(`C${i}`).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`"${categoryNames.join(',')}"`]
            };

            // Type Dropdown (Column E)
            sheet.getCell(`E${i}`).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`"${typeNames.join(',')}"`]
            };

            // Transfer To Account Dropdown (Column G)
            sheet.getCell(`G${i}`).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`"${accountNames.join(',')}"`]
            };
        }

        // Style headers
        sheet.getRow(1).font = { bold: true };

        // Generate and save
        const buffer = await workbook.xlsx.writeBuffer();
        this.saveAsExcelFile(buffer, 'BulkTransactionTemplate');
    }

    private saveAsExcelFile(buffer: any, fileName: string): void {
        const EXCEL_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8';
        const EXCEL_EXTENSION = '.xlsx';
        const data: Blob = new Blob([buffer], { type: EXCEL_TYPE });

        const link = document.createElement('a');
        link.href = window.URL.createObjectURL(data);
        link.download = fileName + '_export_' + new Date().getTime() + EXCEL_EXTENSION;
        link.click();
    }

    triggerFileInput() {
        // Find existing file input and remove it to ensure a fresh change event
        let oldInput = document.getElementById('excel-import-input');
        if (oldInput) {
            oldInput.remove();
        }

        const fileInput = document.createElement('input');
        fileInput.id = 'excel-import-input';
        fileInput.type = 'file';
        fileInput.accept = '.xlsx, .xls';
        fileInput.style.display = 'none';
        fileInput.onchange = (e) => this.importTemplate(e);
        document.body.appendChild(fileInput);

        fileInput.click();
    }

    async importTemplate(event: any) {
        const target: HTMLInputElement = event.target;
        if (!target.files || target.files.length !== 1) {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Cannot use multiple files or no file selected' });
            return;
        }

        const file = target.files[0];
        const ExcelJS = await import('exceljs');
        const workbook = new ExcelJS.Workbook();

        try {
            await workbook.xlsx.load(await file.arrayBuffer());
            const worksheet = workbook.worksheets[0];

            if (!worksheet) {
                this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Excel file is empty' });
                return;
            }

            const data: any[][] = [];
            worksheet.eachRow((row, rowNumber) => {
                // exceljs rows are 1-indexed for values.
                // We want to map standard 1D arrays for parsing consistency
                // Row values array includes empty 0th index, so we slice(1)
                const rowValues = row.values as any[];

                // Map complex cell values (like dates or formulae) to raw primitives if needed
                const cleanRow = rowValues.slice(1).map(cellVal => {
                    if (cellVal && typeof cellVal === 'object' && cellVal.result !== undefined) {
                        return cellVal.result;
                    }
                    if (cellVal && typeof cellVal === 'object' && cellVal.text !== undefined) {
                        return cellVal.text;
                    }
                    return cellVal; // normally primitive like string, number, or Date
                });
                data.push(cleanRow);
            });

            this.parseExcelData(data);
        } catch (e) {
            this.messageService.add({ severity: 'error', summary: 'Parse Error', detail: 'Failed to read the excel file format.' });
        } finally {
            event.target.value = ''; // Reset input
        }
    }

    parseExcelData(data: any[][]) {
        if (data.length <= 1) return; // Empty or just headers

        // Start from index 1 (skipping header row)
        const newRows: BulkTransactionRow[] = [];
        let startIndex = this.rows().length > 0 ? this.rows()[this.rows().length - 1].index + 1 : 0;

        for (let i = 1; i < data.length; i++) {
            const rowData = data[i];

            // Skip rows that are completely empty or have no meaningful data
            if (!rowData || rowData.length === 0 || rowData.every(val => val === null || val === undefined || val === '')) {
                continue;
            }

            // Expected columns:
            // 0: Date, 1: Account, 2: Category, 3: Description, 4: Type, 5: Amount, 6: Transfer To

            const dateVal = rowData[0];
            const accountStr = rowData[1]?.toString().trim();
            const categoryStr = rowData[2]?.toString().trim();
            const descStr = rowData[3]?.toString() || '';
            const typeStr = rowData[4]?.toString().trim().toLowerCase();
            const amountVal = parseFloat(rowData[5]);
            const transferToStr = rowData[6]?.toString().trim();

            let parsedDate = new Date();
            if (dateVal) {
                // xlsx might return excel serial dates or strings depending on format
                if (typeof dateVal === 'number') {
                    // Excel date serial
                    parsedDate = new Date(Math.round((dateVal - 25569) * 86400 * 1000));
                } else {
                    parsedDate = new Date(dateVal);
                }
            }

            // Find matching lookup objects
            const accountObj = accountStr ? this.accounts().find(a => a.name.trim().toLowerCase() === accountStr.toLowerCase()) : null;
            const categoryObj = categoryStr ? this.categories().find(c => c.name.trim().toLowerCase() === categoryStr.toLowerCase()) : null;
            const destAccountObj = transferToStr ? this.accounts().find(a => a.name.trim().toLowerCase() === transferToStr.toLowerCase()) : null;

            let rowType = TransactionType.Expense;
            if (typeStr === 'income') rowType = TransactionType.Income;

            const sug = (!categoryObj && !categoryStr && descStr.length >= 2)
                ? this.categorySuggestion.suggest(descStr, isNaN(amountVal) ? 0 : amountVal, rowType, this.categories())
                : null;
            const autoCat = sug?.categoryId ? this.categories().find(c => c.id === sug.categoryId) : null;

            const newRow: BulkTransactionRow = {
                index: startIndex++,
                date: isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
                accountId: accountObj || accountStr || null,
                transactionCategoryId: categoryObj || categoryStr || autoCat || null,
                destinationAccountId: destAccountObj || transferToStr || null,
                description: descStr,
                type: rowType,
                amount: isNaN(amountVal) ? null : amountVal,
                status: 'invalid', // default, re-evaluate below
                isDeleted: false,
                categoryAuto: !categoryObj && !categoryStr && !!autoCat
            };

            newRow.status = this.isValid(newRow) ? 'valid' : 'invalid';
            newRows.push(newRow);
        }

        // Add to existing rows, retaining empty row at bottom if needed
        this.rows.update(current => {
            const filtered = current.filter(r => r.status !== 'empty' || r.amount !== null || r.description !== '');
            return [...filtered, ...newRows];
        });

        const validCount = newRows.filter(r => r.status === 'valid').length;
        this.importSummaryData.set({
            total: newRows.length,
            valid: validCount,
            invalid: newRows.length - validCount
        });
        this.showImportSummary.set(true);
        this.addEmptyRow();
    }
}
