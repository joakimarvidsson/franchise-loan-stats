import { describe, expect, it } from 'vitest';
import { monthlyPayment, totalInterest, dscr, balanceAfter } from '../src/lib/calc';
import { fmtInt, fmtUsd, fmtPct, fmtInterval, fmtDate, article } from '../src/lib/format';
import { compareRates, brandSummary, brandDescription, lenderShortName, lenderSearchName, lenderTitle, lenderDescription } from '../src/lib/text';

describe('loan maths', () => {
  it('matches a known amortisation: $100,000 at 6% over 30 years', () => {
    expect(monthlyPayment(100000, 6, 360)).toBeCloseTo(599.55, 2);
  });
  it('handles a zero rate', () => {
    expect(monthlyPayment(120000, 0, 120)).toBe(1000);
    expect(totalInterest(120000, 0, 120)).toBe(0);
  });
  it('returns 0 for nonsense input', () => {
    expect(monthlyPayment(0, 5, 120)).toBe(0);
    expect(monthlyPayment(1000, 5, 0)).toBe(0);
  });
  it('total interest is payments minus principal', () => {
    const p = monthlyPayment(350000, 10.5, 120);
    expect(totalInterest(350000, 10.5, 120)).toBeCloseTo(p * 120 - 350000, 6);
  });
  it('coverage ratio', () => {
    const annual = monthlyPayment(350000, 10.5, 120) * 12;
    expect(dscr(annual * 1.25, 350000, 10.5, 120)).toBeCloseTo(1.25, 6);
    expect(dscr(1000, 0, 5, 120)).toBeNull();
  });
  it('balance runs from principal to zero', () => {
    expect(balanceAfter(100000, 6, 360, 0)).toBeCloseTo(100000, 6);
    expect(balanceAfter(100000, 6, 360, 360)).toBe(0);
    expect(balanceAfter(100000, 6, 360, 180)).toBeGreaterThan(50000);
  });
});

describe('formatting', () => {
  it('numbers', () => {
    expect(fmtInt(1976761)).toBe('1,976,761');
    expect(fmtInt(null)).toBe('—');
    expect(fmtUsd(350000)).toBe('$350K');
    expect(fmtUsd(1250000)).toBe('$1.3M');
    expect(fmtUsd(36326583100)).toBe('$36.3B');
    expect(fmtPct(7.7)).toBe('7.7%');
    expect(fmtInterval({ pct: 7.7, lo: 7.5, hi: 8 })).toBe('7.5–8.0%');
    expect(fmtInterval(null)).toBe('');
  });
  it('dates and articles', () => {
    expect(fmtDate('2026-09-30')).toBe('September 30, 2026');
    expect(article('Anytime Fitness')).toBe('an');
    expect(article('Subway')).toBe('a');
  });
});

describe('claims are only as strong as the data', () => {
  const bench = { pct: 7.7, lo: 7.5, hi: 8.0 };
  it('says higher/lower only when intervals do not overlap', () => {
    expect(compareRates({ pct: 27.4, lo: 22, hi: 33.5 }, bench)).toBe('higher');
    expect(compareRates({ pct: 0.3, lo: 0.1, hi: 1.1 }, bench)).toBe('lower');
    expect(compareRates({ pct: 6.2, lo: 1.1, hi: 28.3 }, bench)).toBe('similar');
    expect(compareRates(null, bench)).toBe('unknown');
  });
  const mk = (tier: string, disbursed: number, co: number, rate: any) => ({
    name: 'Example Brand',
    seasoned: { from_fy: 2012, to_fy: 2021, disbursed, charged_off: co, rate, tier },
    all: { disbursed: 40, charged_off: 4, first_fy: 1995, last_fy: 2026, rate: { pct: 10, lo: 4, hi: 23 } },
  });
  it('rated brands get a rate sentence with the interval', () => {
    const s = brandSummary(mk('rated', 230, 63, { pct: 27.4, lo: 22, hi: 33.5 }), bench);
    expect(s).toContain('63 were later charged off: 27.4%');
    expect(s).toContain('95% interval 22.0–33.5%');
    expect(s).toContain('higher than the 7.7% rate');
  });
  it('limited brands are flagged as rough and unranked', () => {
    const s = brandSummary(mk('limited', 16, 1, { pct: 6.2, lo: 1.1, hi: 28.3 }), bench);
    expect(s).toContain('not clearly different from');
    expect(s).toContain('not ranked');
  });
  it('insufficient brands never get a seasoned rate', () => {
    const b = mk('insufficient', 4, 1, null);
    const s = brandSummary(b, bench);
    expect(s).toContain('too few to report');
    expect(s).not.toMatch(/25\.0%/);
    expect(brandDescription(b)).not.toContain('%');
  });
});

import { rateChartSvg } from '../src/lib/chart';
describe('embeddable chart', () => {
  const rows = [
    { label: 'Brand <A> & "B"', rate: { pct: 12.5, lo: 8, hi: 18 }, n: 40, me: true },
    { label: 'No rate', rate: null, n: 3 },
    { label: 'Benchmark', rate: { pct: 6, lo: 5.5, hi: 6.5 }, n: 1000, note: 'whole industry' },
  ];
  const { svg, height } = rateChartSvg({ title: 'Test chart', rows, source: 'Source: example' });
  it('skips rows without a rate and sizes to the rows shown', () => {
    expect(svg).not.toContain('No rate');
    expect(height).toBe(48 + 2 * 36 + 46);
  });
  it('escapes labels and prints each rate', () => {
    expect(svg).toContain('Brand &lt;A&gt; &amp; &quot;B&quot;');
    expect(svg).toContain('12.5%');
    expect(svg).toContain('6.0%');
    expect(svg).toContain('1,000 loans · whole industry');
  });
  it('is a standalone SVG document', () => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).not.toMatch(/undefined|NaN/);
  });
});

describe('lender text', () => {
  it('drops legal-form suffixes people do not search for', () => {
    expect(lenderShortName('PNC Bank, National Association')).toBe('PNC Bank');
    expect(lenderShortName('Stearns Bank National Association')).toBe('Stearns Bank');
    expect(lenderShortName('Readycap Lending, LLC')).toBe('Readycap Lending');
    expect(lenderShortName('Live Oak Banking Company')).toBe('Live Oak Banking Company');
  });
  it('builds the description only from the record', () => {
    const l = { name: 'Example Bank, National Association', all: { loans: 1057, median_loan_recent: 87150, median_rate_recent: 9.25 }, franchise: { loans: 68, brands: 35 } };
    const d = lenderDescription(l, 'FY2017–FY2026');
    expect(d).toContain('Example Bank made 1,057 SBA 7(a) loans in FY2017–FY2026, 68 of them to franchisees of 35 brands.');
    expect(d).toContain('9.25%');
    expect(lenderTitle(l)).toBe('Example Bank SBA loans: 7(a) lending record and franchise brands');
  });
});

describe('lender name clashes', () => {
  it('keeps the full name when two lenders share a short name', () => {
    const a = { slug: 'a', name: 'Example Bank' }, b = { slug: 'b', name: 'Example Bank, National Association' };
    expect(lenderSearchName(b, [a, b])).toBe('Example Bank, National Association');
    expect(lenderSearchName(a, [a, b])).toBe('Example Bank');
  });
});

import { brandIndexable, noindexBrandSlugs } from '../src/lib/indexing';
import { brands as allBrands } from '../src/lib/data';

describe('which brand pages are indexable', () => {
  it('indexes a brand only when it has a seasoned rate', () => {
    expect(brandIndexable({ seasoned: { rate: { pct: 5, lo: 3, hi: 8 } } })).toBe(true);
    expect(brandIndexable({ seasoned: { rate: null } })).toBe(false);
    expect(brandIndexable({ seasoned: null })).toBe(false);
    expect(brandIndexable(undefined)).toBe(false);
  });
  it('follows the published data: every rated or limited brand stays indexable', () => {
    const off = noindexBrandSlugs(allBrands);
    for (const b of allBrands) expect(off.has(b.slug)).toBe(!b.seasoned?.rate);
    expect(off.size).toBeLessThan(allBrands.length);
  });
});

import { industrySplits, SPLIT_MIN } from '../src/lib/findings';
import { industries as allIndustries } from '../src/lib/data';

describe('franchise-coded vs other loans by industry', () => {
  const r = (pct: number, lo: number, hi: number) => ({ pct, lo, hi });
  const ind = (name: string, fd: number, od: number, fr: any, or: any) => ({ name, slug: name, seasoned_split: { franchise: { disbursed: fd, charged_off: 1, rate: fr }, non_franchise: { disbursed: od, charged_off: 1, rate: or } } });
  it('keeps only industries with enough loans on both sides', () => {
    const rows = industrySplits([ind('a', SPLIT_MIN, 100, r(5, 3, 8), r(5, 4, 6)), ind('b', SPLIT_MIN - 1, 100, r(5, 3, 8), r(5, 4, 6)), { name: 'c', slug: 'c' }]);
    expect(rows.map((x) => x.name)).toEqual(['a']);
  });
  it('calls a difference only when intervals do not overlap', () => {
    const rows = industrySplits([ind('hi', 50, 50, r(20, 15, 25), r(5, 3, 8)), ind('lo', 40, 50, r(2, 1, 3), r(5, 4, 6)), ind('same', 30, 50, r(5, 3, 8), r(6, 4, 9))]);
    expect(Object.fromEntries(rows.map((x) => [x.name, x.cmp]))).toEqual({ hi: 'higher', lo: 'lower', same: 'similar' });
    expect(rows[0].name).toBe('hi');
  });
  it('runs on the published data', () => {
    const rows = industrySplits(allIndustries);
    expect(rows.length).toBeGreaterThan(0);
    for (const x of rows) expect(x.franchise.disbursed).toBeGreaterThanOrEqual(SPLIT_MIN);
  });
});

import { brandsVsFranchise, quantile } from '../src/lib/findings';
import { franchiseRate } from '../src/lib/data';

describe('brands compared with the all-franchise rate', () => {
  it('quantile uses nearest rank', () => {
    expect(quantile([5, 1, 3, 2, 4], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.1)).toBe(1);
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });
  it('compares only rated brands, by interval overlap', () => {
    const bench = { pct: 7.7, lo: 7.5, hi: 8.0 };
    const b = (slug: string, tier: string, rate: any, n = 50) => ({ name: slug, slug, seasoned: { tier, rate, disbursed: n, charged_off: 1 } });
    const rows = brandsVsFranchise([b('hi', 'rated', { pct: 20, lo: 12, hi: 30 }, 60), b('lo', 'rated', { pct: 1, lo: 0.2, hi: 4 }), b('mid', 'rated', { pct: 8, lo: 5, hi: 12 }), b('few', 'limited', { pct: 30, lo: 15, hi: 50 })], bench);
    expect(Object.fromEntries(rows.map((r) => [r.slug, r.cmp]))).toEqual({ hi: 'higher', lo: 'lower', mid: 'similar' });
    expect(rows[0].slug).toBe('hi');
  });
  it('runs on the published data', () => {
    const rows = brandsVsFranchise(allBrands, franchiseRate);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.disbursed >= 30)).toBe(true);
  });
});

import { wilsonPct, statesVsRest } from '../src/lib/findings';
import { states as allStates, summary as sum0 } from '../src/lib/data';

describe('states compared with the rest of the country', () => {
  it('wilson matches the pipeline formula on a known case', () => {
    // 11 of 50, as in industries.json: 22.0% (12.8–35.2)
    expect(wilsonPct(11, 50)).toEqual({ pct: 22, lo: 12.8, hi: 35.2 });
    expect(wilsonPct(0, 0)).toBeNull();
  });
  it('compares each state with the others pooled', () => {
    const rows = statesVsRest([{ name: 'A', slug: 'a', seasoned: { disbursed: 100, charged_off: 30, rate: wilsonPct(30, 100) } }], { disbursed: 1100, charged_off: 80 });
    expect(rows[0].rest).toEqual(wilsonPct(50, 1000));
    expect(rows[0].cmp).toBe('higher');
  });
  it('runs on the published data', () => {
    const rows = statesVsRest(allStates, sum0.franchise.seasoned);
    expect(rows.length).toBeGreaterThan(40);
  });
});

import { lendersVsRest, lenderRecord } from '../src/lib/findings';
import { lenders as allLenders } from '../src/lib/data';

describe('lenders compared with other lenders', () => {
  it('keeps only rated lenders and pools the others', () => {
    const l = (slug: string, tier: string, d: number, co: number) => ({ name: slug, slug, seasoned: { tier, disbursed: d, charged_off: co, rate: wilsonPct(co, d) } });
    const rows = lendersVsRest([l('a', 'rated', 200, 2), l('b', 'limited', 20, 10)], { disbursed: 2200, charged_off: 202 });
    expect(rows.map((r) => r.slug)).toEqual(['a']);
    expect(rows[0].rest).toEqual(wilsonPct(200, 2000));
    expect(rows[0].cmp).toBe('lower');
  });
  it('runs on the published data', () => {
    const rows = lendersVsRest(allLenders, sum0.franchise.seasoned);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.disbursed >= 30)).toBe(true);
  });
});

describe('lender record', () => {
  const nat = { disbursed: 2200, charged_off: 202 };
  const mk = (tier: string, d: number, co: number) => ({ name: 'x', slug: 'x', seasoned: { tier, disbursed: d, charged_off: co, rate: d >= 10 ? wilsonPct(co, d) : null } });
  it('compares only rated lenders', () => {
    expect(lenderRecord(mk('rated', 200, 2), nat)?.vs?.cmp).toBe('lower');
    expect(lenderRecord(mk('limited', 20, 10), nat)?.vs).toBeNull();
  });
  it('reports no rate below 10 loans', () => {
    expect(lenderRecord(mk('insufficient', 5, 1), nat)).toBeNull();
  });
  it('covers every lender with a rate in the published data', () => {
    const n = allLenders.filter((l: any) => lenderRecord(l, sum0.franchise.seasoned)).length;
    expect(n).toBe(allLenders.filter((l: any) => l.seasoned?.rate).length);
  });
});
