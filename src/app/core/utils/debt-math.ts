/** Pure maths for the loan and card what-ifs. Amounts in rupees, rates as yearly percent. */

export interface PayoffResult {
  /** Months until the balance is cleared, or null when the payment never covers the interest. */
  months: number | null;
  totalInterest: number;
  totalPaid: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Standard EMI for a principal, yearly rate and number of months (reducing balance). */
export function emi(principal: number, annualRate: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualRate / 1200;
  if (r === 0) return round2(principal / months);
  const f = Math.pow(1 + r, months);
  return round2(principal * r * f / (f - 1));
}

/** Flat-rate EMI where interest is charged on the original principal for the full tenure. */
export function flatRateEmi(principal: number, annualRate: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const totalInterest = principal * (annualRate / 100) * (months / 12);
  return round2((principal + totalInterest) / months);
}

export interface LoanProgressSummary {
  outstandingPrincipal: number;
  originalPrincipal: number;
  remainingInterest: number;
  monthsLeft: number | null;
  percentPaidOff: number;
  monthlyEmi: number;
  elapsedMonths: number;
  isFlatRate: boolean;
}

/**
 * Computes current outstanding principal, remaining interest, and EMIs left from LoanDetails
 * (using reducing-balance or flat-rate amortization since startDate, or recordedBalance fallback).
 */
export function loanProgress(opts: {
  principal?: number | null;
  annualRate?: number | null;
  emiAmount?: number | null;
  tenureMonths?: number | null;
  startDate?: string | null;
  interestType?: number | null;
  recordedBalance?: number | null;
}): LoanProgressSummary | null {
  const recorded = Math.abs(opts.recordedBalance ?? 0);
  const orig = opts.principal && opts.principal > 0 ? opts.principal : recorded;
  if (orig <= 0) return null;

  const rate = opts.annualRate ?? 0;
  const tenure = opts.tenureMonths ?? 0;
  const isFlat = opts.interestType === 1;
  const monthlyEmi = opts.emiAmount && opts.emiAmount > 0
    ? opts.emiAmount
    : (tenure > 0 ? (isFlat ? flatRateEmi(orig, rate, tenure) : emi(orig, rate, tenure)) : 0);

  let elapsed = 0;
  let hasStart = false;
  if (opts.startDate) {
    const start = new Date(opts.startDate);
    if (!isNaN(start.getTime())) {
      hasStart = true;
      const now = new Date();
      elapsed = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
      if (now.getDate() < start.getDate()) elapsed--;
      elapsed = Math.max(0, tenure > 0 ? Math.min(elapsed, tenure) : elapsed);
    }
  }

  let outstandingPrincipal = orig;
  let remainingInterest = 0;
  let monthsLeft: number | null = tenure > 0 ? tenure : null;

  if (hasStart) {
    if (isFlat) {
      const totalInterest = tenure > 0 ? orig * (rate / 100) * (tenure / 12) : 0;
      const principalPerMonth = tenure > 0 ? orig / tenure : 0;
      outstandingPrincipal = round2(Math.max(0, orig - principalPerMonth * elapsed));
      monthsLeft = tenure > 0 ? Math.max(0, tenure - elapsed) : null;
      remainingInterest = tenure > 0 && monthsLeft !== null ? round2(Math.max(0, totalInterest * (monthsLeft / tenure))) : 0;
    } else {
      let b = orig;
      const r = rate / 1200;
      for (let m = 0; m < elapsed && b > 0; m++) {
        const i = b * r;
        const pPaid = Math.min(b, Math.max(0, monthlyEmi - i));
        b = Math.max(0, b - pPaid);
      }
      outstandingPrincipal = round2(b);
      if (monthlyEmi > 0) {
        const res = payoff(outstandingPrincipal, rate, monthlyEmi);
        monthsLeft = res.months;
        remainingInterest = res.totalInterest;
      }
    }
  } else {
    outstandingPrincipal = round2(recorded > 0 ? recorded : orig);
    if (isFlat && tenure > 0) {
      const ratio = orig > 0 ? outstandingPrincipal / orig : 0;
      monthsLeft = Math.max(0, Math.round(tenure * ratio));
      remainingInterest = round2(orig * (rate / 100) * (tenure / 12) * ratio);
    } else if (monthlyEmi > 0) {
      const res = payoff(outstandingPrincipal, rate, monthlyEmi);
      monthsLeft = res.months;
      remainingInterest = res.totalInterest;
    }
  }

  const percentPaidOff = orig > 0
    ? Math.min(100, Math.max(0, Math.round(((orig - outstandingPrincipal) / orig) * 100)))
    : 0;

  return {
    outstandingPrincipal,
    originalPrincipal: round2(orig),
    remainingInterest,
    monthsLeft,
    percentPaidOff,
    monthlyEmi: round2(monthlyEmi),
    elapsedMonths: elapsed,
    isFlatRate: isFlat
  };
}

/** Month-by-month payoff with a fixed monthly payment (interest charged on the opening balance each month). */
export function payoff(balance: number, annualRate: number, payment: number, oneTime = 0, maxMonths = 1200): PayoffResult {
  let b = Math.max(0, balance - Math.max(0, oneTime));
  const r = annualRate / 1200;
  let interest = 0, paid = Math.max(0, oneTime), m = 0;
  if (b === 0) return { months: 0, totalInterest: 0, totalPaid: round2(paid) };
  if (payment <= b * r + 1e-9 && r > 0) return { months: null, totalInterest: 0, totalPaid: 0 };   // never clears
  while (b > 1 && m < maxMonths) {
    const i = b * r;
    interest += i;
    const pay = Math.min(payment, b + i);
    b = b + i - pay;
    paid += pay;
    m++;
  }
  if (b > 1) return { months: null, totalInterest: 0, totalPaid: 0 };
  return { months: m, totalInterest: round2(interest), totalPaid: round2(paid) };
}

/** Minimum due on a card: a percentage of the balance, never below a floor, never above the balance. */
export function cardMinimum(balance: number, percent: number, floor: number): number {
  return round2(Math.min(balance, Math.max(balance * percent / 100, floor)));
}

/** Pays only the minimum every month (the minimum shrinks with the balance) until the card is cleared. */
export function minimumOnlyPayoff(balance: number, annualRate: number, percent: number, floor: number, maxMonths = 1200): PayoffResult {
  let b = balance, interest = 0, paid = 0, m = 0;
  const r = annualRate / 1200;
  while (b > 1 && m < maxMonths) {
    const i = b * r;
    b += i; interest += i;
    const pay = cardMinimum(b, percent, floor);
    if (pay <= i && r > 0 && b > 1 && pay < b) return { months: null, totalInterest: 0, totalPaid: 0 };
    b -= pay; paid += pay; m++;
  }
  if (b > 1) return { months: null, totalInterest: 0, totalPaid: 0 };
  return { months: m, totalInterest: round2(interest), totalPaid: round2(paid) };
}

export function yearsMonths(months: number | null): string {
  if (months === null) return 'never';
  const y = Math.floor(months / 12), m = months % 12;
  return [y ? `${y} yr` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ') || '0 mo';
}
