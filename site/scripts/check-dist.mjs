// Post-build checks over the generated site. Fails the build on any structural problem.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const base = (process.env.BASE_PATH ?? '/').replace(/\/$/, '');
const errors = [];
const pages = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html')) pages.push(p);
  }
})(dist);

const exists = (href) => {
  let rel = href.split('#')[0].split('?')[0];
  if (!rel.startsWith(base + '/') && rel !== base) return null; // not ours
  rel = rel.slice(base.length);
  const f = path.join(dist, rel);
  return fs.existsSync(f) && fs.statSync(f).isFile() ? true : fs.existsSync(path.join(f, 'index.html'));
};

// A live placement inside its dates must render somewhere: a mistyped page type or slug would sell an unseen ad.
const buildDay = new Date().toISOString().slice(0, 10);
const partnersDue = JSON.parse(fs.readFileSync(path.resolve('..', 'partners.json'), 'utf-8')).partners
  .filter((p) => p.status === 'live' && p.url && (!p.starts || p.starts <= buildDay) && (!p.ends || buildDay <= p.ends));
const partnersSeen = new Set();

const titles = new Map();
const descs = new Map();
let links = 0;
let redirects = 0;
const noindexPages = new Set();
for (const p of pages) {
  const html = fs.readFileSync(p, 'utf-8');
  const rel = path.relative(dist, p);
  // Redirect stubs (retired brand slugs) carry no content; check only that their target exists.
  const refresh = html.match(/<meta http-equiv="refresh" content="\d+;url=([^"]+)"/i);
  if (refresh) {
    redirects++;
    if (exists(refresh[1]) !== true) errors.push(`${rel}: redirect to missing page ${refresh[1]}`);
    continue;
  }
  for (const m of html.matchAll(/data-ev="partner_click"[^>]*data-label="([^"]+)"/g)) partnersSeen.add(m[1]);
  if (/<meta name="robots" content="noindex"/.test(html)) noindexPages.add(rel);
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1];
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1];
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  if (!title) errors.push(`${rel}: missing title`);
  if (!desc || desc.length < 50) errors.push(`${rel}: missing or short description`);
  if (desc && desc.length > 320) errors.push(`${rel}: description too long (${desc.length})`);
  if (!canon) errors.push(`${rel}: missing canonical`);
  if (h1 !== 1) errors.push(`${rel}: expected exactly one h1, found ${h1}`);
  if (/undefined|NaN|\[object Object\]/.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) errors.push(`${rel}: rendered undefined/NaN/[object Object]`);
  if (rel !== '404.html') {
    if (title) titles.set(title, (titles.get(title) || []).concat(rel));
    if (desc) descs.set(desc, (descs.get(desc) || []).concat(rel));
  }
  for (const m of html.matchAll(/<a\s[^>]*href="([^"#][^"]*)"/g)) {
    const href = m[1];
    if (!href.startsWith('/')) continue;
    links++;
    if (exists(href) === false) errors.push(`${rel}: broken internal link ${href}`);
    if (exists(href) === null) errors.push(`${rel}: internal link outside base path ${href}`);
  }
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch { errors.push(`${rel}: invalid JSON-LD`); }
  }
}
for (const p of partnersDue) if (!partnersSeen.has(p.id)) errors.push(`partners.json: ${p.id} is live but appears on no page`);
for (const [t, ps] of titles) if (ps.length > 1) errors.push(`duplicate title "${t}": ${ps.slice(0, 3).join(', ')}`);
for (const [d, ps] of descs) if (ps.length > 1) errors.push(`duplicate description: ${ps.slice(0, 3).join(', ')}`);
for (const f of ['sitemap-index.xml', 'robots.txt', 'data/brands-index.json', 'data/franchise-loan-stats-brands.csv', 'favicon.svg', 'og.png', '404.html', 'llms.txt']) {
  if (!fs.existsSync(path.join(dist, f))) errors.push(`missing ${f}`);
}
// The sitemap lists only pages that may be indexed, and every one of those must be in it.
const sitemapPaths = new Set();
for (const f of fs.readdirSync(dist).filter((f) => /^sitemap-\d+\.xml$/.test(f))) {
  for (const m of fs.readFileSync(path.join(dist, f), 'utf-8').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    let p = new URL(m[1]).pathname.slice(base.length).replace(/^\//, '');
    sitemapPaths.add(p + (p === '' || p.endsWith('/') ? 'index.html' : ''));
  }
}
if (!sitemapPaths.size) errors.push('sitemap lists no pages');
for (const p of sitemapPaths) if (noindexPages.has(p)) errors.push(`${p}: noindex page listed in the sitemap`);
const brandPages = pages.map((p) => path.relative(dist, p)).filter((r) => /^brands\/[^/]+\/index\.html$/.test(r));
for (const r of brandPages) if (!noindexPages.has(r) && !sitemapPaths.has(r) && !fs.readFileSync(path.join(dist, r), 'utf-8').includes('http-equiv="refresh"')) errors.push(`${r}: indexable brand page missing from the sitemap`);
if (fs.existsSync(path.join(dist, 'llms.txt')) && /undefined|NaN/.test(fs.readFileSync(path.join(dist, 'llms.txt'), 'utf-8'))) errors.push('llms.txt: rendered undefined/NaN');
if (pages.length - redirects < 1500) errors.push(`only ${pages.length - redirects} content pages built`);

if (errors.length) {
  console.error(`check-dist: ${errors.length} problem(s)`);
  for (const e of errors.slice(0, 60)) console.error(' - ' + e);
  process.exit(1);
}
console.log(`check-dist: ok — ${pages.length - redirects} pages, ${redirects} redirects, ${links} internal links verified, ${noindexPages.size} noindex, ${sitemapPaths.size} in sitemap`);
