import { describe, expect, it } from 'vitest';
import { isLive, partnerProblems, selectPartners, type Partner } from '../src/lib/partners';
// @ts-expect-error plain JavaScript module without types
import { placementsDue } from '../../scripts/placements-due.mjs';

const sponsor: Partner = {
  id: 'demo', name: 'Demo', status: 'live', placement: ['state'], targets: ['texas'], url: 'https://example.com/',
  headline: 'h', body: 'b', cta: 'c', relationship: 'sponsor', starts: '2027-01-10', ends: '2027-02-09',
};

describe('paid placements', () => {
  it('shows from the first to the last day, inclusive', () => {
    expect(['2027-01-09', '2027-01-10', '2027-02-09', '2027-02-10'].map((d) => isLive(sponsor, d))).toEqual([false, true, true, false]);
  });
  it('never shows an entry that is not live or has no link', () => {
    expect(isLive({ ...sponsor, status: 'proposed' }, '2027-01-15')).toBe(false);
    expect(isLive({ ...sponsor, url: null }, '2027-01-15')).toBe(false);
  });
  it('shows only on the pages bought', () => {
    const on = (placement: string, slug?: string) => selectPartners([sponsor], placement, slug, '2027-01-15').length;
    expect([on('state', 'texas'), on('state', 'ohio'), on('state'), on('industry', 'texas')]).toEqual([1, 0, 0, 0]);
    expect(selectPartners([{ ...sponsor, targets: undefined }], 'state', 'ohio', '2027-01-15')).toHaveLength(1);
  });
  it('rejects sponsors without dates, bad dates and single-brand targeting', () => {
    expect(partnerProblems(sponsor)).toEqual([]);
    expect(partnerProblems({ ...sponsor, ends: undefined })).toHaveLength(1);
    expect(partnerProblems({ ...sponsor, ends: '2027-02-30' })).not.toHaveLength(0);
    expect(partnerProblems({ ...sponsor, starts: '2027-03-01' })).toHaveLength(1);
    expect(partnerProblems({ ...sponsor, placement: ['brand'] })).toHaveLength(1);
  });
  it('asks for a rebuild when a placement starts and the day after it ends', () => {
    const due = (d: string) => placementsDue([sponsor], d);
    expect(['2027-01-09', '2027-01-10', '2027-01-13', '2027-02-09', '2027-02-10', '2027-02-13'].map(due)).toEqual([false, true, false, false, true, false]);
  });
});
