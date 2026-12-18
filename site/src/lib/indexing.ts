/**
 * Which pages ask search engines to index them.
 *
 * A brand page with too few seasoned loans for a rate (rule 4) is mostly template: no rate, no
 * rank, no comparison. Those pages stay on the site for visitors and links, but carry
 * `noindex` and are left out of the sitemap, so search engines judge the site by the pages
 * that carry a record. The rule follows the data: a brand that gains enough seasoned loans
 * for a rate becomes indexable at the next refresh.
 */
export function brandIndexable(b: { seasoned?: { rate?: unknown } | null } | null | undefined): boolean {
  return !!b?.seasoned?.rate;
}

/** Slugs of brand pages that carry `noindex`. */
export function noindexBrandSlugs(brands: { slug: string; seasoned?: { rate?: unknown } | null }[]): Set<string> {
  return new Set(brands.filter((b) => !brandIndexable(b)).map((b) => b.slug));
}
