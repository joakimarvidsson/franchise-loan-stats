import { compareRates } from './text';

/** Smallest number of seasoned disbursed loans on each side before an industry's franchise-coded and other loans are compared. */
export const SPLIT_MIN = 30;

export type SplitRow = {
  name: string;
  slug: string;
  franchise: { disbursed: number; charged_off: number; rate: any };
  other: { disbursed: number; charged_off: number; rate: any };
  cmp: ReturnType<typeof compareRates>;
};

/** Industries with enough seasoned loans on both sides, compared by interval overlap (the same rule as the industry pages). */
export function industrySplits(industries: any[]): SplitRow[] {
  const rows: SplitRow[] = [];
  for (const i of industries) {
    const sp = i.seasoned_split;
    if (!sp || !sp.franchise?.rate || !sp.non_franchise?.rate) continue;
    if (sp.franchise.disbursed < SPLIT_MIN || sp.non_franchise.disbursed < SPLIT_MIN) continue;
    rows.push({ name: i.name, slug: i.slug, franchise: sp.franchise, other: sp.non_franchise, cmp: compareRates(sp.franchise.rate, sp.non_franchise.rate) });
  }
  return rows.sort((a, b) => b.franchise.disbursed - a.franchise.disbursed);
}

export type BrandVsAll = { name: string; slug: string; disbursed: number; charged_off: number; rate: any; cmp: ReturnType<typeof compareRates> };

/** Brands with a rated seasoned record (enough loans to rank), each compared with the all-franchise rate by interval overlap. */
export function brandsVsFranchise(brands: any[], franchiseRate: any): BrandVsAll[] {
  return brands
    .filter((b) => b.seasoned?.tier === 'rated' && b.seasoned.rate)
    .map((b) => ({ name: b.name, slug: b.slug, disbursed: b.seasoned.disbursed, charged_off: b.seasoned.charged_off, rate: b.seasoned.rate, cmp: compareRates(b.seasoned.rate, franchiseRate) }))
    .sort((a, b) => b.disbursed - a.disbursed);
}

/** Value at quantile q (0..1) of a list of numbers, nearest-rank. */
export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
}
