import { ModuleTab } from '../../shared/components/module-tabs/module-tabs';

export type AccountScope = 'all' | 'bank' | 'card' | 'loan' | 'wallet' | 'investment';

export const ACCOUNTS_TABS: ModuleTab[] = [
  { path: '/app/accounts', label: 'Accounts', icon: 'pi pi-wallet' },
  { path: '/app/accounts/overview', label: 'Overview', icon: 'pi pi-chart-pie' },
  { path: '/app/account-categories', label: 'Categories', icon: 'pi pi-tags' },
  { path: '/app/accounts/insights', label: 'Insights', icon: 'pi pi-chart-line' },
  { path: '/app/accounts/interest', label: 'Interest', icon: 'pi pi-percentage' },
  { path: '/app/accounts/what-if', label: 'What-ifs', icon: 'pi pi-calculator' },
  { path: '/app/accounts/settings', label: 'Settings', icon: 'pi pi-sliders-h' }
];

export const BANK_TABS: ModuleTab[] = [
  { path: '/app/accounts/bank', label: 'Bank Accounts', icon: 'pi pi-building-columns' },
  { path: '/app/accounts/bank/overview', label: 'Overview', icon: 'pi pi-chart-pie' },
  { path: '/app/accounts/bank/insights', label: 'Bank Insights', icon: 'pi pi-chart-line' },
  { path: '/app/accounts/bank/interest', label: 'Interest', icon: 'pi pi-percentage' },
  { path: '/app/accounts/bank/settings', label: 'Settings', icon: 'pi pi-sliders-h' }
];

export const CARD_TABS: ModuleTab[] = [
  { path: '/app/accounts/cards', label: 'Credit Cards', icon: 'pi pi-credit-card' },
  { path: '/app/accounts/cards/overview', label: 'Limits & Bills', icon: 'pi pi-chart-bar' },
  { path: '/app/accounts/cards/debit', label: 'Debit Cards', icon: 'pi pi-credit-card' },
  { path: '/app/accounts/cards/what-if', label: 'Card What-ifs', icon: 'pi pi-calculator' }
];

export const LOAN_TABS: ModuleTab[] = [
  { path: '/app/accounts/loans', label: 'Loans', icon: 'pi pi-percentage' },
  { path: '/app/accounts/loans/what-if', label: 'Loan What-ifs', icon: 'pi pi-calculator' }
];

export const WALLET_TABS: ModuleTab[] = [
  { path: '/app/accounts/wallets', label: 'Wallets & Cash', icon: 'pi pi-money-bill' },
  { path: '/app/cashback-wallets', label: 'Cashback Wallets', icon: 'pi pi-gift' },
  { path: '/app/cashback-wallets/what-if', label: 'What-ifs', icon: 'pi pi-calculator' }
];

export const INVESTMENT_TABS: ModuleTab[] = [
  { path: '/app/accounts/investments', label: 'Investment Accounts', icon: 'pi pi-chart-line' },
  { path: '/app/investments', label: 'Portfolio & SIPs', icon: 'pi pi-chart-bar' },
  { path: '/app/investments/what-if', label: 'What-ifs', icon: 'pi pi-calculator' }
];

export function tabsForScope(scope: AccountScope | undefined | null): ModuleTab[] {
  switch (scope) {
    case 'bank': return BANK_TABS;
    case 'card': return CARD_TABS;
    case 'loan': return LOAN_TABS;
    case 'wallet': return WALLET_TABS;
    case 'investment': return INVESTMENT_TABS;
    default: return ACCOUNTS_TABS;
  }
}

export function routeForScope(scope: AccountScope | undefined | null): string {
  switch (scope) {
    case 'bank': return '/app/accounts/bank';
    case 'card': return '/app/accounts/cards';
    case 'loan': return '/app/accounts/loans';
    case 'wallet': return '/app/accounts/wallets';
    case 'investment': return '/app/accounts/investments';
    default: return '/app/accounts';
  }
}
