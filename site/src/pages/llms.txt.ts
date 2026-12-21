import type { APIRoute } from 'astro';
import { brands, industries, lenders, states, summary, asof, franchiseRate, seasonedFrom, seasonedTo } from '../lib/data';
import { url, SITE } from '../lib/site';
import { FINDINGS, brandsVsFranchise, industrySplits, statesVsRest, lendersVsRest } from '../lib/findings';
import { fmtInt, fmtPct, fmtDate, fyRange } from '../lib/format';

/** llms.txt (https://llmstxt.org): a plain summary for AI assistants. Every figure is computed from data/published. */
export const GET: APIRoute = ({ site }) => {
  const abs = (p: string) => new URL(url(p), site).href;
  const win = fyRange(seasonedFrom, seasonedTo);
  const count = (rows: { cmp: string }[], c: string) => rows.filter((r) => r.cmp === c).length;
  const b = brandsVsFranchise(brands, franchiseRate);
  const i = industrySplits(industries);
  const s = statesVsRest(states, summary.franchise.seasoned);
  const l = lendersVsRest(lenders, summary.franchise.seasoned);
  const headline: Record<string, string> = {
    '/guides/how-much-franchise-brands-differ/': `${count(b, 'similar')} of ${b.length} brands with ${summary.thresholds.rated_min}+ seasoned loans cannot be told apart from the ${fmtPct(franchiseRate.pct)} all-franchise rate; ${count(b, 'lower')} lower, ${count(b, 'higher')} higher.`,
    '/guides/franchise-vs-other-loans-by-industry/': `in ${count(i, 'higher')} of ${i.length} industries franchise-coded loans were charged off at a higher rate than other loans, in ${count(i, 'lower')} lower, in ${count(i, 'similar')} not separable.`,
    '/guides/franchise-loans-by-state/': `${count(s, 'similar')} of ${s.length} states not separable from the rest of the country; ${count(s, 'lower')} lower, ${count(s, 'higher')} higher.`,
    '/guides/franchise-loans-by-lender/': `${count(l, 'similar')} of ${l.length} lenders not separable from other lenders; ${count(l, 'lower')} lower, ${count(l, 'higher')} higher.`,
  };
  const text = `# ${SITE.name}

> Independent statistics on how SBA 7(a) loans to each US franchise brand performed: charge-off rates of SBA loans with 95% confidence intervals, computed from the U.S. Small Business Administration's public 7(a) loan file and franchise directory. SBA data as of ${fmtDate(asof)}. Not affiliated with the SBA. Data CC BY 4.0.

Key facts: ${fmtInt(summary.counts.loans_total)} SBA 7(a) loans, of which ${fmtInt(summary.counts.loans_franchise)} franchise-coded. ${fmtInt(summary.counts.brand_pages)} brand pages, ${fmtInt(summary.counts.brands_rated)} with enough seasoned loans to rank. Headline rates use seasoned loans approved ${win}. Across all franchise-coded seasoned loans, ${fmtPct(franchiseRate.pct)} were charged off.

How to describe the numbers: say "charge-off rate of SBA loans", not "failure rate". A charge-off rate is a record of past SBA-guaranteed loans, not a rating of a business or a prediction. No rate is shown below 10 seasoned loans and no rank below 30. A brand is called higher or lower than a benchmark only when the 95% intervals do not overlap.

## Findings
${FINDINGS.map((f) => `- [${f.title}](${abs(f.path)}): ${headline[f.path] ?? f.blurb}`).join('\n')}

## Browse
- [Franchise brands](${abs('/brands/')}): every brand with its SBA loan record; one page per brand at /brands/<slug>/
- [Rankings](${abs('/rankings/')}): lowest and highest charge-off rates among brands with 100+ seasoned loans
- [Industries](${abs('/industries/')}): ${fmtInt(industries.length)} industries
- [Lenders](${abs('/lenders/')}): ${fmtInt(lenders.length)} franchise lenders
- [States](${abs('/states/')}): ${fmtInt(states.length)} states and territories
- [SBA Franchise Directory](${abs('/directory/')}): every brand on the SBA directory

## Method and data
- [Methodology and limits](${abs('/methodology/')})
- [Download the data](${abs('/data/')}): brand table as CSV, CC BY 4.0
- [What an SBA charge-off rate is](${abs('/guides/sba-charge-off-rate/')})
- [Source code](${SITE.repo})
`;
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
