// Matches Domain.Enums.AccountType / InterestFrequency and the three
// detail DTOs on the backend exactly.

export enum AccountType {
    Bank = 0,
    CreditCard = 1,
    Loan = 2,
    Cash = 3,
    Other = 4,
    Investment = 5
}

export enum InterestFrequency {
    Monthly = 0,
    Quarterly = 1,
    Yearly = 2,
    Daily = 3,
    HalfYearly = 4
}

export enum LoanInterestType {
    ReducingBalance = 0,
    FlatRate = 1
}

export interface CreditCardDetails {
    cardNetwork?: string | null;
    cardTier?: string | null;
    last4?: string | null;
    expiryMonth?: number | null;
    expiryYear?: number | null;
    rewardPointValueRupees?: number;
    creditLimit?: number | null;
    minimumDueAmount?: number | null;
    dueDate?: string | null;
    statementClosingDate?: string | null;
    annualFee?: number | null;
    interestRate?: number | null;
    latestBillAmount?: number | null;
    latestBillIsPaid?: boolean;
    hasOlderUnpaidBills?: boolean;
    remainingBillAmount?: number | null;
    totalPaidForCycle?: number | null;
    isPaid?: boolean;
    lastStatementDate?: string | null;
}

export interface LoanDetails {
    principalAmount?: number | null;
    interestRate?: number | null;
    emiAmount?: number | null;
    tenureMonths?: number | null;
    nextEmiDueDate?: string | null;
    startDate?: string | null;
    designatedPayingAccountId?: number | null;
    autoDeduct?: boolean;
    interestType?: LoanInterestType | null;
    prepaymentChargePercent?: number | null;
    foreclosureChargePercent?: number | null;
    accountNumber?: string | null;
    maskedAccountNumber?: string | null;
    hasAccountNumber?: boolean;
}

export interface InvestmentDetails {
    kind: number;
    symbol?: string | null;
    accountNumber?: string | null;
    maskedAccountNumber?: string | null;
    hasAccountNumber?: boolean;
}

export interface BankAccountDetails {
    interestRate?: number | null;
    interestFrequency?: InterestFrequency | null;
    minimumBalance?: number | null;
    interestCreditDay?: number | null;
    autoPostInterest?: boolean;
}

export interface DebitCard {
    id?: number;
    label?: string | null;
    cardNetwork?: string | null;
    cardTier?: string | null;
    last4?: string | null;
    expiryMonth?: number | null;
    expiryYear?: number | null;
}
