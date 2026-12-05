import type { ModuleTab } from '../../shared/components/module-tabs/module-tabs';

export const INSURANCE_TABS: ModuleTab[] = [
  { path: '/app/insurance', label: 'Policies', icon: 'pi pi-shield' },
  { path: '/app/insurance/term-calculator', label: 'Term calculator', icon: 'pi pi-calculator' },
  { path: '/app/insurance/health-calculator', label: 'Health calculator', icon: 'pi pi-heart' }
];
