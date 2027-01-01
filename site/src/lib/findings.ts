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

/** Wilson 95% interval for k of n, in percent (same formula as pipelines/common.py). */
export function wilsonPct(k: number, n: number, z = 1.959964): { pct: number; lo: number; hi: number } | null {
  if (!n) return null;
  const p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  const r1 = (x: number) => Math.round(x * 1000) / 10;
  return { pct: r1(p), lo: r1(Math.max(0, c - h)), hi: r1(Math.min(1, c + h)) };
}

export type StateVsRest = { name: string; slug: string; disbursed: number; charged_off: number; rate: any; rest: any; cmp: ReturnType<typeof compareRates> };

/** Each state's seasoned franchise-coded rate compared with all other states' loans pooled (so a large state is not compared with itself). */
export function statesVsRest(states: any[], national: { disbursed: number; charged_off: number }): StateVsRest[] {
  return vsRest(states.filter((s) => s.seasoned?.rate && s.seasoned.disbursed > 0), national);
}

/** Lenders with a rated seasoned franchise record (enough loans to rank), each compared with every other lender's loans pooled. */
export function lendersVsRest(lenders: any[], national: { disbursed: number; charged_off: number }): StateVsRest[] {
  return vsRest(lenders.filter((l) => l.seasoned?.tier === 'rated' && l.seasoned.rate), national);
}

/** One lender's seasoned franchise record and, when rated (30+ loans), its comparison with every other lender's loans pooled. */
export function lenderRecord(l: any, national: { disbursed: number; charged_off: number }): { seasoned: any; vs: StateVsRest | null } | null {
  const s = l?.seasoned;
  if (!s || !s.rate) return null;
  const vs = s.tier === 'rated' ? vsRest([l], national)[0] : null;
  return { seasoned: s, vs };
}

function vsRest(items: any[], national: { disbursed: number; charged_off: number }): StateVsRest[] {
  return items
    .map((s) => {
      const rest = wilsonPct(national.charged_off - s.seasoned.charged_off, national.disbursed - s.seasoned.disbursed);
      return { name: s.name, slug: s.slug, disbursed: s.seasoned.disbursed, charged_off: s.seasoned.charged_off, rate: s.seasoned.rate, rest, cmp: compareRates(s.seasoned.rate, rest) };
    })
    .sort((a, b) => b.disbursed - a.disbursed);
}

/** The finding pages, for linking from hub pages. Titles carry no figures; the pages compute them. */
export const FINDINGS = [
  { path: '/guides/how-much-franchise-brands-differ/', title: "How much franchise brands' SBA loan records differ", blurb: 'Most brands with enough loans cannot be told apart from the all-franchise rate.' },
  { path: '/guides/franchise-vs-other-loans-by-industry/', title: 'Franchise-coded and other SBA loans, industry by industry', blurb: 'Where loans coded to a franchise brand were charged off more or less often than other loans in the same industry.' },
  { path: '/guides/franchise-loans-by-state/', title: 'Franchise SBA loan charge-off rates by state', blurb: "Which states' franchise loans differ from the rest of the country." },
  { path: '/guides/franchise-loans-by-lender/', title: 'Franchise SBA loan charge-off rates by lender', blurb: "Which lenders' franchise loans were charged off clearly more or less often than other lenders'." },
];
