import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';
import { RETIRED_BRAND_SLUGS } from './src/lib/redirects.ts';
import { noindexBrandSlugs } from './src/lib/indexing.ts';

// The address lives here, in scripts/check-dist.mjs (base path) and in scripts/smoke.mjs. SITE_URL and BASE_PATH override it.
const site = process.env.SITE_URL || 'https://franchiseloanstats.com';
const base = process.env.BASE_PATH ?? '/';
// Brand pages without a rate carry noindex (src/lib/indexing.ts); keep them out of the sitemap too.
const noindexBrands = noindexBrandSlugs(JSON.parse(fs.readFileSync(new URL('../data/published/brands.json', import.meta.url), 'utf-8')));
const inSitemap = (page) => {
  const m = new URL(page).pathname.match(/\/brands\/([^/]+)\/$/);
  return !(m && noindexBrands.has(m[1]));
};

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  build: { format: 'directory' },
  // Brand pages retired by a reviewed merge: static redirect stubs to the brand they joined.
  redirects: Object.fromEntries(RETIRED_BRAND_SLUGS.map((r) => [`/brands/${r.from}/`, `/brands/${r.to}/`])),
  integrations: [sitemap({ filter: inSitemap })],
});
