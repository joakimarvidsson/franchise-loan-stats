import fs from 'node:fs';
import path from 'node:path';

/**
 * Commercial placements. An offer renders only when its programme is approved, a live URL is set and today is
 * within its dates. Until then nothing is shown: no placeholder links, no pretend affiliate links.
 * Registry: /partners.json at the repository root (kept in sync with the private pipeline tracker).
 */
export type Partner = {
  id: string; name: string; status: string; placement: string[]; url: string | null;
  headline: string; body: string; cta: string; relationship: 'affiliate' | 'sponsor' | 'referral';
  /** Page slugs the offer is limited to, e.g. one industry or state. Absent: every page of the placement. */
  targets?: string[];
  /** First and last day shown, YYYY-MM-DD in UTC, both inclusive. Required for sponsors. */
  starts?: string; ends?: string;
};
const file = path.resolve(process.cwd(), '..', 'partners.json');
const all: Partner[] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')).partners : [];
const buildDay = new Date().toISOString().slice(0, 10);

const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Problems that would put a live entry on the wrong pages or leave it up too long. Any problem fails the build. */
export function partnerProblems(p: Partner): string[] {
  if (p.status !== 'live') return [];
  const out: string[] = [];
  if (p.starts !== undefined && !isDay(p.starts)) out.push(`${p.id}: starts is not a YYYY-MM-DD date`);
  if (p.ends !== undefined && !isDay(p.ends)) out.push(`${p.id}: ends is not a YYYY-MM-DD date`);
  if (p.relationship === 'sponsor' && (!p.starts || !p.ends)) out.push(`${p.id}: a sponsor needs starts and ends`);
  if (p.starts && p.ends && p.starts > p.ends) out.push(`${p.id}: starts is after ends`);
  if (p.targets && p.targets.length === 0) out.push(`${p.id}: targets is empty; leave it out to show on every page`);
  if (p.targets && p.placement.includes('brand')) out.push(`${p.id}: placements cannot single out a brand page`);
  return out;
}

export function isLive(p: Partner, today = buildDay): boolean {
  return p.status === 'live' && !!p.url && (!p.starts || p.starts <= today) && (!p.ends || today <= p.ends);
}

export function selectPartners(list: Partner[], placement: string, slug?: string, today = buildDay): Partner[] {
  return list.filter((p) => isLive(p, today) && p.placement.includes(placement)
    && (!p.targets || (slug !== undefined && p.targets.includes(slug))));
}

const problems = all.flatMap(partnerProblems);
if (problems.length) throw new Error(`partners.json: ${problems.join('; ')}`);

export const partnersFor = (placement: string, slug?: string): Partner[] => selectPartners(all, placement, slug);
/** Every relationship currently shown anywhere on the site, for the disclosure page. */
export const livePartners = (): Partner[] => all.filter((p) => isLive(p));
