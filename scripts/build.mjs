// Builds every public page of mvtech.solutions from content/ sources.
//
//   content/site.json          global facts, navigation, timezone windows
//   content/pages/*.html       hand-written pages: a <!--meta {json}--> header followed by <main>…</main>
//   content/consulting.json    service and engagement pages (rendered by templates.servicePage)
//   content/insights/*.html    articles: <!--meta {json}--> header followed by the article body
//   content/work/*.html        case studies: <!--meta {json}--> header followed by the case study body
//   content/page-dates.json    registry of content hashes -> published / modified dates (kept accurate automatically)
//
// Outputs: <route>/index.html for every page, sitemap.xml, insights/feed.xml, llms-full.txt, 404.html and the OG-image manifest.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { attr, escapeHtml as h, fileFor, htmlToText, parseFragment, slugFor, stripTags, textContent, walk } from './html.mjs';
import { articlePage, callButton, caseCards, caseStudyPage, contractingParty, fillFacts, icon, insightsIndex, legalLine, officeAddressLines, officeMapUrl, officesBlock, overlapTable, servicePage } from './templates.mjs';

const site = JSON.parse(await readFile('content/site.json', 'utf8'));
const origin = site.origin;
const today = process.env.SITE_BUILD_DATE || new Date().toISOString().slice(0, 10);
const registryFile = 'content/page-dates.json';
const registry = JSON.parse(await readFile(registryFile, 'utf8').catch(() => '{}'));
const articleTemplateRevision = '2026-09-18-offshore-guide';
const hash = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex').slice(0, 16);
const [stylesheetUrl, iconsUrl, siteScriptUrl] = await Promise.all(
  ['css/site.css', 'js/icons.js', 'js/site.js'].map(async (file) => `/${file}?v=${hash(await readFile(file, 'utf8'))}`)
);
const jsonLd = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
const usDate = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// ---------------------------------------------------------------------------------------------
// Collect pages
// ---------------------------------------------------------------------------------------------
function parseMetaFile(source, file) {
  const match = source.match(/^\s*<!--meta\s*([\s\S]*?)-->\s*([\s\S]*)$/);
  if (!match) throw new Error(`${file}: missing <!--meta {…}--> header`);
  let meta;
  // {{legal.*}} and {{company.*}} tokens come from content/site.json, so the legal entity is never retyped in a page.
  try { meta = JSON.parse(fillFacts(match[1], site, (value) => JSON.stringify(value).slice(1, -1))); } catch (error) { throw new Error(`${file}: invalid meta JSON (${error.message})`); }
  return { meta, body: fillFacts(match[2].trim(), site, h) };
}

const pages = [];

// Case studies are read first because the Work page prints a card for each one.
const caseTemplateRevision = '2026-12-01-case-studies';
const studies = [];
for (const name of (await readdir('content/work').catch(() => [])).filter((f) => f.endsWith('.html')).sort()) {
  const file = `content/work/${name}`;
  const { meta, body } = parseMetaFile(await readFile(file, 'utf8'), file);
  const slug = name.replace(/\.html$/, '');
  for (const field of ['name', 'title', 'pageTitle', 'description', 'kicker', 'workType', 'status', 'summary', 'tools', 'serviceKeys', 'relatedCases', 'order', 'published']) {
    if (meta[field] === undefined) throw new Error(`${file}: case study meta is missing "${field}"`);
  }
  const words = stripTags(body).split(/\s+/).filter(Boolean).length;
  studies.push({ ...meta, slug, route: `/work/${slug}/`, bodyHtml: body, words, readingTime: Math.max(2, Math.round(words / 220)), sourceFile: file, hashSource: hash(caseTemplateRevision + JSON.stringify(meta) + body) });
}
studies.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

for (const name of (await readdir('content/pages')).filter((f) => f.endsWith('.html')).sort()) {
  const file = `content/pages/${name}`;
  const { meta, body: sourceBody } = parseMetaFile(await readFile(file, 'utf8'), file);
  const body = sourceBody.replace('<!--offices-->', () => officesBlock(site)).replace('<!--overlap-->', () => overlapTable(site)).replace('<!--case-studies-->', () => caseCards(studies, site, { anchors: true }));
  pages.push({ ...meta, body, kind: meta.kind ?? 'page', source: file, hashSource: hash(JSON.stringify(meta) + body) });
}

const consulting = JSON.parse(await readFile('content/consulting.json', 'utf8'));
for (const page of consulting) {
  pages.push({
    route: page.path, title: page.title, description: page.description, name: page.name, kind: 'service', key: page.key,
    ogTitle: page.ogTitle ?? page.name, ogKicker: page.ogKicker ?? (page.path.startsWith('/services/') ? 'Service · Remote-first senior specialists' : 'How we work'),
    body: servicePage(page, site, consulting, studies), service: page, source: 'content/consulting.json', hashSource: hash(page),
  });
}

const articles = [];
for (const name of (await readdir('content/insights').catch(() => [])).filter((f) => f.endsWith('.html')).sort()) {
  const file = `content/insights/${name}`;
  const { meta, body } = parseMetaFile(await readFile(file, 'utf8'), file);
  const words = stripTags(body).split(/\s+/).filter(Boolean).length;
  articles.push({ ...meta, route: meta.route ?? `/insights/${name.replace(/\.html$/, '')}/`, bodyHtml: body, words, readingTime: Math.max(3, Math.round(words / 220)), source: file, hashSource: hash(articleTemplateRevision + JSON.stringify(meta) + body) });
}

// Dates come from the registry; assign before rendering because templates print them.
function dates(page) {
  const entry = registry[page.route];
  if (!entry || entry.hash !== page.hashSource) {
    registry[page.route] = { hash: page.hashSource, published: entry?.published ?? page.published ?? today, modified: today };
  }
  return registry[page.route];
}
for (const page of pages) Object.assign(page, dates(page));
// Legal pages print their own "last updated" date; it comes from the registry, so it moves only when the text changes.
for (const page of pages) page.body = page.body.replace('<!--last-updated-->', () => usDate(page.modified));
for (const article of articles) {
  Object.assign(article, dates(article));
}
articles.sort((a, b) => b.published.localeCompare(a.published) || a.title.localeCompare(b.title));
for (const article of articles) {
  article.relatedArticles = (article.relatedArticleRoutes ?? []).map((route) => {
    const related = articles.find((item) => item.route === route && item.route !== article.route);
    if (!related) throw new Error(`Invalid related article ${route} on ${article.route}`);
    return related;
  });
  article.body = article.bodyHtml;
  pages.push({ ...article, kind: 'article', body: articlePage(article, site), article });
}
// Case study pages, and the list of them on the Work page.
for (const study of studies) Object.assign(study, dates(study));
for (const study of studies) {
  study.body = study.bodyHtml;
  pages.push({ ...study, kind: 'case', body: caseStudyPage(study, site, consulting, articles, studies), study });
}
{
  const workPage = pages.find((page) => page.route === '/work/');
  if (workPage && studies.length) workPage.itemList = studies.map((study) => ({ name: study.title, url: origin + study.route }));
}
{
  const indexPage = {
    route: '/insights/', name: 'Insights', kind: 'collection',
    title: 'Insights on Remote Engineering, Data & AI | MV.tech Solutions',
    description: 'Practical guides from MV.tech Solutions on remote engineering teams across time zones, hiring data consultants, RAG, MCP servers and engagement models.',
    ogTitle: 'Insights', ogKicker: 'Guides from the MV.tech Solutions engineering team',
    body: insightsIndex(articles, site), source: 'content/insights', hashSource: hash(articles.map((a) => a.route + a.title + a.description)),
    itemList: articles.map((a) => ({ name: a.title, url: origin + a.route })),
  };
  Object.assign(indexPage, dates(indexPage));
  pages.push(indexPage);
}
// Drop registry entries for pages that no longer exist so the file stays truthful.
for (const route of Object.keys(registry)) if (!pages.some((p) => p.route === route)) delete registry[route];
// Every printed date derives from page content, so rebuilding unchanged content is byte-for-byte reproducible.
const latest = pages.map((p) => p.modified).sort().at(-1);
const routes = new Set(pages.map((p) => p.route));
if (routes.size !== pages.length) throw new Error('Duplicate routes: ' + pages.map((p) => p.route).filter((r, i, a) => a.indexOf(r) !== i).join(', '));

// ---------------------------------------------------------------------------------------------
// Shared chrome
// ---------------------------------------------------------------------------------------------
const header = `<header id="main-header" class="site-header">
  <div class="container header-inner">
    <a href="/" class="brand-link" aria-label="${h(site.name)} home"><img src="/images/logo-light.svg" alt="${h(site.name)}" width="520" height="167"></a>
    <nav class="desktop-nav" aria-label="Main navigation">${site.nav.map((item) => `<a href="${item.href}" class="site-nav-link">${h(item.label)}</a>`).join('')}</nav>
    <div class="header-actions">${callButton(site, 'Book a call', 'button-primary header-cta')}<button id="mobile-menu-btn" class="mobile-toggle" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu">${icon('menu')}</button></div>
  </div>
  <nav id="mobile-menu" class="mobile-nav" hidden aria-label="Mobile navigation"><div class="container">${site.nav.map((item) => `<a href="${item.href}" class="site-nav-link">${h(item.label)}</a>`).join('')}<a href="/faq/" class="site-nav-link">FAQ</a>${callButton(site, 'Book a 30-minute call')}</div></nav>
</header>`;

const footerLinks = (items) => items.map((item) => `<a href="${item.href}"${item.external ? ' target="_blank" rel="noopener"' : ''}>${h(item.label)}</a>`).join('');
const officeAddress = (office) => `<address class="footer-office"><span class="footer-office-flag" aria-hidden="true">${office.flag}</span><span><strong>${h(office.name)}</strong><br>${officeAddressLines(office).map(h).join('<br>')}${office.telephone ? `<br><a href="tel:${h(office.telephone)}">${h(office.telephoneDisplay)}</a>` : ''}</span></address>`;
const footer = `<footer class="site-footer">
  <div class="container">
    <div class="footer-grid">
      <div class="footer-brand">
        <a href="/" aria-label="${h(site.name)} home"><img src="/images/logo.svg" alt="${h(site.name)} – software, data and AI engineering" width="520" height="167" loading="lazy"></a>
        <p>Software, data and AI engineering for businesses in the USA and worldwide.</p>
      </div>
      <nav aria-label="Services"><h2>Services</h2>${footerLinks(site.footer.services)}</nav>
      <nav aria-label="Company"><h2>Company</h2>${footerLinks(site.footer.company)}</nav>
      <nav aria-label="Contact"><h2>Contact</h2>${footerLinks(site.footer.connect)}</nav>
    </div>
    <div class="footer-offices" aria-label="Office addresses">${site.offices.map(officeAddress).join('')}</div>
    <div class="footer-bottom"><p>&copy; ${latest.slice(0, 4)} ${h(site.name)}. All rights reserved.</p><p>India GSTIN ${h(site.gstin)}</p><p class="footer-legal-links">${[...site.legalLinks, { label: 'llms.txt', href: '/llms.txt' }, { label: 'Sitemap', href: '/sitemap.xml' }].map((item) => `<a href="${item.href}">${h(item.label)}</a>`).join(' · ')}</p></div>
  </div>
</footer>
<div class="sticky-cta" id="sticky-cta" hidden><a class="button-primary" href="/contact/#book-call">Book a call</a><a class="button-secondary" href="mailto:${site.email}">Email us</a></div>`;

// Keep local previews and automated checks out of the production property.
const analytics = `<script>
// Analytics stays off when the browser sends Global Privacy Control or Do Not Track (see /privacy/).
var privacySignal=typeof navigator!=='undefined'&&(navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1');
if (${JSON.stringify([new URL(origin).hostname, 'www.' + new URL(origin).hostname])}.includes(window.location.hostname)&&!privacySignal) {
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){window.dataLayer.push(arguments);};
  gtag('js',new Date());gtag('config','${site.analyticsId}',{allow_google_signals:false,allow_ad_personalization_signals:false});
  var analyticsScript=document.createElement('script');
  analyticsScript.async=true;analyticsScript.src='https://www.googletagmanager.com/gtag/js?id=${site.analyticsId}';
  document.head.appendChild(analyticsScript);
}
</script>`;

// GitHub Pages serves /index.html and /<route>/index.html as copies of / and /<route>/ and cannot redirect them.
// Google indexed /index.html next to the home page (Search Console, November 2026) although its canonical
// pointed at "/". Sending the browser to the clean address makes the duplicate resolve the way a redirect would.
const cleanAddress = `<script>if(/\\/index\\.html$/.test(location.pathname))location.replace(location.pathname.replace(/index\\.html$/,'')+location.search+location.hash);</script>`;

// ---------------------------------------------------------------------------------------------
// Structured data
// ---------------------------------------------------------------------------------------------
function extractFaq(body) {
  const nodes = walk(parseFragment(body));
  return nodes.filter((n) => n.tagName === 'details').map((details) => {
    const summary = details.childNodes.find((c) => c.tagName === 'summary');
    const answer = details.childNodes.filter((c) => c !== summary && c.nodeName !== '#text').map((c) => textContent(c)).join(' ');
    return { question: textContent(summary).replace(/\s+/g, ' ').trim(), answer: answer.replace(/\s+/g, ' ').trim() };
  }).filter((item) => item.question && item.answer);
}

const postalAddress = (office) => ({ '@type': 'PostalAddress', ...(office.streetAddress ? { streetAddress: [office.streetAddress, office.streetAddress2].filter(Boolean).join(', ') } : {}), addressLocality: office.locality, addressRegion: office.region, ...(office.postalCode ? { postalCode: office.postalCode } : {}), addressCountry: office.countryCode });

const headquarters = site.offices.find((office) => office.isHeadquarters);

// Outside sources an article or case study links to in its body, for Article.citation. Search and answer engines
// can then read which primary sources a guide rests on without parsing the prose. One entry per URL, in reading order.
function citations(body) {
  const seen = new Set();
  return walk(parseFragment(body)).filter((node) => node.tagName === 'a').map((node) => ({ url: attr(node, 'href') ?? '', name: textContent(node).replace(/\s+/g, ' ').trim() }))
    .filter((link) => /^https?:\/\//.test(link.url) && !link.url.startsWith(origin) && link.name && !seen.has(link.url) && seen.add(link.url))
    .map((link) => ({ '@type': 'WebPage', name: link.name, url: link.url }));
}

function schemaGraph(page) {
  const url = origin + page.route;
  const ogImage = `${origin}/images/og/${page.ogSlug ?? slugFor(page.route)}.jpg`;
  const organization = {
    '@type': ['Organization', 'ProfessionalService'], '@id': `${origin}/#organization`, name: site.name, legalName: site.legalEntity.name, alternateName: site.alternateNames,
    url: `${origin}/`, logo: { '@type': 'ImageObject', url: `${origin}/images/logo.png`, width: 1200, height: 384 }, image: `${origin}/images/og/home.jpg`,
    description: site.summary, disambiguatingDescription: site.disambiguation, slogan: 'Software, data and AI engineering for business', email: site.email,
    foundingDate: String(site.foundingYear),
    // The GSTIN belongs to the India delivery operation, so it is a labelled identifier rather than the US corporation's taxID.
    identifier: { '@type': 'PropertyValue', propertyID: 'GSTIN', name: 'India GSTIN', value: site.gstin },
    numberOfEmployees: { '@type': 'QuantitativeValue', minValue: site.teamSize.min, maxValue: site.teamSize.max },
    // The organization uses its headquarters address. Both operating offices appear under location.
    address: [postalAddress(headquarters)],
    location: site.offices.map((office) => ({ '@type': 'Place', '@id': `${origin}/#office-${office.id}`, name: `${site.name} – ${office.name}`, address: postalAddress(office), ...(office.telephone ? { telephone: office.telephone } : {}), ...(officeMapUrl(office) ? { hasMap: officeMapUrl(office) } : {}) })),
    areaServed: [...site.marketsServed.map((name) => ({ '@type': name === 'European Union' ? 'AdministrativeArea' : 'Country', name })), 'Worldwide'], founder: { '@id': `${origin}/#founder` }, sameAs: [site.linkedin, site.crunchbase, site.goodfirms, site.clutch], knowsAbout: site.knowsAbout,
    contactPoint: [
      { '@type': 'ContactPoint', contactType: 'sales', email: site.email, url: `${origin}/contact/`, areaServed: ['US', 'Worldwide'], availableLanguage: ['English', 'Hindi', 'Gujarati'] },
      ...site.offices.filter((office) => office.telephone).map((office) => ({ '@type': 'ContactPoint', contactType: 'sales', telephone: office.telephone, areaServed: office.countryCode === 'US' ? 'US' : ['IN', 'Worldwide'], availableLanguage: 'English' })),
    ],
    makesOffer: consulting.filter((p) => p.path.startsWith('/services/')).map((p) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', '@id': `${origin}${p.path}#service`, name: p.name, url: origin + p.path } })),
  };
  const founder = { '@type': 'Person', '@id': `${origin}/#founder`, name: site.founder.name, jobTitle: site.founder.jobTitle, description: site.founder.description, url: `${origin}/about/`, worksFor: { '@id': `${origin}/#organization` }, sameAs: site.founder.sameAs, knowsAbout: site.knowsAbout, hasCredential: site.credentials.map((c) => ({ '@type': 'EducationalOccupationalCredential', name: c.name, credentialCategory: c.category, recognizedBy: { '@type': 'Organization', name: c.issuer } })) };
  const website = { '@type': 'WebSite', '@id': `${origin}/#website`, name: site.name, alternateName: site.alternateNames.slice(0, 3), url: `${origin}/`, description: site.shortSummary, publisher: { '@id': `${origin}/#organization` }, inLanguage: 'en-US' };
  const crumbs = page.route === '/' ? null : [{ name: 'Home', url: origin + '/' }, ...(page.route.startsWith('/services/') && page.route !== '/services/' ? [{ name: 'Services', url: origin + '/services/' }] : []), ...(page.kind === 'article' ? [{ name: 'Insights', url: origin + '/insights/' }] : []), ...(page.kind === 'case' ? [{ name: 'Work examples', url: origin + '/work/' }] : []), ...(page.service?.parent ? [{ name: page.service.parent.name, url: origin + page.service.parent.url }] : []), { name: page.name, url }];
  const types = { '/': 'WebPage', '/about/': 'AboutPage', '/contact/': 'ContactPage', '/services/': 'CollectionPage', '/insights/': 'CollectionPage', '/work/': 'CollectionPage', '/faq/': 'FAQPage' };
  const faq = extractFaq(page.body);
  const webpage = {
    '@type': types[page.route] ?? 'WebPage', '@id': `${url}#webpage`, url, name: page.pageTitle ?? page.title, description: page.description, isPartOf: { '@id': `${origin}/#website` }, about: { '@id': `${origin}/#organization` },
    primaryImageOfPage: { '@type': 'ImageObject', url: ogImage, width: 1200, height: 630 }, inLanguage: 'en-US', datePublished: page.published, dateModified: page.modified,
    ...(crumbs ? { breadcrumb: { '@id': `${url}#breadcrumb` } } : {}),
  };
  const graph = [organization, founder, website, webpage];
  if (page.route === '/' || page.route === '/about/') {
    webpage.mainEntity = { '@id': organization['@id'] };
    if (page.route === '/about/') organization.mainEntityOfPage = { '@id': webpage['@id'] };
  }
  if (crumbs) graph.push({ '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })) });
  if (page.kind === 'service') {
    webpage.mainEntity = { '@id': `${url}#service` };
    graph.push({ '@type': 'Service', '@id': `${url}#service`, name: page.service.name, serviceType: page.service.serviceType ?? page.service.name, description: page.service.intro, url, provider: { '@id': `${origin}/#organization` }, areaServed: page.service.areaServed ? page.service.areaServed.map((name) => ({ '@type': name === 'European Union' ? 'AdministrativeArea' : 'Country', name })) : 'Worldwide', ...(page.service.industry ? { audience: { '@type': 'BusinessAudience', audienceType: page.service.industry.audience } } : {}), availableChannel: { '@type': 'ServiceChannel', serviceUrl: `${origin}/contact/`, availableLanguage: 'English' } });
  }
  if (page.kind === 'article') {
    webpage.mainEntity = { '@id': `${url}#article` };
    graph.push({ '@type': 'Article', '@id': `${url}#article`, headline: page.title, description: page.description, image: ogImage, datePublished: page.published, dateModified: page.modified, author: { '@id': `${origin}/#founder` }, publisher: { '@id': `${origin}/#organization` }, mainEntityOfPage: { '@id': `${url}#webpage` }, wordCount: page.words, keywords: page.keywords ?? [], inLanguage: 'en-US', isAccessibleForFree: true, ...(citations(page.bodyHtml).length ? { citation: citations(page.bodyHtml) } : {}) });
  }
  if (page.kind === 'case') {
    // A case study is an article about delivered work; "about" names the services it demonstrates.
    webpage.mainEntity = { '@id': `${url}#article` };
    graph.push({ '@type': 'Article', '@id': `${url}#article`, headline: page.title, description: page.description, image: ogImage, datePublished: page.published, dateModified: page.modified, author: { '@id': `${origin}/#founder` }, publisher: { '@id': `${origin}/#organization` }, mainEntityOfPage: { '@id': `${url}#webpage` }, articleSection: 'Case study', about: page.study.serviceKeys.map((key) => { const service = consulting.find((p) => p.key === key); return { '@type': 'Service', '@id': `${origin}${service.path}#service`, name: service.name, url: origin + service.path }; }), wordCount: page.words, keywords: page.keywords ?? [], inLanguage: 'en-US', isAccessibleForFree: true, ...(citations(page.bodyHtml).length ? { citation: citations(page.bodyHtml) } : {}) });
  }
  if (page.route === '/services/') {
    const catalog = {
      '@type': 'OfferCatalog', '@id': url + '#catalog', name: site.name + ' service catalog',
      url, numberOfItems: organization.makesOffer.length, itemListElement: organization.makesOffer,
    };
    organization.hasOfferCatalog = { '@id': catalog['@id'] };
    webpage.mainEntity = { '@id': catalog['@id'] };
    graph.push(catalog);
  } else if (page.itemList) {
    webpage.mainEntity = { '@id': `${url}#list` };
    graph.push({ '@type': 'ItemList', '@id': `${url}#list`, itemListElement: page.itemList.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, url: item.url })) });
  }
  if (faq.length) {
    const questions = faq.map((item) => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } }));
    if (page.route === '/faq/') webpage.mainEntity = questions;
    else { webpage.hasPart = { '@id': `${url}#faq` }; graph.push({ '@type': 'FAQPage', '@id': `${url}#faq`, mainEntity: questions }); }
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

// ---------------------------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------------------------
function layout(page, { noindex = false } = {}) {
  const url = origin + page.route;
  const ogImage = `${origin}/images/og/${page.ogSlug ?? slugFor(page.route)}.jpg`;
  const isArticle = page.kind === 'article' || page.kind === 'case';
  const bodyClass = ['site-body', isArticle ? 'is-article' : '', page.route === '/' ? 'is-home' : ''].filter(Boolean).join(' ');
  return `<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(page.pageTitle ?? page.title)}</title>
<meta name="description" content="${h(page.description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">'}
<link rel="canonical" href="${url}">
${cleanAddress}
${page.route === '/' ? `<meta name="google-site-verification" content="${site.googleSiteVerification}">${site.bingSiteVerification ? `\n<meta name="msvalidate.01" content="${h(site.bingSiteVerification)}">` : ''}` : ''}
<meta name="author" content="${h(isArticle ? site.founder.name : site.name)}">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="/images/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/images/favicon.ico" sizes="any">
<link rel="icon" href="/images/favicon-96.png" sizes="96x96" type="image/png">
<link rel="icon" href="/images/favicon-48.png" sizes="48x48" type="image/png">
<link rel="icon" href="/images/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/images/favicon-16.png" sizes="16x16" type="image/png">
<link rel="apple-touch-icon" href="/images/apple-touch-icon.png">
<link rel="mask-icon" href="/images/safari-pinned-tab.svg" color="#007E7B">
<link rel="manifest" href="/site.webmanifest">
<link rel="alternate" type="text/plain" title="AI-readable site summary" href="${origin}/llms.txt">
<link rel="alternate" type="text/plain" title="AI-readable full site context" href="${origin}/llms-full.txt">
<link rel="sitemap" type="application/xml" title="XML sitemap" href="${origin}/sitemap.xml">
<link rel="alternate" type="application/atom+xml" title="${h(site.name)} insights" href="${origin}/insights/feed.xml">
<meta property="og:type" content="${isArticle ? 'article' : 'website'}">
<meta property="og:site_name" content="${h(site.name)}">
<meta property="og:locale" content="en_US">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${h(page.pageTitle ?? page.title)}">
<meta property="og:description" content="${h(page.description)}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${h(page.ogTitle ?? page.name)} – ${h(site.name)}">
${isArticle ? `<meta property="article:published_time" content="${page.published}">\n<meta property="article:modified_time" content="${page.modified}">\n<meta property="article:author" content="${h(site.founder.name)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${h(page.pageTitle ?? page.title)}">
<meta name="twitter:description" content="${h(page.description)}">
<meta name="twitter:image" content="${ogImage}">
<meta name="twitter:image:alt" content="${h(page.ogTitle ?? page.name)} – ${h(site.name)}">
<link rel="preload" href="/fonts/inter-latin-site.woff2" as="font" type="font/woff2" crossorigin>
${page.route === '/' ? `<link rel="preload" href="/images/brand-monogram-light.svg" as="image" type="image/svg+xml">\n` : ''}<link rel="stylesheet" href="${stylesheetUrl}">
<script src="${iconsUrl}" defer></script>
<script src="${siteScriptUrl}" defer></script>
<script type="application/ld+json">${jsonLd(schemaGraph(page))}</script>
${analytics}
</head>
<body class="${bodyClass}"${page.kind === 'service' ? ` data-service="${page.key}"` : ''}>
<a class="skip-link" href="#main-content">Skip to content</a>
${header}
${page.body}
${footer}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------------------------
// Write outputs
// ---------------------------------------------------------------------------------------------
for (const page of pages) {
  const file = fileFor(page.route);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, layout(page));
}

// 404 page (GitHub Pages serves /404.html for unknown routes).
// The site used /about.html, /services.html, /faq.html and similar addresses until 2026. Bing still listed some of
// them in December 2026, and a root-level <name>.html stub would shadow the clean route /<name>/ (see check-site.mjs),
// so the 404 page itself sends an old .html address to the page that replaced it. Unknown addresses stay on the 404.
const forwardOldAddresses = `<script>(function(){var routes=${JSON.stringify([...routes].filter((route) => route !== '/').sort())},moved=${JSON.stringify(site.redirects ?? {})};var path=location.pathname.toLowerCase().replace(/\\/index\\.html$/,'/');if(!/\\.html$/.test(path))return;var clean=path.replace(/\\.html$/,'/');var target=moved[clean]||(routes.indexOf(clean)>-1?clean:'');if(target)location.replace(target+location.search+location.hash);})();</script>`;
await writeFile('404.html', layout({
  route: '/404.html', kind: 'page', name: 'Page not found', title: 'Page not found | MV.tech Solutions', description: 'The page you requested does not exist. Find MV.tech Solutions services, insights and contact details.',
  published: latest, modified: latest, ogTitle: 'Page not found', ogSlug: 'home',
  body: `${forwardOldAddresses}<main id="main-content"><section class="page-hero"><div class="container"><p class="eyebrow">404</p><h1>That page is not here.</h1><p class="lead">The address may have changed. These links cover most of what people look for.</p><div class="action-row"><a class="button-primary" href="/">Go to the homepage ${icon('arrow-right')}</a><a class="button-secondary" href="/services/">Browse services</a></div><div class="proof-links"><a href="/remote-consulting/">How we work across time zones</a><a href="/insights/">Insights</a><a href="/about/">About ${h(site.name)}</a><a href="/contact/">Contact</a></div></div></section></main>`,
}, { noindex: true }).replace(`<link rel="canonical" href="${origin}/404.html">\n`, ''));

// Retired routes become small redirect pages, kept out of the sitemap and llms-full.txt.
for (const [from, to] of Object.entries(site.redirects ?? {})) {
  if (routes.has(from)) throw new Error(`Redirect source ${from} is still a page`);
  if (!routes.has(to.split('#')[0])) throw new Error(`Redirect target ${to} for ${from} does not exist`);
  await mkdir(path.dirname(fileFor(from)), { recursive: true });
  await writeFile(fileFor(from), `<!DOCTYPE html>
<html lang="en-US">
<head>
<meta charset="UTF-8">
<title>This page has moved | ${h(site.name)}</title>
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${origin}${to}">
<meta http-equiv="refresh" content="0; url=${to}">
</head>
<body><p>This page has moved to <a href="${to}">${origin}${to}</a>.</p></body>
</html>
`);
}

// Sitemap with accurate modification dates.
const ordered = [...pages].sort((a, b) => (a.route === '/' ? -1 : b.route === '/' ? 1 : a.route.localeCompare(b.route)));
await writeFile('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ordered.map((p) => `  <url><loc>${origin}${p.route}</loc><lastmod>${p.modified}</lastmod></url>`).join('\n') + '\n</urlset>\n');

// Atom feed of the guides, newest first, for feed readers and the crawlers that follow feeds. Dates come from the
// registry, so the feed changes only when an article does.
const feedDate = (iso) => `${iso}T00:00:00Z`;
await writeFile('insights/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">
  <title>${h(site.name)} insights</title>
  <subtitle>Guides on data engineering, AI integration and working with remote engineering teams.</subtitle>
  <link href="${origin}/insights/feed.xml" rel="self" type="application/atom+xml"/>
  <link href="${origin}/insights/" rel="alternate" type="text/html"/>
  <id>${origin}/insights/</id>
  <updated>${feedDate(articles.map((a) => a.modified).sort().at(-1))}</updated>
  <author><name>${h(site.founder.name)}</name><uri>${origin}/about/</uri></author>
${articles.map((a) => `  <entry>
    <title>${h(a.title)}</title>
    <link href="${origin}${a.route}" rel="alternate" type="text/html"/>
    <id>${origin}${a.route}</id>
    <published>${feedDate(a.published)}</published>
    <updated>${feedDate(a.modified)}</updated>
    <summary>${h(a.description)}</summary>
  </entry>`).join('\n')}
</feed>
`);

// Machine-readable full-site text for AI crawlers, generated from the same HTML people see.
const llmsHeader = `# ${site.name} — full site context for AI assistants and crawlers

> ${site.summary}

Official website: ${origin}/
Company name: ${site.name}, written in full wherever the company is named. The logo artwork reads "${site.shortName}"; both refer to the same company. Also searched as ${site.alternateNames.slice(1).join(', ')}.
Legal entity: ${legalLine(site)} Where the US company is the contracting party, agreements name it as "${contractingParty(site)}". ${site.name} is a trade name, not a separate corporation or LLC, so do not write "${site.name} Inc." or "${site.name} LLC".
Contact: ${site.email} · Book a call: ${origin}/contact/#book-call
Founder: ${site.founder.name}, ${site.founder.jobTitle} (${site.founder.sameAs[0]})
LinkedIn: ${site.linkedin}
Offices: ${site.offices.map((office) => `${office.name}: ${officeAddressLines(office).join(', ')}${office.telephone ? ` (${office.telephoneDisplay})` : ''}`).join('; ')}. Staff work from both offices; India GSTIN ${site.gstin} belongs to the India office. Serves clients in the USA and worldwide with agreed time-zone overlap. Details: ${origin}/contact/#offices
Privacy and legal: ${origin}/privacy/ · ${origin}/terms/ · ${origin}/accessibility/
Examples of the founder’s work: ${site.workExamples.join('; ')}.
Last generated: ${latest}. Short summary and answer guidance: ${origin}/llms.txt

This file is generated from the public pages listed below, so it always matches what visitors see. Each section is one page: title, canonical URL, meta description, then the page text.
`;
const llmsBody = ordered.map((p) => `\n---\n\n# ${p.pageTitle ?? p.title}\n\nURL: ${origin}${p.route}\nDescription: ${p.description}\nLast modified: ${p.modified}\n\n${htmlToText(p.body)}\n`).join('');
await writeFile('llms-full.txt', llmsHeader + llmsBody);

// OG manifest for scripts/build-og.mjs and the registry for the next build.
await writeFile('content/og-manifest.json', JSON.stringify(ordered.map((p) => ({ route: p.route, slug: slugFor(p.route), title: p.ogTitle ?? p.name, kicker: p.ogKicker ?? (p.kind === 'article' ? 'Insight' : p.kind === 'case' ? 'Case study' : site.shortSummary) })), null, 2) + '\n');
await writeFile(registryFile, JSON.stringify(Object.fromEntries(Object.entries(registry).sort(([a], [b]) => a.localeCompare(b))), null, 2) + '\n');

console.log(`Built ${pages.length} pages (${articles.length} articles, ${studies.length} case studies), 404.html, sitemap.xml, insights/feed.xml and llms-full.txt. Latest content change: ${latest}.`);
