// Validates the built site: metadata, structured data, links, sitemap, registry and AI-readability files.
// Run with `npm test`. Fails loudly so a broken page never reaches GitHub Pages.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, readdir, readFile } from 'node:fs/promises';
import { attr, parse, publicPages, routeFor, slugFor, textContent, walk } from './html.mjs';
import { contractingParty, legalLine } from './templates.mjs';

const site = JSON.parse(await readFile('content/site.json', 'utf8'));
const origin = site.origin;
const headquarters = site.offices.filter((office) => office.isHeadquarters);
assert.equal(headquarters.length, 1, 'Identify exactly one headquarters in the office list');
assert.equal(headquarters[0].countryCode, 'US', 'The company headquarters is in the United States');
// Retired routes and the standalone app policy have separate checks below.
const redirects = site.redirects ?? {};
const appPrivacyRoute = '/busbaaz/privacy/';
const pages = await publicPages();
const files = pages.filter((file) => {
  const route = routeFor(file);
  return route !== appPrivacyRoute && !(route in redirects);
});

const appPrivacyFile = pages.find((file) => routeFor(file) === appPrivacyRoute);
assert(appPrivacyFile, 'Missing standalone BusBaaz privacy policy');
const appPrivacyNodes = walk(parse(await readFile(appPrivacyFile, 'utf8')));
assert.equal(attr(appPrivacyNodes.find((node) => node.tagName === 'html'), 'lang'), 'en-IN', `${appPrivacyFile}: expected Indian English`);
const appPrivacyCanonical = appPrivacyNodes.find((node) => node.tagName === 'link' && attr(node, 'rel') === 'canonical');
assert.equal(attr(appPrivacyCanonical, 'href'), origin + appPrivacyRoute, `${appPrivacyFile}: wrong canonical URL`);
// Company-name facts every page and every machine-readable file must agree on (see content/site.json).
const legal = legalLine(site);


// A root-level <name>.html shadows the clean route /<name>/ on GitHub Pages, which resolves
// extensionless requests to <name>.html first. That served visitors a noindex redirect stub on
// /services, /about and six others while /insights and /brand — which had no colliding file —
// resolved correctly. Fail the build rather than let it come back.
{
  const entries = await readdir('.', { withFileTypes: true });
  const dirs = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
  const rootHtml = entries.filter((e) => e.isFile()).map((e) => e.name).filter((f) => f.endsWith('.html') && f !== '404.html' && f !== 'index.html');
  const shadowed = [];
  for (const file of rootHtml) {
    const route = file.replace(/\.html$/, '');
    if (dirs.has(route)) shadowed.push(`${file} shadows /${route}/`);
  }
  assert(shadowed.length === 0, `root .html files shadow clean routes: ${shadowed.join(', ')}`);
}

const routes = new Set(files.map(routeFor));
const registry = JSON.parse(await readFile('content/page-dates.json', 'utf8'));
const llmsFull = await readFile('llms-full.txt', 'utf8');
const llms = await readFile('llms.txt', 'utf8');
const titles = new Set();
const descriptions = new Set();
const warnings = [];
let linkCount = 0;
let schemaCount = 0;
let faqCount = 0;

const exists = (file) => access(file).then(() => true, () => false);

const expectedAssets = await Promise.all(['css/site.css', 'js/icons.js', 'js/site.js'].map(async (file) => {
  const version = createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 16);
  return [`/${file}`, `/${file}?v=${version}`];
}));

function checkAssetVersions(nodes, file) {
  const refs = nodes.filter((node) => node.tagName === 'script' || (node.tagName === 'link' && attr(node, 'rel') === 'stylesheet'))
    .map((node) => attr(node, 'src') ?? attr(node, 'href')).filter(Boolean);
  for (const [asset, expected] of expectedAssets) {
    assert.deepEqual(refs.filter((ref) => ref.split('?')[0] === asset), [expected], `${file}: expected current asset ${expected}`);
  }
}

for (const file of files) {
  const html = await readFile(file, 'utf8');
  const nodes = walk(parse(html));
  const one = (tag, key, value) => nodes.find((node) => node.tagName === tag && (!key || attr(node, key) === value));
  const all = (tag, key, value) => nodes.filter((node) => node.tagName === tag && (!key || attr(node, key) === value));
  const route = routeFor(file);
  const url = origin + route;

  // Document basics
  assert.equal(attr(one('html'), 'lang'), 'en-US', `${file}: html lang must be "en-US"`);
  const title = textContent(one('title')).trim();
  const description = attr(one('meta', 'name', 'description'), 'content');
  assert(title && !titles.has(title), `${file}: missing or duplicate <title>`);
  assert(description && !descriptions.has(description), `${file}: missing or duplicate meta description`);
  if (title.length > 70) warnings.push(`${route}: title is ${title.length} characters (aim for <= 70)`);
  if (description.length < 70 || description.length > 175) warnings.push(`${route}: description is ${description.length} characters (aim for 70-160)`);
  titles.add(title);
  descriptions.add(description);
  assert.equal(all('h1').length, 1, `${file}: expected exactly one <h1>`);
  assert.equal(attr(one('link', 'rel', 'canonical'), 'href'), url, `${file}: wrong canonical`);
  assert(html.includes("location.replace(location.pathname.replace(/index\\.html$/,'')"), `${file}: the /index.html address must resolve to the clean address`);
  assert.equal(attr(one('meta', 'property', 'og:url'), 'content'), url, `${file}: wrong og:url`);
  assert(!attr(one('meta', 'name', 'robots'), 'content')?.includes('noindex'), `${file}: page is blocked from indexing`);
  assert(one('main', 'id', 'main-content'), `${file}: <main id="main-content"> missing`);
  assert(one('a', 'class', 'skip-link'), `${file}: skip link missing`);
  assert(one('header') && one('footer'), `${file}: shared header/footer missing`);
  checkAssetVersions(nodes, file);
  assert(one('link', 'rel', 'manifest'), `${file}: web manifest link missing`);
  assert(one('link', 'rel', 'icon'), `${file}: favicon missing`);
  if (route !== '/') assert(one('nav', 'aria-label', 'Breadcrumb'), `${file}: breadcrumb navigation missing`);

  // Company name: written in full everywhere, both offices in every footer, no unfilled tokens, no stale pre-registration wording
  const footerOffices = textContent(nodes.find((node) => attr(node, 'class') === 'footer-offices') ?? {});
  for (const office of site.offices) assert(footerOffices.includes(office.name) && footerOffices.includes(office.locality), `${file}: footer must give the ${office.name} address`);
  for (const office of site.offices.filter((o) => o.telephone)) assert(footerOffices.includes(office.telephoneDisplay), `${file}: footer must give the ${office.name} phone`);
  assert(footerOffices.indexOf(site.offices[0].name) < footerOffices.indexOf(site.offices[1].name), `${file}: offices are listed New York first`);
  const footerHrefs = all('a').filter((a) => nodes.some((n) => n.tagName === 'footer' && walk(n).includes(a))).map((a) => attr(a, 'href'));
  for (const item of site.legalLinks) assert(footerHrefs.includes(item.href), `${file}: footer must link to ${item.label} (${item.href})`);
  // The short form is what the logo artwork reads, not a name for running text. Only the pages that explain that may print it.
  if (!['/brand/', '/faq/'].includes(route)) {
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
    const bare = visible.match(new RegExp(`.{0,40}${site.shortName.replace('.', '\\.')}(?!(?: |%20)Solutions).{0,20}`));
    assert(!bare, `${file}: write the company name in full (${site.name}), found "${bare?.[0]}"`);
  }
  // The legal entity is named only where a legal party is needed, never in the shared page chrome.
  if (!['/about/', '/faq/', '/privacy/', '/terms/'].includes(route)) assert(!textContent(one('main', 'id', 'main-content') ?? {}).includes(site.legalEntity.name) && !textContent(one('footer') ?? {}).includes(site.legalEntity.name), `${file}: ${site.legalEntity.name} belongs on the company, USA, privacy and FAQ pages only`);
  assert.equal(attr(one('meta', 'property', 'og:site_name'), 'content'), site.name, `${file}: og:site_name must be the company name`);
  assert(!html.includes('{{') && !html.includes('<!--last-updated-->'), `${file}: unfilled {{fact}} token or last-updated marker`);
  assert(!/coming soon/i.test(html), `${file}: stale "coming soon" wording about the USA company`);
  assert(!new RegExp(`${site.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},? (Inc|LLC|Ltd|Corp)\\b`).test(html), `${file}: ${site.name} is a trade name and must not carry Inc/LLC`);

  // Social image exists on disk and matches the page slug
  const ogImage = attr(one('meta', 'property', 'og:image'), 'content');
  assert.equal(ogImage, `${origin}/images/og/${slugFor(route)}.jpg`, `${file}: og:image should be the per-page image`);
  assert(await exists(`images/og/${slugFor(route)}.jpg`), `${file}: social image images/og/${slugFor(route)}.jpg has not been generated (run npm run build:og)`);

  // Structured data
  const blocks = all('script', 'type', 'application/ld+json');
  assert(blocks.length >= 1, `${file}: JSON-LD missing`);
  for (const block of blocks) {
    const data = JSON.parse(textContent(block));
    schemaCount++;
    const graph = data['@graph'] ?? [data];
    const types = graph.map((n) => n['@type']).flat();
    assert(types.includes('Organization'), `${file}: Organization node missing from JSON-LD`);
    assert(types.includes('Person'), `${file}: founder Person node missing from JSON-LD`);
    const organization = graph.find((n) => n['@id'] === `${origin}/#organization`);
    assert.equal(organization.name, site.name, `${file}: Organization name must be the company name`);
    assert.equal(organization.legalName, site.legalEntity.name, `${file}: Organization legalName must be the legal entity`);
    assert(organization.alternateName.includes(site.shortName), `${file}: Organization alternateName must include the short brand`);
    assert.deepEqual(organization.address.map((address) => [address.addressCountry, address.addressLocality]), [[headquarters[0].countryCode, headquarters[0].locality]], `${file}: give the headquarters as the organization address`);
    for (const office of site.offices) assert(organization.location.some((place) => place.address.addressCountry === office.countryCode && place.address.addressLocality === office.locality), `${file}: include the ${office.name} location`);
    assert(!organization.taxID, `${file}: the India GSTIN must not be published as the US entity's taxID`);
    for (const office of site.offices.filter((o) => o.telephone)) {
      assert(organization.location.some((place) => place.telephone === office.telephone), `${file}: Organization location must carry the ${office.name} phone`);
      assert(organization.contactPoint.some((point) => point.telephone === office.telephone), `${file}: Organization contactPoint must carry the ${office.name} phone`);
    }
    const website = graph.find((n) => n['@id'] === `${origin}/#website`);
    assert.equal(website.name, site.name, `${file}: WebSite name must be the company name`);
    const webpage = graph.find((n) => n['@id'] === `${url}#webpage`);
    assert(webpage, `${file}: WebPage node with @id ${url}#webpage missing`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(webpage.dateModified) && /^\d{4}-\d{2}-\d{2}$/.test(webpage.datePublished), `${file}: WebPage dates missing`);
    assert(webpage.datePublished <= webpage.dateModified, `${file}: datePublished after dateModified`);
    if (route !== '/') assert(types.includes('BreadcrumbList'), `${file}: BreadcrumbList missing`);
    if (route.startsWith('/services/') && route !== '/services/') assert(types.includes('Service'), `${file}: Service node missing`);
    if (route === '/services/') {
      const catalog = graph.find((node) => node['@type'] === 'OfferCatalog');
      assert(catalog && webpage.mainEntity['@id'] === catalog['@id'], 'The services page must identify its offer catalog');
      assert.equal(organization.hasOfferCatalog['@id'], catalog['@id']);
      const offered = catalog.itemListElement.map((offer) => {
        assert(offer['@type'] === 'Offer' && offer.itemOffered['@type'] === 'Service');
        const path = new URL(offer.itemOffered.url).pathname;
        assert(nodes.some((node) => node.tagName === 'a' && attr(node, 'href') === path), `Missing catalog link for ${path}`);
        return path;
      });
      const expected = [...routes].filter((path) => path.startsWith('/services/') && path !== route);
      assert.deepEqual(offered.sort(), expected.sort(), 'The catalog must contain every service exactly once');
      assert.equal(catalog.numberOfItems, expected.length);
    }
    if (route.startsWith('/insights/') && route !== '/insights/') {
      const article = graph.find((n) => n['@type'] === 'Article');
      assert(article && article.author && article.datePublished && article.headline, `${file}: Article schema incomplete`);
      // Outside sources linked in the article body are listed as citations, and every citation is a link a reader can follow.
      const bodyLinks = new Set(walk(nodes.find((node) => attr(node, 'class')?.split(' ').includes('article-body')) ?? {}).filter((node) => node.tagName === 'a').map((node) => attr(node, 'href')).filter((href) => /^https?:\/\//.test(href ?? '') && !href.startsWith(origin)));
      assert.deepEqual(new Set((article.citation ?? []).map((item) => item.url)), bodyLinks, `${file}: Article.citation must match the outside sources linked in the article`);
    }
    // Case studies: an Article that names the services it demonstrates, under Home > Work examples.
    if (route.startsWith('/work/') && route !== '/work/') {
      const article = graph.find((n) => n['@type'] === 'Article');
      assert(article && article.author && article.datePublished && article.headline && article.articleSection === 'Case study', `${file}: case study Article schema incomplete`);
      assert(article.about?.length >= 1 && article.about.every((service) => routes.has(new URL(service.url).pathname)), `${file}: case study must name at least one live service`);
      const trail = graph.find((n) => n['@type'] === 'BreadcrumbList').itemListElement.map((item) => item.name);
      assert.deepEqual(trail.slice(0, 2), ['Home', 'Work examples'], `${file}: case study breadcrumb must pass through Work examples`);
      const main = textContent(one('main', 'id', 'main-content'));
      assert(main.includes('Whose work') && (main.includes('Our founder’s earlier engineering work') || main.includes(`${site.name} project`)), `${file}: case study must say whose work it describes`);
    }
    if (route === '/work/') {
      const list = graph.find((n) => n['@type'] === 'ItemList');
      const studyRoutes = [...routes].filter((path) => path.startsWith('/work/') && path !== '/work/');
      assert(list && list.itemListElement.length === studyRoutes.length, 'The Work page must list every case study in its ItemList');
      for (const path of studyRoutes) assert(nodes.some((node) => node.tagName === 'a' && attr(node, 'href') === path), `The Work page has no card for ${path}`);
    }
    // FAQ schema must mirror the visible <details> questions exactly
    const details = all('details').filter((d) => d.childNodes.some((c) => c.tagName === 'summary'));
    const faqNode = graph.find((n) => n['@type'] === 'FAQPage') ?? (Array.isArray(webpage.mainEntity) ? { mainEntity: webpage.mainEntity } : null);
    if (details.length) {
      assert(faqNode, `${file}: page has ${details.length} FAQ items but no FAQPage schema`);
      assert.equal(faqNode.mainEntity.length, details.length, `${file}: FAQ schema count differs from visible questions`);
      const visible = details.map((d) => textContent(d.childNodes.find((c) => c.tagName === 'summary')).replace(/\s+/g, ' ').trim());
      assert.deepEqual(faqNode.mainEntity.map((q) => q.name), visible, `${file}: FAQ schema questions differ from visible questions`);
      faqCount += details.length;
    }
  }

  // Registry and AI text mirror the page
  assert(registry[route], `${file}: missing from content/page-dates.json`);
  assert(llmsFull.includes(`URL: ${url}\n`), `${file}: missing from llms-full.txt`);

  // Accessibility and hygiene
  const ids = nodes.map((node) => attr(node, 'id')).filter(Boolean);
  assert.equal(ids.length, new Set(ids).size, `${file}: duplicate element IDs (${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')})`);
  for (const img of all('img')) assert(attr(img, 'alt') !== undefined, `${file}: <img> without alt (${attr(img, 'src')})`);
  for (const link of all('a')) if (attr(link, 'target') === '_blank') assert(/noopener/.test(attr(link, 'rel') ?? ''), `${file}: target=_blank without rel=noopener (${attr(link, 'href')})`);
  assert(!html.includes('cdn.tailwindcss.com'), `${file}: runtime CSS compiler remains`);
  assert(!/\bclass="[^"]*\b(bg-slate|text-cyan|rounded-3xl|edge-card|glass)\b/.test(html), `${file}: legacy design-system classes remain`);

  // Responsive image candidates resolve (srcset is not covered by the href/src check below)
  for (const node of nodes.filter((item) => attr(item, 'srcset'))) {
    for (const candidate of attr(node, 'srcset').split(',').map((part) => part.trim().split(/\s+/)[0])) {
      assert(candidate.startsWith('/') && await exists(candidate.slice(1)), `${file}: srcset image missing (${candidate})`);
    }
  }

  // Internal references resolve
  for (const node of nodes.filter((item) => ['a', 'script', 'link', 'img', 'source'].includes(item.tagName))) {
    const href = attr(node, 'href') || attr(node, 'src');
    if (!href || href.startsWith('#')) continue;
    const target = new URL(href, url);
    if (target.origin !== origin) continue;
    const pathname = decodeURIComponent(target.pathname);
    const local = pathname === '/' ? 'index.html' : pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
    assert(await exists(local), `${file}: broken internal reference ${href}`);
    if (target.hash && pathname === route) assert(ids.includes(decodeURIComponent(target.hash.slice(1))), `${file}: missing anchor ${href}`);
    if (node.tagName === 'a') assert(!pathname.endsWith('.html'), `${file}: legacy .html URL in a link (${href})`);
    linkCount++;
  }
}

// Sitemap, registry, robots, llms
const sitemap = await readFile('sitemap.xml', 'utf8');
const sitemapEntries = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)];
assert.deepEqual(new Set(sitemapEntries.map((m) => new URL(m[1]).pathname)), routes, 'Sitemap does not match public HTML pages');
assert.equal(sitemapEntries.length, routes.size, 'Duplicate sitemap URL');
for (const [, loc, lastmod] of sitemapEntries) assert.equal(lastmod, registry[new URL(loc).pathname].modified, `Sitemap lastmod differs from registry for ${loc}`);
assert.deepEqual(new Set(Object.keys(registry)), routes, 'content/page-dates.json has routes that do not exist');
// Atom feed of the guides: one entry per article, with the registry's dates, linked from every page.
{
  const feed = await readFile('insights/feed.xml', 'utf8');
  const entries = [...feed.matchAll(/<entry>[\s\S]*?<id>([^<]+)<\/id>\s*<published>([^<]+)<\/published>\s*<updated>([^<]+)<\/updated>[\s\S]*?<\/entry>/g)];
  const articleRoutes = [...routes].filter((route) => route.startsWith('/insights/') && route !== '/insights/');
  assert.deepEqual(new Set(entries.map((m) => new URL(m[1]).pathname)), new Set(articleRoutes), 'insights/feed.xml must list every article exactly');
  assert.equal(entries.length, articleRoutes.length, 'Duplicate entry in insights/feed.xml');
  for (const [, id, published, updated] of entries) {
    const dates = registry[new URL(id).pathname];
    assert.equal(published, `${dates.published}T00:00:00Z`, `Feed published date differs from registry for ${id}`);
    assert.equal(updated, `${dates.modified}T00:00:00Z`, `Feed updated date differs from registry for ${id}`);
  }
  assert(feed.includes(`<link href="${origin}/insights/feed.xml" rel="self"`), 'insights/feed.xml must name its own address');
  for (const file of files) assert((await readFile(file, 'utf8')).includes(`type="application/atom+xml" title="${site.name} insights" href="${origin}/insights/feed.xml"`), `${file}: link to the insights feed missing`);
}
const robots = await readFile('robots.txt', 'utf8');
assert(robots.includes(`Sitemap: ${origin}/sitemap.xml`), 'robots.txt must reference the sitemap');
for (const bot of ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Googlebot', 'bingbot']) assert(robots.includes(bot), `robots.txt should explicitly welcome ${bot}`);
for (const route of routes) if (!route.startsWith('/insights/') || route === '/insights/') assert(llms.includes(origin + route), `llms.txt should link to ${route}`);
// US website basics: a privacy policy, website terms and an accessibility statement, each linked from every footer.
for (const item of site.legalLinks) assert(routes.has(item.href), `Missing legal page ${item.href}`);
const privacy = await readFile('privacy/index.html', 'utf8');
for (const phrase of ['Global Privacy Control', 'Do Not Track', 'do not sell personal information', 'Children', 'Changes to this policy', 'Last updated:']) {
  assert(privacy.includes(phrase), `Privacy Policy must cover "${phrase}"`);
}
// Retired routes: each redirect stub points at a live page, is noindex and carries a canonical to its target.
for (const [from, to] of Object.entries(redirects)) {
  const stub = await readFile(from.slice(1) + 'index.html', 'utf8');
  assert(!routes.has(from), `${from} is both a page and a redirect`);
  assert(routes.has(to.split('#')[0]), `${from} redirects to a missing page ${to}`);
  assert(stub.includes(`http-equiv="refresh" content="0; url=${to}"`) && stub.includes(`<link rel="canonical" href="${origin}${to}">`) && stub.includes('noindex'), `${from}: redirect stub is incomplete`);
  assert(!sitemap.includes(`${origin}${from}<`), `${from}: redirect must not be in the sitemap`);
}
// The legal entity is disclosed once on the company page, exactly as content/site.json spells it.
assert((await readFile('about/index.html', 'utf8')).includes(site.legalEntity.name.replace(/&/g, '&amp;')), 'The About page must name the legal entity');
for (const [name, text] of [['llms.txt', llms], ['llms-full.txt', llmsFull]]) {
  assert(text.startsWith(`# ${site.name}`), `${name} must open with the company name`);
  assert(text.includes(legal), `${name} must state the legal entity exactly as content/site.json does`);
  for (const office of site.offices) assert(text.includes(office.locality), `${name} must name the ${office.name}`);
  for (const office of site.offices.filter((o) => o.telephone)) assert(text.includes(office.telephoneDisplay), `${name} must give the ${office.name} phone`);
  assert(text.includes(contractingParty(site)), `${name} must state the contracting party`);
  assert(!/coming soon/i.test(text), `${name}: stale "coming soon" wording about the USA company`);
}
const manifest = JSON.parse(await readFile('site.webmanifest', 'utf8'));
assert.equal(manifest.name, site.name, 'site.webmanifest name must be the company name');
assert.equal(manifest.short_name, site.shortName, 'site.webmanifest short_name must be the short brand');
for (const icon of manifest.icons) assert(await exists(icon.src.slice(1)), `manifest icon missing: ${icon.src}`);
assert(await exists('404.html'), '404.html must exist');
const notFound = await readFile('404.html', 'utf8');
checkAssetVersions(walk(parse(notFound)), '404.html');
assert(notFound.includes('noindex'), '404.html must be noindex');
// Old .html addresses from the pre-2026 site are forwarded by the 404 page (GitHub Pages cannot redirect them and a
// root-level stub would shadow the clean route). Its list must match the public pages and the retired routes exactly.
{
  const forwarder = notFound.match(/var routes=(\[[^\]]*\]),moved=(\{[^}]*\})/);
  assert(forwarder, '404.html must carry the old-address forwarder');
  assert.deepEqual(new Set(JSON.parse(forwarder[1])), new Set([...routes].filter((route) => route !== '/')), '404.html forwarder routes differ from the public pages');
  assert.deepEqual(JSON.parse(forwarder[2]), redirects, '404.html forwarder must know every retired route');
}
// 404.html is not covered by publicPages(), so check its own image references here (og:image, icons).
for (const ref of new Set(notFound.match(/\/images\/[A-Za-z0-9._/-]+/g) ?? [])) {
  assert(await exists(ref.slice(1)), `404.html references a missing image: ${ref}`);
}
const consulting = JSON.parse(await readFile('content/consulting.json', 'utf8'));
for (const page of consulting) {
  assert(routes.has(page.path), `Missing service page ${page.path}`);
  assert(page.questions.length >= 3, `Fewer than three buyer questions on ${page.path}`);
  assert.equal(new Set(page.relatedServiceKeys).size, 3, `Expected three distinct related services on ${page.path}`);
  for (const key of page.relatedServiceKeys) {
    assert(key !== page.key && consulting.some((p) => p.key === key && p.path.startsWith('/services/')), `Invalid related service ${key} on ${page.path}`);
  }
}
// Internal links: Google left service pages and articles linked from one or two pages
// "Discovered - currently not indexed" (Search Console, November 2026). Every service page
// and article needs links from at least three other pages' main content, not only the
// site-wide header and footer.
{
  const inbound = new Map([...routes].map((route) => [route, new Set()]));
  for (const file of files) {
    const from = routeFor(file);
    const main = (await readFile(file, 'utf8')).match(/<main[\s\S]*?<\/main>/)?.[0] ?? '';
    for (const [, href] of main.matchAll(/href="(?:https:\/\/mvtech\.solutions)?(\/[^"#?]*)/g)) {
      if (href !== from && inbound.has(href)) inbound.get(href).add(from);
    }
  }
  const weak = [...inbound].filter(([route, from]) => /^\/(services|insights|work)\/./.test(route) && from.size < 3).map(([route, from]) => `${route} (${from.size})`);
  assert(weak.length === 0, `Pages linked from fewer than three other pages' content: ${weak.join(', ')}`);
}
const contact = await readFile('contact/index.html', 'utf8');
assert(contact.includes('id="book-call"'), 'Booking links need a contact-page destination');
const indexNow = (await readFile('.github/workflows/indexnow.yml', 'utf8')).match(/INDEXNOW_KEY:\s*([a-f0-9]{32})/);
assert(indexNow && await exists(`${indexNow[1]}.txt`), 'IndexNow key file must exist at the site root and match the workflow');
// The brand kit's "-hosted" email signatures load their images from https://mvtech.solutions/brand/email/.
// Signatures already pasted into people's mail clients break if any of these files disappears.
for (const name of ['mvtech-signature-logo-light@2x.png', 'mvtech-signature-logo-light-on-white@2x.png', 'mvtech-signature-monogram-light.png',
  'mvtech-signature-monogram-light@2x.png', 'mvtech-icon-mail-teal-ink-32.png', 'mvtech-icon-phone-teal-ink-32.png',
  'mvtech-icon-globe-teal-ink-32.png', 'mvtech-icon-calendar-teal-ink-32.png', 'mvtech-icon-linkedin-teal-ink-32.png']) {
  assert(await exists(`brand/email/${name}`), `Email signature image brand/email/${name} is missing; hosted signatures load it from the live site`);
}

for (const warning of warnings) console.warn('WARN', warning);
console.log(`PASS: ${files.length} pages, ${schemaCount} JSON-LD graphs, ${faqCount} FAQ items with matching schema, ${linkCount} internal references. Metadata, structured data, sitemap dates, registry, robots, llms.txt and manifest verified.`);
