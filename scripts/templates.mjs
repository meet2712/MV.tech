// Shared HTML fragments and page templates. Everything here is plain string templating;
// escape user-facing text with h() when it comes from JSON.
import { escapeHtml as h } from './html.mjs';

export const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;

/**
 * Company-name facts, all derived from content/site.json so the legal entity is spelled in exactly one place.
 * site.name is the company name and is written in full everywhere. site.shortName is only what the logo artwork reads.
 * site.legalEntity is the corporation behind the name; it is shown only where a legal party is needed.
 */
export const legalLine = (site) => `${site.name} is a registered assumed name (DBA) of ${site.legalEntity.name}, a ${site.legalEntity.form}.`;
export const contractingParty = (site) => `${site.legalEntity.name}, doing business as ${site.name}`;
/** Values for the {{legal.*}} / {{company.*}} tokens allowed in page sources and llms-style text. */
export const factTokens = (site) => ({
  'company.name': site.name,
  'company.short': site.shortName,
  'profile.linkedin': site.linkedin,
  'contact.form': site.enquiryForm,
  'profile.goodfirms': site.goodfirms,
  'profile.clutch': site.clutch,
  'legal.name': site.legalEntity.name,
  'legal.form': site.legalEntity.form,
  'legal.line': legalLine(site),
  'legal.party': contractingParty(site),
});
/** Replace {{token}} placeholders. Pass an escape function for HTML bodies; omit it for plain-text metadata. */
export function fillFacts(text, site, escape = (value) => value) {
  const tokens = factTokens(site);
  return text.replace(/\{\{([a-z.]+)\}\}/g, (match, key) => {
    if (!(key in tokens)) throw new Error(`Unknown fact token ${match}`);
    return escape(tokens[key]);
  });
}

/**
 * Lower-case a service name for use mid-sentence, keeping acronyms (AI, RAG, MCP, IT) capitalised.
 * "AI Automation, RAG & MCP Development" -> "AI automation, RAG & MCP development".
 */
export function midSentence(name) {
  return name.replace(/[A-Za-z0-9]+/g, (word) => (/^[A-Z][A-Z0-9]+$/.test(word) ? word : word.toLowerCase()));
}

export function breadcrumbs(crumbs) {
  return `<nav aria-label="Breadcrumb" class="breadcrumbs"><ol>${crumbs.map((crumb, i) => i === crumbs.length - 1
    ? `<li><span aria-current="page">${h(crumb.name)}</span></li>`
    : `<li><a href="${crumb.url}">${h(crumb.name)}</a></li>`).join('')}</ol></nav>`;
}

export function callButton(site, label = 'Book a 30-minute call', cls = 'button-primary') {
  return `<a class="${cls}" href="/contact/#book-call">${h(label)} ${icon('arrow-right')}</a>`;
}

/** Postal lines for an office, US style: street, "City, ST ZIP", country. Street and ZIP appear only once supplied. */
export function officeAddressLines(office) {
  return [office.streetAddress, office.streetAddress2, `${office.locality}, ${office.region}${office.postalCode ? ' ' + office.postalCode : ''}`, office.country].filter(Boolean);
}

/** A Google Maps search link, only for an office with a street address (a city-only link would be misleading). */
export function officeMapUrl(office) {
  return office.streetAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(officeAddressLines(office).join(', '))}` : '';
}

/** The shared "Our offices" block: both offices with address, phone and email, New York first. */
export function officesBlock(site) {
  const block = site.officesBlock;
  const card = (office) => {
    const map = officeMapUrl(office);
    const contact = [
      office.telephone ? `<li>${icon('phone')}<a href="tel:${h(office.telephone)}">${h(office.telephoneDisplay)}</a></li>` : '',
      `<li>${icon('mail')}<a href="mailto:${h(site.email)}">${h(site.email)}</a></li>`,
      map ? `<li>${icon('map-pin')}<a href="${h(map)}" target="_blank" rel="noopener">Get directions</a></li>` : '',
    ].join('');
    return `<article class="location-entry" id="office-${h(office.id)}"><span class="location-flag" aria-hidden="true">${office.flag}</span><div><p class="location-status">${h(office.role)}</p><h3>${h(office.city)}</h3><address class="location-address">${officeAddressLines(office).map(h).join('<br>')}</address><ul class="location-contact">${contact}</ul></div></article>`;
  };
  return `<section class="band locations-section" id="offices" aria-labelledby="offices-heading">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">${h(block.eyebrow)}</p><h2 id="offices-heading">${h(block.heading)}</h2></div><p class="location-intro">${h(block.intro)}</p></div>
      <div class="locations-grid">${site.offices.map(card).join('')}</div>
    </div>
  </section>`;
}

export function emailLink(site, subject, fields, label = 'Email your brief', cls = 'button-secondary') {
  const body = fields.map((field) => field + ':').join('\n\n') + '\n';
  const href = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `<a class="${cls}" href="${h(href)}">${h(label)} ${icon('mail')}</a>`;
}

function founderWork(site) {
  const heading = 'From our founder’s engineering work';
  return `<div class="logo-strip" aria-label="${h(heading)}"><p class="logo-strip-label">${h(heading)}</p><ul class="logo-strip-list">${site.workExamples.map((example) => `<li>${h(example)}</li>`).join('')}</ul></div>`;
}

export function overlapTable(site, { caption = 'Typical collaboration windows by client time zone', compact = false, cities = null } = {}) {
  const rows = site.overlap.zones.filter((z) => (cities ? cities.includes(z.city) : !compact || ['New York', 'London', 'Berlin', 'Sydney'].includes(z.city)));
  return `<div class="table-wrap" tabindex="0"><table class="data-table" id="timezone-overlap"><caption>${h(caption)}</caption><thead><tr><th scope="col">Your team</th><th scope="col">Overlap in your local time</th><th scope="col">Our hours (IST, UTC+5:30)</th></tr></thead><tbody>${rows.map((z) => `<tr><th scope="row">${h(z.city)} <span class="muted">${h(z.zone)}</span></th><td>${h(z.window)}</td><td>${h(z.ist)}</td></tr>`).join('')}</tbody></table></div><p class="table-note">${h(site.overlap.note)}</p>`;
}

/** Decorative visualisation of overlap windows (the real data lives in overlapTable). */
export function overlapGraphic(site) {
  const zones = site.overlap.zones.filter((z) => ['New York', 'London', 'Berlin', 'Sydney'].includes(z.city));
  const pct = (hour) => (hour / 24 * 100).toFixed(2);
  return `<figure class="overlap-card" aria-hidden="true">
  <div class="overlap-card-head"><span>Overlap planner</span><span>Your local time</span></div>
  ${zones.map((z) => `<div class="overlap-row"><div class="overlap-label"><strong>${h(z.city)}</strong><span>${h(z.zone)}</span></div><div class="overlap-track"><span class="overlap-day" style="left:${pct(9)}%;width:${pct(9)}%"></span><span class="overlap-band" style="left:${pct(z.start)}%;width:${pct(z.end - z.start)}%"><em>${h(z.window)}</em></span></div></div>`).join('')}
  <div class="overlap-scale"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
  <div class="overlap-legend"><span><i class="swatch swatch-day"></i>Your working day</span><span><i class="swatch swatch-band"></i>Hours we overlap</span></div>
</figure>`;
}

export function comparisonTable(comparison, site) {
  return `<div class="table-wrap" tabindex="0"><table class="data-table compare-table"><caption>Choose how to engage ${h(site.name)}</caption><thead><tr><th scope="col"><span class="sr-only">Consideration</span></th>${comparison.columns.map((label) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${comparison.rows.map(([label, ...cells]) => `<tr><th scope="row">${h(label)}</th>${cells.map((cell) => `<td>${h(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

export function faqList(items) {
  return `<div class="faq-list">${items.map((item) => `<details><summary><span>${h(item.question)}</span>${icon('chevron-down')}</summary><div class="faq-answer"><p>${h(item.answer)}</p></div></details>`).join('')}</div>`;
}

export function ctaBand(site, { heading = 'Tell us what needs to work better.', copy = 'Bring the goal, the systems involved and your preferred working hours. The first call is a 30-minute scoping conversation, and you leave with a written next step.', subject = 'Project inquiry for MV.tech Solutions', fields = ['Project goal', 'Current systems', 'Target date', 'Time zone and preferred overlap', 'Budget range (optional)'], callLabel = 'Book a 30-minute call' } = {}) {
  return `<section class="band cta-band"><div class="container cta-grid"><div><p class="eyebrow">Your next step</p><h2>${h(heading)}</h2><p class="lead">${h(copy)}</p></div><div class="cta-actions">${callButton(site, callLabel)}${emailLink(site, subject, fields, 'Email your brief', 'button-secondary')}<a class="cta-email" href="mailto:${site.email}">${h(site.email)}</a><p class="cta-note">New York headquarters and Ahmedabad office · Overlap with your time zone · No obligation</p></div></div></section>`;
}

export function relatedServices(pages, currentKey, site) {
  const current = pages.find((p) => p.key === currentKey);
  const related = (current.relatedServiceKeys ?? []).map((key) => {
    const page = pages.find((p) => p.key === key && p.key !== currentKey && p.path.startsWith('/services/'));
    if (!page) throw new Error(`Invalid related service ${key} on ${currentKey}`);
    return page;
  });
  return `<section class="band"><div class="container"><div class="section-heading"><div><p class="eyebrow">Related services</p><h2>Other ways we can help.</h2></div><a class="text-link" href="/services/">All services ${icon('arrow-right')}</a></div><div class="card-grid card-grid-3">${related.map((p) => `<a class="card card-link" href="${p.path}"><h3>${h(p.name)}</h3><p>${h(p.summary ?? p.intro)}</p><span class="card-more">Explore ${icon('arrow-right')}</span></a>`).join('')}</div></div></section>`;
}

export function relatedResources(page) {
  if (!page.relatedResources?.length) return '';
  return `<section class="band">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">Related guides</p><h2>${h(page.relatedResourcesHeading ?? 'Planning resources for this work.')}</h2></div><a class="text-link" href="/insights/">All insights ${icon('arrow-right')}</a></div>
      <div class="card-grid card-grid-3 article-grid">${page.relatedResources.map((item) => `<a class="card card-link article-card" href="${item.href}"><p class="eyebrow">${h(item.kicker)}</p><h2>${h(item.title)}</h2><p>${h(item.text)}</p><span class="article-card-meta">${h(item.label)}</span></a>`).join('')}</div>
    </div>
  </section>`;
}

/**
 * Regional outsourcing pages (consulting.json entries with a "region" block): the facts a buyer in that
 * market checks first, the overlap rows for its cities, and links to the other regions.
 */
export function regionSection(page, site, allPages) {
  const others = allPages.filter((p) => p.region && p.key !== page.key);
  return `  <section class="band band-light" id="working-from-${h(page.key.replace('outsourcing-', ''))}">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">${h(page.region.eyebrow ?? 'Working together')}</p><h2>${h(page.region.heading)}</h2></div></div>
      <p class="lead measure">${h(page.region.intro)}</p>
      <div class="table-wrap" tabindex="0"><table class="data-table"><caption>${h(page.region.caption)}</caption><tbody>${page.region.facts.map(([label, value]) => `<tr><th scope="row">${h(label)}</th><td>${h(value)}</td></tr>`).join('')}</tbody></table></div>
      ${overlapTable(site, { caption: page.region.overlapCaption, cities: page.region.cities })}
      <p class="body-copy">Other regions: ${others.map((p) => `<a href="${p.path}">${h(p.region.label)}</a>`).join(' · ')} · <a href="/outsourcing/">all regions</a>.</p>
    </div>
  </section>
`;
}

/** Service and engagement pages generated from content/consulting.json. */
export function servicePage(page, site, allPages, studies = []) {
  const servicePage = page.path.startsWith('/services/');
  const caseStudies = (page.caseStudies ?? []).map((slug) => {
    const study = studies.find((item) => item.slug === slug);
    if (!study) throw new Error(`Invalid case study ${slug} on ${page.path}`);
    return study;
  });
  const crumbs = [{ name: 'Home', url: '/' }, ...(servicePage ? [{ name: 'Services', url: '/services/' }] : []), ...(page.parent ? [page.parent] : []), { name: page.name, url: page.path }];
  const fields = page.enquiryFields ?? ['Project goal', 'Current systems', 'Target date', 'Time zone and preferred overlap', 'Budget range (optional)'];
  const subject = `${page.name} inquiry`;
  const briefButton = page.briefLink
    ? `<a class="button-secondary" href="/contact/#${h(page.briefLink.anchor)}">${h(page.briefLink.label)} ${icon('arrow-right')}</a>`
    : emailLink(site, subject, fields);
  const remote = page.key === 'remote-consulting';
  return `<main id="main-content">
  <section class="page-hero">
    <div class="container">
      ${breadcrumbs(crumbs)}
      <p class="eyebrow">${h(page.eyebrow ?? 'Service · Remote-first senior specialists')}</p>
      <h1>${h(page.h1 ?? page.name)}</h1>
      <p class="lead">${h(page.intro)}</p>
      <div class="action-row">${callButton(site, page.callLabel ?? 'Discuss your project')}${briefButton}</div>
      <ul class="fact-row" aria-label="Engagement facts"><li>${icon('map-pin')}New York headquarters and Ahmedabad office</li><li>${icon('clock-3')}Overlap with your time zone</li><li>${icon('users-round')}Senior specialists, direct access</li><li>${icon('file-check-2')}Scope agreed in writing</li></ul>
    </div>
  </section>
  <section class="band band-light">
    <div class="container split">
      <div><p class="eyebrow">The starting point</p><h2>${h(page.fitHeading)}</h2></div>
      <ul class="check-list">${page.fit.map((item) => `<li>${icon('check')}<span>${h(item)}</span></li>`).join('')}</ul>
    </div>
  </section>
  <section class="band">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">What we deliver</p><h2>${h(page.deliverablesHeading)}</h2></div></div>
      <div class="card-grid card-grid-2">${page.deliverables.map((item, i) => `<article class="card"><span class="item-number">0${i + 1}</span><h3>${h(item.title)}</h3><p>${h(item.text)}</p></article>`).join('')}</div>
      <ul class="chip-list" aria-label="Relevant capabilities">${page.tools.map((tool) => `<li>${h(tool)}</li>`).join('')}</ul>${page.industry ? `
      <p class="body-copy">Other industries: ${allPages.filter((p) => p.industry && p.key !== page.key).map((p) => `<a href="${p.path}">${h(p.industry.label)}</a>`).join(' · ')} · <a href="/industries/">all industries</a>.</p>` : ''}
    </div>
  </section>
${page.region ? regionSection(page, site, allPages) : ''}${remote ? `  <section class="band band-light" id="timezones">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">Time-zone overlap</p><h2>Working hours planned around yours.</h2></div></div>
      <p class="lead measure">India Standard Time (UTC+5:30) sits between Asia-Pacific mornings and American mornings, so a remote team in Ahmedabad can share a substantial working window with almost any client. We agree the collaboration window before the engagement starts and keep written updates flowing outside it.</p>
      ${overlapTable(site)}
      <p class="body-copy">Working from a specific market? See how we work with companies in ${allPages.filter((p) => p.region).map((p) => `<a href="${p.path}">${h(p.region.label)}</a>`).join(', ')}.</p>
    </div>
  </section>
  <section class="band">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">Compare the model</p><h2>${h(page.comparison.heading)}</h2></div></div>
      <p class="lead measure">${h(page.comparison.intro)}</p>
      ${comparisonTable(page.comparison, site)}
    </div>
  </section>` : ''}
  <section class="band band-light" id="business-applications">
    <div class="container split">
      <div><p class="eyebrow">Business applications</p><h2>${h(page.applicationsHeading)}</h2></div>
      <ul class="check-list">${page.applications.map((item) => `<li>${icon('check')}<span><strong>${h(item.title)}.</strong> ${h(item.text)}</span></li>`).join('')}</ul>
    </div>
  </section>
  <section class="band ${remote ? 'band-light' : 'band-light'}">
    <div class="container split">
      <div><p class="eyebrow">Engagement scope</p><h2>${h(page.scopeHeading)}</h2></div>
      <div><p class="body-copy">${h(page.scope)}</p><a class="text-link" href="/process/">See our delivery process ${icon('arrow-right')}</a></div>
    </div>
  </section>
  <section class="band">
    <div class="container">
      <div class="section-heading"><div><p class="eyebrow">Working together</p><h2>${h(page.approachHeading ?? 'A practical path from scope to delivery.')}</h2></div></div>
      <ol class="steps">${page.approach.map((step, i) => `<li><span class="item-number">0${i + 1}</span><h3>${h(step.title)}</h3><p>${h(step.text)}</p></li>`).join('')}</ol>
      <div class="proof-row">${founderWork(site)}<div class="proof-links"><a href="/expertise/">Explore our expertise</a>${servicePage ? '<a href="/remote-consulting/">Time zones, team and engagement costs</a><a href="/outsourcing/">Outsourcing by region</a>' : '<a href="/services/">All services</a>'}</div></div>${caseStudies.length ? `
      <p class="body-copy service-cases">Related case studies: ${caseStudies.map((study) => `<a href="${study.route}">${h(study.name)}</a>`).join(' · ')} · <a href="/work/">all work examples</a>.</p>` : ''}
    </div>
  </section>
  <section class="band band-light">
    <div class="container split">
      <div><p class="eyebrow">Before we begin</p><h2>${h(page.questionsHeading ?? `Questions about ${midSentence(page.name)}.`)}</h2><p class="body-copy">Not answered here? <a href="/contact/">Ask us directly</a> or read the <a href="/faq/">full FAQ</a>.</p>${page.sources?.length ? `<p class="body-copy">${h(page.sourcesLabel ?? 'Microsoft documentation for the features named on this page')}: ${page.sources.map((item) => `<a href="${h(item.url)}">${h(item.title)}</a>`).join(', ')}.</p>` : ''}</div>
      ${faqList(page.questions)}
    </div>
  </section>
  ${relatedServices(allPages, page.key, site)}${relatedResources(page)}
  ${ctaBand(site, { heading: page.closingHeading ?? 'Tell us what needs to work better.', copy: page.closingCopy ?? 'Bring your goal, current tools and preferred working hours. We use the first 30-minute conversation to clarify fit and an initial scope, and you leave with a written next step.', subject, fields, callLabel: 'Book a 30-minute call' })}
</main>`;
}

export function articlePage(article, site) {
  const crumbs = [{ name: 'Home', url: '/' }, { name: 'Insights', url: '/insights/' }, { name: article.name, url: article.route }];
  const fmt = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const related = article.relatedArticles?.length ? `<div class="band">
      <div class="container narrow">
        <div class="section-heading"><div><p class="eyebrow">Related guides</p><h2>Keep planning the engagement.</h2></div><a class="text-link" href="/insights/">All insights ${icon('arrow-right')}</a></div>
        <div class="card-grid card-grid-3 article-grid">${article.relatedArticles.map((item) => `<a class="card card-link article-card" href="${item.route}"><p class="eyebrow">${h(item.kicker ?? 'Insight')}</p><h2>${h(item.title)}</h2><p>${h(item.description)}</p><span class="article-card-meta">${item.readingTime} min read</span></a>`).join('')}</div>
      </div>
    </div>` : '';
  return `<main id="main-content">
  <article class="article">
    <header class="page-hero article-hero">
      <div class="container narrow">
        ${breadcrumbs(crumbs)}
        <p class="eyebrow">${h(article.kicker ?? 'Insight')}</p>
        <h1>${h(article.title)}</h1>
        <p class="lead">${h(article.description)}</p>
        <p class="article-meta">By <a href="/about/">${h(site.founder.name)}</a>, ${h(site.founder.jobTitle)} · Published <time datetime="${article.published}">${fmt(article.published)}</time>${article.modified !== article.published ? ` · Updated <time datetime="${article.modified}">${fmt(article.modified)}</time>` : ''} · ${article.readingTime} min read</p>
      </div>
    </header>
    <div class="band band-light article-body">
      <div class="container narrow">
        ${article.body}
      </div>
    </div>
    ${related}
    <div class="band">
      <div class="container narrow author-box">
        <div class="author-mark" aria-hidden="true">MV</div>
        <div><p class="eyebrow">About the author</p><h2>${h(site.founder.name)}</h2><p>${h(site.founder.description)}</p><div class="proof-links"><a href="/about/">About ${h(site.name)}</a><a href="/expertise/#selected-work">Selected engineering work</a><a href="/services/">Services</a></div></div>
      </div>
    </div>
  </article>
  ${ctaBand(site, { heading: 'Want help applying this?', copy: 'Book a 30-minute call with the engineers who would do the work. We can talk through your situation and suggest a practical next step, whether or not that involves MV.tech Solutions.' })}
</main>`;
}

const longDate = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** One line saying whose work a case study describes. Earlier-role work is always credited to the founder. */
export const caseSource = (study, site) => (study.credit === 'company' ? `${site.name} project` : 'Our founder’s earlier engineering work');

/** Cards for the Work hub and the "more case studies" band. Each card keeps the anchor older links pointed at. */
export function caseCards(studies, site, { anchors = false, heading = 'h3' } = {}) {
  return `<div class="card-grid card-grid-2 case-grid">${studies.map((study) => `<a class="card card-link case-card" href="${study.route}"${anchors && study.legacyAnchor ? ` id="${h(study.legacyAnchor)}"` : ''}><p class="eyebrow">${h(study.kicker)}</p><${heading}>${h(study.name)}</${heading}><p>${h(study.summary)}</p><p class="case-card-meta">${h(caseSource(study, site))} · ${h(study.status)}</p><span class="card-more">Read the case study ${icon('arrow-right')}</span></a>`).join('')}</div>`;
}

/**
 * Case study pages generated from content/work/*.html: a <!--meta {json}--> header and a hand-written body.
 * The page states whose work it is, lists the stack, and links to the services, guides and other examples
 * a reader would look at next. Employer and client names and project figures stay out of earlier-role work.
 */
export function caseStudyPage(study, site, consulting, articles, studies) {
  const crumbs = [{ name: 'Home', url: '/' }, { name: 'Work examples', url: '/work/' }, { name: study.name, url: study.route }];
  const founderWork = study.credit !== 'company';
  const services = study.serviceKeys.map((key) => {
    const page = consulting.find((p) => p.key === key && p.path.startsWith('/services/'));
    if (!page) throw new Error(`Invalid service key ${key} on ${study.route}`);
    return page;
  });
  const guides = (study.relatedArticleRoutes ?? []).map((route) => {
    const article = articles.find((item) => item.route === route);
    if (!article) throw new Error(`Invalid related article ${route} on ${study.route}`);
    return article;
  });
  const more = (study.relatedCases ?? []).map((slug) => {
    const other = studies.find((item) => item.slug === slug && item.slug !== study.slug);
    if (!other) throw new Error(`Invalid related case study ${slug} on ${study.route}`);
    return other;
  });
  const attribution = founderWork
    ? `Engineering work by <a href="/about/">${h(site.founder.name)}</a>, ${h(site.founder.jobTitle)}, in an earlier role`
    : `A project by the ${h(site.name)} team`;
  const note = founderWork
    ? `This example describes engineering work our founder, ${h(site.founder.name)}, carried out in an earlier role. The organization is not named and project figures are left out. On a call we can walk through the approach in more detail.`
    : (study.note ?? '');
  return `<main id="main-content">
  <article class="article case-study">
    <header class="page-hero article-hero">
      <div class="container narrow">
        ${breadcrumbs(crumbs)}
        <p class="eyebrow">Case study · ${h(study.kicker)}</p>
        <h1>${h(study.title)}</h1>
        <p class="lead">${h(study.description)}</p>
        <p class="article-meta">${attribution} · Published <time datetime="${study.published}">${longDate(study.published)}</time>${study.modified !== study.published ? ` · Updated <time datetime="${study.modified}">${longDate(study.modified)}</time>` : ''} · ${study.readingTime} min read</p>
      </div>
    </header>
    <div class="band band-light article-body">
      <div class="container narrow">
        <dl class="case-facts"><div><dt>Type of work</dt><dd>${h(study.workType)}</dd></div><div><dt>Whose work</dt><dd>${h(caseSource(study, site))}</dd></div><div><dt>Status</dt><dd>${h(study.status)}</dd></div><div><dt>Stack</dt><dd>${study.tools.map(h).join(', ')}</dd></div></dl>
        ${study.body}
        ${note ? `<p class="case-note">${note}</p>` : ''}
      </div>
    </div>
    <div class="band">
      <div class="container">
        <div class="section-heading"><div><p class="eyebrow">Related services</p><h2>Services behind this work.</h2></div><a class="text-link" href="/services/">All services ${icon('arrow-right')}</a></div>
        <div class="card-grid card-grid-3">${services.map((p) => `<a class="card card-link" href="${p.path}"><h3>${h(p.name)}</h3><p>${h(p.summary ?? p.intro)}</p><span class="card-more">Explore ${icon('arrow-right')}</span></a>`).join('')}</div>
      </div>
    </div>
    <div class="band band-light">
      <div class="container">
        <div class="section-heading"><div><p class="eyebrow">More work</p><h2>Related case studies${guides.length ? ' and guides' : ''}.</h2></div><a class="text-link" href="/work/">All work examples ${icon('arrow-right')}</a></div>
        ${caseCards(more, site)}${guides.length ? `
        <div class="card-grid card-grid-3 article-grid case-guides">${guides.map((item) => `<a class="card card-link article-card" href="${item.route}"><p class="eyebrow">${h(item.kicker ?? 'Guide')}</p><h3>${h(item.title)}</h3><p>${h(item.description)}</p><span class="article-card-meta">${item.readingTime} min read</span></a>`).join('')}</div>` : ''}
      </div>
    </div>
    <div class="band">
      <div class="container narrow author-box">
        <div class="author-mark" aria-hidden="true">MV</div>
        <div><p class="eyebrow">${founderWork ? 'Who did this work' : 'Who leads this work'}</p><h2>${h(site.founder.name)}</h2><p>${h(site.founder.description)}</p><div class="proof-links"><a href="/about/">About ${h(site.name)}</a><a href="/expertise/">Engineering expertise</a><a href="/work/">All work examples</a></div></div>
      </div>
    </div>
  </article>
  ${ctaBand(site, { heading: study.ctaHeading ?? 'Have a similar problem?', copy: study.ctaCopy ?? 'Tell us what you have today and what you need to trust at the end. On a 30-minute call we work out a first milestone you can check, and you leave with a written next step.', subject: `${study.name}: similar project`, fields: ['What we have today', 'What should be true at the end', 'Systems involved', 'Target date', 'Time zone and preferred overlap'] })}
</main>`;
}

export function insightsIndex(articles, site) {
  const fmt = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return `<main id="main-content">
  <section class="page-hero">
    <div class="container">
      ${breadcrumbs([{ name: 'Home', url: '/' }, { name: 'Insights', url: '/insights/' }])}
      <p class="eyebrow">Insights</p>
      <h1>Practical guides on remote engineering, data and AI.</h1>
      <p class="lead">Written by the people who do the work. Plain answers to the questions teams ask before they hire a remote data, software or AI team.</p>
    </div>
  </section>
  <section class="band band-light">
    <div class="container">
      <div class="card-grid card-grid-2 article-grid">${articles.map((a) => `<a class="card card-link article-card" href="${a.route}"><p class="eyebrow">${h(a.kicker ?? 'Insight')}</p><h2>${h(a.title)}</h2><p>${h(a.description)}</p><span class="article-card-meta"><time datetime="${a.published}">${fmt(a.published)}</time> · ${a.readingTime} min read</span></a>`).join('')}</div>
    </div>
  </section>
  ${ctaBand(site, { heading: 'Have a question these guides do not answer?', copy: 'Tell us about your situation. A 30-minute call with the engineering team is usually enough to point you in a useful direction.' })}
</main>`;
}
