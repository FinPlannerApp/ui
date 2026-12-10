import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject, signal, computed, ViewChild } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { DialogService, DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Select } from 'primeng/select';
import { AccountCategory, Category } from '../../categories/category';
import { firstValueFrom } from 'rxjs';
import { sharedPrimeModules } from '../../../shared/prime-imports';
import { ValidationService } from '../../../core/services/validation.service';
import { GenericApi } from '../../../core/services/generic-api';
import { StepUpService } from '../../../core/services/step-up.service';
import { NotificationService } from '../../../core/services/notification.service';
import { FormField } from '../../../shared/components/form-field/form-field';
import { AccountState } from '../../../core/state/account-state.service';
import { AccountType, InterestFrequency, LoanInterestType } from '../../../core/models/account-type.model';
import { emi, flatRateEmi } from '../../../core/utils/debt-math';
import { CategoryForm } from '../../categories/category-form/category-form';
import { toDateOnlyString, fromDateOnlyString } from '../../../core/utils/date-utils';
import { CARD_VARIANTS } from './card-networks';

@Component({
  selector: 'app-account-form',
  imports: [FormsModule, ReactiveFormsModule, ...sharedPrimeModules, FormField],
  templateUrl: './account-form.html',
  providers: [DialogService],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccountForm {
  readonly cardNetworks = Object.keys(CARD_VARIANTS);
  readonly cardTierSuggestions = signal<string[]>([]);

  searchCardTiers(network: string, query: string): void {
    const term = query.trim().toLowerCase();
    const variants = Object.hasOwn(CARD_VARIANTS, network) ? CARD_VARIANTS[network] : [];
    this.cardTierSuggestions.set(variants.filter(tier => tier.toLowerCase().includes(term)));
  }
  readonly AccountType = AccountType;
  @ViewChild('categorySelect') categorySelect?: Select;

  private fb = inject(FormBuilder);
  // Works both as a dialog (Add account) and embedded in an account's Settings page (edit).
  public ref = inject(DynamicDialogRef, { optional: true });
  public config = inject(DynamicDialogConfig, { optional: true });
  /** Embedded mode: the account being edited on its Settings page. */
  @Input() embeddedAccount?: any;
  @Output() saved = new EventEmitter<void>();
  get embedded(): boolean { return !!this.embeddedAccount; }
  cancel(): void { this.ref?.close(); }
  private categoryService = inject(Category);
  public validationService = inject(ValidationService);
  private accountState = inject(AccountState);
  private api = inject(GenericApi);
  private stepUp = inject(StepUpService);
  private notificationService = inject(NotificationService);
  private dialogService = inject(DialogService);

  accountForm: FormGroup;
  accountCategories = signal<AccountCategory[]>([]);
  currentFilter = signal<string>('');
  isSubmitting = signal<boolean>(false);
  isEditMode = false;
  editingAccountId = signal<number | null>(null);
  existingMaskedNumber = signal<string | null>(null);
  editingAccountNumber = signal<boolean>(true);
  revealingNumber = signal<boolean>(false);

  readonly investmentKindOptions = [
    { label: 'Mutual fund', value: 0 },
    { label: 'Stock', value: 1 },
    { label: 'Fixed deposit', value: 2 },
    { label: 'Recurring deposit', value: 3 },
    { label: 'PPF', value: 4 },
    { label: 'EPF', value: 5 },
    { label: 'Gold', value: 6 },
    { label: 'Other', value: 7 },
    { label: 'NPS', value: 8 },
    { label: 'Bond / SGB', value: 9 },
    { label: 'ETF', value: 10 },
    { label: 'Real estate', value: 11 },
    { label: 'Crypto', value: 12 },
    { label: 'Post office scheme', value: 13 },
    { label: 'APY (Atal Pension Yojana)', value: 14 }
  ];

  // THE ACTUAL FIX: a real signal, updated explicitly whenever the
  // category selection changes (see the valueChanges subscription in the
  // constructor, and the explicit .set() in ngOnInit's edit-mode branch).
  // The previous version had `selectedAccountType` read
  // `accountForm.get('accountCategoryId')?.value` directly inside a
  // computed() — but a Reactive Forms FormControl's .value is a plain
  // property, not a signal, so Angular had nothing to track there. The
  // computed only ever evaluated once, with whatever value happened to
  // exist at that first read (almost always null, before any category
  // was picked), and then never recalculated again no matter what the
  // user actually selected afterward. This is why the "no type set"
  // message kept showing regardless of which category was chosen.
  selectedCategoryId = signal<number | null>(null);

  interestFrequencyOptions = [
    { label: 'Daily', value: InterestFrequency.Daily },
    { label: 'Monthly', value: InterestFrequency.Monthly },
    { label: 'Quarterly', value: InterestFrequency.Quarterly },
    { label: 'Half-yearly', value: InterestFrequency.HalfYearly },
    { label: 'Yearly', value: InterestFrequency.Yearly }
  ];

  selectedAccountType = computed(() => {
    const categoryId = this.selectedCategoryId();
    if (!categoryId) return null;
    const category = this.accountCategories().find(c => c.id === categoryId);
    return category?.accountType ?? null;
  });

  payingAccountOptions = computed(() =>
    this.accountState.accounts()
      .filter(a => a.id !== this.accountForm.get('id')?.value)
      .map(a => ({ label: a.name, value: a.id }))
  );

  constructor() {
    this.accountForm = this.fb.group({
      id: [null],
      name: ['', Validators.required],
      balance: [0, [Validators.required, Validators.min(0)]],
      accountCategoryId: [null, Validators.required],
      purpose: [null],
      cashRole: [0],

      // Credit Card fields
      creditLimit: [null],
      cardNetwork: [null],
      cardTier: [null, Validators.maxLength(64)],
      cardLast4: [null, [Validators.maxLength(4), Validators.pattern(/^\d{0,4}$/)]],
      cardExpiryMonth: [null, [Validators.min(1), Validators.max(12)]],
      cardExpiryYear: [null, [Validators.min(2000), Validators.max(2100)]],
      minimumDueAmount: [null],
      dueDate: [null],
      statementClosingDate: [null],
      annualFee: [null],
      cardInterestRate: [null],

      // Loan fields
      principalAmount: [null],
      loanInterestRate: [null],
      emiAmount: [null],
      tenureMonths: [null],
      nextEmiDueDate: [null],
      loanStartDate: [null],
      designatedPayingAccountId: [null],
      autoDeduct: [true],
      loanInterestType: [LoanInterestType.ReducingBalance],
      prepaymentChargePercent: [null],
      foreclosureChargePercent: [null],
      loanAccountNumber: [null, Validators.maxLength(80)],

      // Investment fields
      investmentKind: [0],
      investmentSymbol: [null, Validators.maxLength(64)],
      investmentAccountNumber: [null, Validators.maxLength(80)],

      // Bank fields
      bankInterestRate: [null],
      interestFrequency: [null],
      minimumBalance: [null],
      interestCreditDay: [null],
      autoPostInterest: [false],
      debitCards: this.fb.array([])
    });

    this.accountForm.get('accountCategoryId')?.valueChanges.subscribe((value) => {
      this.selectedCategoryId.set(value);
      this.updateBalanceValidator();
      this.accountForm.updateValueAndValidity();
    });
  }

  readonly loanInterestTypeOptions = [
    { label: 'Reducing Balance (Standard)', value: LoanInterestType.ReducingBalance },
    { label: 'Flat Rate', value: LoanInterestType.FlatRate }
  ];

  readonly expiryMonthOptions = [
    { label: '01 - Jan', value: 1 }, { label: '02 - Feb', value: 2 }, { label: '03 - Mar', value: 3 },
    { label: '04 - Apr', value: 4 }, { label: '05 - May', value: 5 }, { label: '06 - Jun', value: 6 },
    { label: '07 - Jul', value: 7 }, { label: '08 - Aug', value: 8 }, { label: '09 - Sep', value: 9 },
    { label: '10 - Oct', value: 10 }, { label: '11 - Nov', value: 11 }, { label: '12 - Dec', value: 12 }
  ];

  calculateLoanEmi(): void {
    const raw = this.accountForm.getRawValue();
    const p = Number(raw.principalAmount ?? 0);
    const r = Number(raw.loanInterestRate ?? 0);
    const m = Number(raw.tenureMonths ?? 0);
    if (p <= 0 || m <= 0) return;
    const calculated = raw.loanInterestType === LoanInterestType.FlatRate
      ? flatRateEmi(p, r, m)
      : emi(p, r, m);
    this.accountForm.get('emiAmount')?.setValue(calculated);
  }

  get debitCardsArray(): FormArray {
    return this.accountForm.get('debitCards') as FormArray;
  }

  private createDebitCardGroup(card?: { id?: number; label?: string | null; cardNetwork?: string | null; cardTier?: string | null; last4?: string | null; expiryMonth?: number | null; expiryYear?: number | null }): FormGroup {
    return this.fb.group({
      id: [card?.id ?? null],
      label: [card?.label ?? null, Validators.maxLength(64)],
      cardNetwork: [card?.cardNetwork ?? null],
      cardTier: [card?.cardTier ?? null, Validators.maxLength(64)],
      last4: [card?.last4 ?? null, [Validators.maxLength(4), Validators.pattern(/^\d{0,4}$/)]],
      expiryMonth: [card?.expiryMonth ?? null, [Validators.min(1), Validators.max(12)]],
      expiryYear: [card?.expiryYear ?? null, [Validators.min(2000), Validators.max(2100)]]
    });
  }

  addDebitCard(card?: any): void {
    this.debitCardsArray.push(this.createDebitCardGroup(card));
  }

  removeDebitCard(index: number): void {
    this.debitCardsArray.removeAt(index);
  }

  readonly cashRoleOptions = [
    { value: 0, label: 'Automatic (bank & cash accounts are spendable)' },
    { value: 1, label: 'Spendable cash (e.g. cash wallet, UPI wallet)' },
    { value: 2, label: 'Emergency fund (not counted as spendable)' },
    { value: 3, label: 'Held for someone else (not mine, excluded from net worth)' }
  ];

  async ngOnInit(): Promise<void> {
    await this.loadCategories(true);

    const data = this.config?.data ?? (this.embeddedAccount ? { itemToEdit: this.embeddedAccount } : null);
    if (data && data.itemToEdit) {
      this.isEditMode = true;
      const item = data.itemToEdit;
      this.editingAccountId.set(item.id ?? null);
      const category = this.accountCategories().find(c => c.name === item.accountCategoryName);
      this.accountForm.patchValue({
        ...item,
        accountCategoryId: category ? category.id : null
      });
      if (category) {
        this.selectedCategoryId.set(category.id);
      }

      // Balance is only meant to be set once, at creation — any correction
      // after that should go through Adjust Balance instead, which creates
      // a visible transaction rather than a silent overwrite.
      this.accountForm.get('balance')?.disable();

      if (item.creditCardDetails) {
        this.accountForm.patchValue({
          creditLimit: item.creditCardDetails.creditLimit,
          cardNetwork: item.creditCardDetails.cardNetwork,
          cardTier: item.creditCardDetails.cardTier,
          cardLast4: item.creditCardDetails.last4 ?? null,
          cardExpiryMonth: item.creditCardDetails.expiryMonth ?? null,
          cardExpiryYear: item.creditCardDetails.expiryYear ?? null,
          minimumDueAmount: item.creditCardDetails.minimumDueAmount,
          dueDate: fromDateOnlyString(item.creditCardDetails.dueDate),
          statementClosingDate: fromDateOnlyString(item.creditCardDetails.statementClosingDate),
          annualFee: item.creditCardDetails.annualFee,
          cardInterestRate: item.creditCardDetails.interestRate
        });
      }
      if (item.loanDetails) {
        this.accountForm.patchValue({
          principalAmount: item.loanDetails.principalAmount,
          loanInterestRate: item.loanDetails.interestRate,
          emiAmount: item.loanDetails.emiAmount,
          tenureMonths: item.loanDetails.tenureMonths,
          nextEmiDueDate: fromDateOnlyString(item.loanDetails.nextEmiDueDate),
          loanStartDate: fromDateOnlyString(item.loanDetails.startDate),
          designatedPayingAccountId: item.loanDetails.designatedPayingAccountId ?? null,
          autoDeduct: item.loanDetails.autoDeduct ?? true,
          loanInterestType: item.loanDetails.interestType ?? LoanInterestType.ReducingBalance,
          prepaymentChargePercent: item.loanDetails.prepaymentChargePercent ?? null,
          foreclosureChargePercent: item.loanDetails.foreclosureChargePercent ?? null,
          loanAccountNumber: null
        });
        this.existingMaskedNumber.set(item.loanDetails.maskedAccountNumber ?? null);
        this.editingAccountNumber.set(!item.loanDetails.hasAccountNumber);
      }
      if (item.investmentDetails) {
        this.accountForm.patchValue({
          investmentKind: item.investmentDetails.kind ?? 0,
          investmentSymbol: item.investmentDetails.symbol ?? null,
          investmentAccountNumber: null
        });
        this.existingMaskedNumber.set(item.investmentDetails.maskedAccountNumber ?? null);
        this.editingAccountNumber.set(!item.investmentDetails.hasAccountNumber);
      }
      if (item.bankAccountDetails) {
        this.accountForm.patchValue({
          bankInterestRate: item.bankAccountDetails.interestRate,
          interestFrequency: item.bankAccountDetails.interestFrequency,
          minimumBalance: item.bankAccountDetails.minimumBalance,
          interestCreditDay: item.bankAccountDetails.interestCreditDay ?? null,
          autoPostInterest: !!item.bankAccountDetails.autoPostInterest
        });
      }
      if (Array.isArray(item.debitCards)) {
        this.debitCardsArray.clear();
        for (const c of item.debitCards) {
          this.addDebitCard(c);
        }
      }
    }

    this.updateBalanceValidator();
  }

  private async loadCategories(force: boolean = false): Promise<void> {
    const categories = await firstValueFrom(this.categoryService.getAccountCategories(force));
    if (categories) {
      this.accountCategories.set(categories);
    }
  }

  filterCategories(event: { filter: string }): void {
    this.currentFilter.set(event.filter);
  }

  private updateBalanceValidator(): void {
    const category = this.accountCategories().find(c => c.id === this.accountForm.get('accountCategoryId')?.value);
    const balanceControl = this.accountForm.get('balance');
    if (!balanceControl) return;

    if (category?.isLiability) {
      balanceControl.setValidators([Validators.required]);
    } else {
      balanceControl.setValidators([Validators.required, Validators.min(0)]);
    }
    balanceControl.updateValueAndValidity();
  }

  isNewCategory(): boolean {
    const filter = this.currentFilter().trim().toLowerCase();
    if (!filter) {
      return false;
    }
    return !this.accountCategories().some(c => c.name.toLowerCase() === filter);
  }

  openCategoryModal(): void {
    if (this.categorySelect) {
      try {
        (this.categorySelect as any).hide?.();
      } catch (e) { }
    }

    const nameToInject = this.currentFilter().trim();
    const ref = this.dialogService.open(CategoryForm, {
      header: 'Add New Account Category',
      width: '30rem',
      data: {
        endpoint: 'AccountCategories',
        itemToEdit: nameToInject ? { name: nameToInject } : undefined
      }
    });

    ref?.onClose.subscribe(async (result: any) => {
      if (result) {
        await this.loadCategories(true);
        const created = typeof result === 'object' && result?.id
          ? this.accountCategories().find(c => c.id === result.id) || result
          : this.accountCategories().find(c => c.name.toLowerCase() === nameToInject.toLowerCase());

        if (created) {
          this.accountForm.get('accountCategoryId')?.setValue(created.id);
          this.selectedCategoryId.set(created.id);
        }
        this.currentFilter.set('');
        if (this.categorySelect) {
          try {
            if (typeof (this.categorySelect as any).resetFilter === 'function') {
              (this.categorySelect as any).resetFilter();
            } else {
              (this.categorySelect as any).filterValue = '';
            }
          } catch (e) { }
        }
      }
    });
  }

  async revealAndEditAccountNumber(): Promise<void> {
    const id = this.editingAccountId();
    if (!id) {
      this.editingAccountNumber.set(true);
      return;
    }
    this.revealingNumber.set(true);
    try {
      const res = await this.stepUp.getSensitive(`Accounts/${id}/account-number`);
      if (!res) return; // cancelled
      if (res.isSuccess) {
        const type = this.selectedAccountType();
        if (type === AccountType.Loan) {
          this.accountForm.patchValue({ loanAccountNumber: res.value ?? '' });
        } else if (type === AccountType.Investment) {
          this.accountForm.patchValue({ investmentAccountNumber: res.value ?? '' });
        }
        this.editingAccountNumber.set(true);
      } else {
        this.notificationService.showError(res.error?.description || 'Could not retrieve account number.');
      }
    } finally {
      this.revealingNumber.set(false);
    }
  }

  private buildDetailsPayload(): any {
    const type = this.selectedAccountType();
    const raw = this.accountForm.getRawValue();

    return {
      creditCardDetails: type === AccountType.CreditCard ? {
        creditLimit: raw.creditLimit,
        cardNetwork: raw.cardNetwork?.trim() || null,
        cardTier: raw.cardNetwork?.trim() ? raw.cardTier?.trim() || null : null,
        last4: raw.cardLast4?.trim() || null,
        expiryMonth: raw.cardExpiryMonth ?? null,
        expiryYear: raw.cardExpiryYear ?? null,
        minimumDueAmount: raw.minimumDueAmount,
        dueDate: toDateOnlyString(raw.dueDate),
        statementClosingDate: toDateOnlyString(raw.statementClosingDate),
        annualFee: raw.annualFee,
        interestRate: raw.cardInterestRate
      } : null,
      loanDetails: type === AccountType.Loan ? {
        principalAmount: raw.principalAmount,
        interestRate: raw.loanInterestRate,
        emiAmount: raw.emiAmount,
        tenureMonths: raw.tenureMonths,
        nextEmiDueDate: toDateOnlyString(raw.nextEmiDueDate),
        startDate: toDateOnlyString(raw.loanStartDate),
        designatedPayingAccountId: raw.designatedPayingAccountId,
        autoDeduct: !!raw.autoDeduct,
        interestType: raw.loanInterestType ?? LoanInterestType.ReducingBalance,
        prepaymentChargePercent: raw.prepaymentChargePercent ?? null,
        foreclosureChargePercent: raw.foreclosureChargePercent ?? null,
        accountNumber: this.editingAccountNumber() ? (raw.loanAccountNumber?.trim() ?? '') : null
      } : null,
      investmentDetails: type === AccountType.Investment ? {
        kind: raw.investmentKind ?? 0,
        symbol: raw.investmentSymbol?.trim() || null,
        accountNumber: this.editingAccountNumber() ? (raw.investmentAccountNumber?.trim() ?? '') : null
      } : null,
      bankAccountDetails: type === AccountType.Bank ? {
        interestRate: raw.bankInterestRate,
        interestFrequency: raw.interestFrequency,
        minimumBalance: raw.minimumBalance,
        interestCreditDay: raw.interestCreditDay ?? null,
        autoPostInterest: !!raw.autoPostInterest
      } : null,
      debitCards: type === AccountType.Bank ? (raw.debitCards ?? []).map((c: any) => ({
        id: c.id ?? null,
        label: c.label?.trim() || null,
        cardNetwork: c.cardNetwork?.trim() || null,
        cardTier: c.cardNetwork?.trim() ? c.cardTier?.trim() || null : null,
        last4: c.last4?.trim() || null,
        expiryMonth: c.expiryMonth ?? null,
        expiryYear: c.expiryYear ?? null
      })) : []
    };
  }

  async onSubmit(): Promise<void> {
    if (this.accountForm.valid && !this.isSubmitting()) {
      this.isSubmitting.set(true);
      const rawValue = this.accountForm.getRawValue();
      const payload = {
        id: rawValue.id,
        name: rawValue.name,
        balance: rawValue.balance,
        accountCategoryId: rawValue.accountCategoryId,
        purpose: rawValue.purpose,
        cashRole: rawValue.cashRole ?? 0,
        ...this.buildDetailsPayload()
      };

      try {
        await this.accountState.addAccount(payload);
        this.notificationService.showSuccess('Account saved');
        this.ref?.close(true);
        this.saved.emit();
        this.isSubmitting.set(false);
      } catch (err: any) {
        this.notificationService.showError(err.message || 'Failed to save account');
        this.isSubmitting.set(false);
      }
    } else {
      this.accountForm.markAllAsTouched();
    }
  }
}
