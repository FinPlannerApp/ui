import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { GenericApi } from './generic-api';
import { TransactionType } from '../models/transaction-type';

export interface DescriptionCategoryHint {
  description: string;
  type: TransactionType;
  transactionCategoryId?: number | null;
  merchantId?: number | null;
  count: number;
}

export interface TransactionRuleHint {
  id: number;
  name: string;
  matchText: string;
  matchMode: number; // 0=Contains, 1=StartsWith, 2=Exact
  typeFilter?: TransactionType | null;
  minAmount?: number | null;
  maxAmount?: number | null;
  transactionCategoryId?: number | null;
  merchantId?: number | null;
  tags: string[];
  priority: number;
  isActive: boolean;
}

export interface MerchantHint {
  id: number;
  name: string;
  aliases: string[];
}

export interface AutoCategorizeHints {
  history: DescriptionCategoryHint[];
  rules: TransactionRuleHint[];
  merchants: MerchantHint[];
}

export interface CategorySuggestion {
  categoryId: number | null;
  merchantId: number | null;
  tags: string[];
  source: 'rule' | 'history' | 'keyword' | null;
}

const KEYWORD_GROUPS: { keywords: string[]; categoryNames: string[]; type?: TransactionType }[] = [
  { keywords: ['swiggy', 'zomato', 'blinkit', 'zepto', 'instamart', 'ubereats', 'restaurant', 'cafe', 'coffee', 'tea', 'chai', 'lunch', 'dinner', 'breakfast', 'bakery', 'pizza', 'burger', 'biryani', 'grocery', 'groceries', 'dmart', 'bigbasket', 'supermarket'], categoryNames: ['food', 'dining', 'grocer', 'eat'], type: TransactionType.Expense },
  { keywords: ['uber', 'ola', 'rapido', 'metro', 'bus', 'auto', 'rickshaw', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'fastag', 'irctc', 'train', 'flight', 'indigo', 'airindia', 'cab', 'taxi'], categoryNames: ['transport', 'travel', 'commute', 'fuel'], type: TransactionType.Expense },
  { keywords: ['amazon', 'flipkart', 'myntra', 'ajio', 'nykaa', 'meesho', 'croma', 'ikea', 'mall', 'shopping'], categoryNames: ['shopping', 'personal', 'clothes'], type: TransactionType.Expense },
  { keywords: ['jio', 'airtel', 'vi ', 'vodafone', 'bsnl', 'bescom', 'electricity', 'power', 'water', 'gas', 'broadband', 'wifi', 'fiber', 'recharge', 'bill', 'rent', 'maintenance', 'society'], categoryNames: ['bill', 'utilit', 'rent', 'housing', 'telecom'], type: TransactionType.Expense },
  { keywords: ['netflix', 'spotify', 'prime', 'hotstar', 'youtube', 'chatgpt', 'openai', 'icloud', 'google one', 'subscription', 'membership'], categoryNames: ['subscription', 'entertainment', 'media'], type: TransactionType.Expense },
  { keywords: ['apollo', 'pharmacy', 'pharmeasy', '1mg', 'medplus', 'hospital', 'clinic', 'doctor', 'dental', 'lab', 'medicine', 'health'], categoryNames: ['health', 'medical', 'pharmacy'], type: TransactionType.Expense },
  { keywords: ['salary', 'payroll', 'stipend', 'bonus', 'freelance', 'consulting'], categoryNames: ['salary', 'income', 'wages'], type: TransactionType.Income },
  { keywords: ['dividend', 'interest', 'cashback', 'refund', 'reward'], categoryNames: ['interest', 'dividend', 'cashback', 'other income', 'income'], type: TransactionType.Income }
];

const normalizeAlnum = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

@Injectable({ providedIn: 'root' })
export class CategorySuggestionService {
  private api = inject(GenericApi);

  private hints = signal<AutoCategorizeHints | null>(null);
  private loadPromise: Promise<AutoCategorizeHints | null> | null = null;

  async ensureLoaded(force = false): Promise<AutoCategorizeHints | null> {
    if (!force && this.hints()) return this.hints();
    if (!force && this.loadPromise) return this.loadPromise;

    this.loadPromise = (async () => {
      try {
        const res = await firstValueFrom(this.api.get<AutoCategorizeHints>('Transactions/category-hints'));
        if (res.isSuccess && res.value) {
          this.hints.set(res.value);
          return res.value;
        }
      } catch { /* non-critical */ }
      return this.hints();
    })();

    const result = await this.loadPromise;
    this.loadPromise = null;
    return result;
  }

  invalidate(): void {
    this.hints.set(null);
  }

  suggestMerchant(description: string): number | null {
    const data = this.hints();
    const normDesc = normalizeAlnum(description || '');
    if (!data || normDesc.length < 2) return null;

    let bestId: number | null = null;
    let bestScore = 0;

    for (const m of data.merchants) {
      for (const candidate of [m.name, ...(m.aliases ?? [])]) {
        const norm = normalizeAlnum(candidate);
        if (norm.length < 2) continue;
        let score = 0;
        if (normDesc === norm) score = 1000 + norm.length;
        else if (normDesc.startsWith(norm)) score = 500 + norm.length;
        else if (normDesc.includes(norm)) score = norm.length;
        if (score > bestScore) {
          bestScore = score;
          bestId = m.id;
        }
      }
    }
    return bestId;
  }

  private refineToChildIfApplicable(
    catId: number,
    descLower: string,
    categories: { id: number; name: string; isTransferCategory?: boolean; parentCategoryId?: number | null; hasChildren?: boolean }[]
  ): number {
    const parent = categories.find(c => c.id === catId);
    if (!parent?.hasChildren) return catId;

    const words = new Set(descLower.split(/[^a-z0-9]+/).filter(w => w.length >= 2));
    let bestChildId: number | null = null;
    let bestScore = 0;

    for (const c of categories) {
      if (c.isTransferCategory || c.parentCategoryId !== catId) continue;
      const childLower = c.name.trim().toLowerCase();
      if (childLower.length < 2) continue;

      let score = 0;
      if (descLower === childLower) score = 1000 + childLower.length;
      else if (words.has(childLower)) score = 600 + childLower.length;
      else if (childLower.length >= 3 && descLower.includes(childLower)) score = 300 + childLower.length;

      if (score > bestScore) {
        bestScore = score;
        bestChildId = c.id;
      }
    }

    return bestChildId ?? catId;
  }

  suggest(
    description: string,
    amount: number,
    type: TransactionType,
    categories: { id: number; name: string; isTransferCategory?: boolean; parentCategoryId?: number | null; hasChildren?: boolean }[]
  ): CategorySuggestion {
    const desc = (description ?? '').trim();
    if (desc.length < 2) {
      return { categoryId: null, merchantId: null, tags: [], source: null };
    }

    const data = this.hints();
    const descLower = desc.toLowerCase();
    const validCatIds = new Set(categories.filter(c => !c.isTransferCategory).map(c => c.id));

    let categoryId: number | null = null;
    let merchantId: number | null = this.suggestMerchant(desc);
    let tags: string[] = [];
    let source: 'rule' | 'history' | 'keyword' | null = null;

    // 1. User TransactionRules (highest priority)
    if (data?.rules?.length) {
      for (const r of data.rules) {
        if (!r.isActive || !r.matchText?.trim()) continue;
        const needle = r.matchText.trim().toLowerCase();
        const textOk = r.matchMode === 1
          ? descLower.startsWith(needle)
          : r.matchMode === 2
            ? descLower === needle
            : descLower.includes(needle);
        if (!textOk) continue;
        if (r.typeFilter !== null && r.typeFilter !== undefined && r.typeFilter !== type) continue;
        if (r.minAmount !== null && r.minAmount !== undefined && amount < r.minAmount) continue;
        if (r.maxAmount !== null && r.maxAmount !== undefined && amount > r.maxAmount) continue;

        if (r.transactionCategoryId && validCatIds.has(r.transactionCategoryId)) {
          categoryId = r.transactionCategoryId;
          source = 'rule';
        }
        if (!merchantId && r.merchantId) merchantId = r.merchantId;
        if (r.tags?.length) tags = [...r.tags];
        if (categoryId) break;
      }
    }

    // 2. Learned exact history from user's past transactions
    if (!categoryId && data?.history?.length) {
      const exact = data.history.find(h => h.type === type && h.description === descLower && h.transactionCategoryId && validCatIds.has(h.transactionCategoryId));
      if (exact) {
        categoryId = this.refineToChildIfApplicable(exact.transactionCategoryId!, descLower, categories);
        if (!merchantId && exact.merchantId) merchantId = exact.merchantId;
        source = 'history';
      }
    }

    // 3. Direct category name match (strongly prefer child/leaf categories like "Transportation › Auto" over parent "Transportation")
    if (!categoryId && categories.length > 0) {
      const nonTransfer = categories.filter(c => !c.isTransferCategory);
      const words = new Set(descLower.split(/[^a-z0-9]+/).filter(w => w.length >= 2));
      let bestCatId: number | null = null;
      let bestScore = 0;

      for (const c of nonTransfer) {
        const catLower = c.name.trim().toLowerCase();
        if (catLower.length < 2) continue;

        let matchScore = 0;
        if (descLower === catLower) matchScore = 1000 + catLower.length;
        else if (words.has(catLower)) matchScore = 600 + catLower.length;
        else if (catLower.length >= 3 && descLower.includes(catLower)) matchScore = 300 + catLower.length;

        if (matchScore === 0) continue;

        // Prefer child/leaf categories over parent categories that have children
        if (c.parentCategoryId) matchScore += 200;
        else if (!c.hasChildren) matchScore += 100;

        if (matchScore > bestScore) {
          bestScore = matchScore;
          bestCatId = c.id;
        }
      }

      if (bestCatId !== null) {
        categoryId = bestCatId;
        source = 'keyword';
      }
    }

    // 4. Learned partial history from user's past transactions
    if (!categoryId && data?.history?.length && descLower.length >= 3) {
      const partial = data.history.find(h =>
        h.type === type &&
        h.transactionCategoryId &&
        validCatIds.has(h.transactionCategoryId) &&
        (h.description.includes(descLower) || descLower.includes(h.description)) &&
        Math.min(h.description.length, descLower.length) >= 3
      );
      if (partial) {
        categoryId = this.refineToChildIfApplicable(partial.transactionCategoryId!, descLower, categories);
        if (!merchantId && partial.merchantId) merchantId = partial.merchantId;
        source = 'history';
      }
    }

    // 5. Built-in starter keyword fallback matched against user's category names (preferring leaf/child categories)
    if (!categoryId && categories.length > 0) {
      const nonTransfer = categories.filter(c => !c.isTransferCategory);
      for (const grp of KEYWORD_GROUPS) {
        if (grp.type !== undefined && grp.type !== type) continue;
        if (!grp.keywords.some(kw => descLower.includes(kw))) continue;
        const candidates = nonTransfer.filter(c =>
          grp.categoryNames.some(cn => c.name.toLowerCase().includes(cn))
        );
        const matchedCat =
          candidates.find(c => c.parentCategoryId != null) ??
          candidates.find(c => !c.hasChildren) ??
          candidates[0];
        if (matchedCat) {
          categoryId = matchedCat.id;
          source = 'keyword';
          break;
        }
      }
    }

    return { categoryId, merchantId, tags, source };
  }
}
