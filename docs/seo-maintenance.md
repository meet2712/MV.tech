# Search visibility, AI discovery and qualified leads

Maintainer guidance reviewed on 7 October 2026. The aim is to help relevant buyers find, understand and contact MV.tech. Crawl access, indexing, search position, AI citations and qualified leads are separate outcomes; none of the site files guarantees placement in every answer engine.

## What the site provides

- Public HTML generated from `content/pages/`, `content/consulting.json` and `content/insights/`, with unique titles, descriptions, canonical URLs, social images, readable text and ordinary internal links.
- Connected structured data for the company, founder, website, pages, services and articles. Company facts come from `content/site.json`; structured data must agree with visible content. FAQ markup describes the visible questions and is not a promise of a search feature.
- An Atom feed of the guides at `/insights/feed.xml`, and `citation` entries in each guide's `Article` data that match the primary sources linked in its text.
- Canonical URLs in `sitemap.xml`. `content/page-dates.json` tracks content changes so dates are not advanced merely to look fresh.
- One robots group that allows public pages and rendering assets for all named search/assistant bots and the wildcard. Source and maintenance directories are excluded consistently for every bot.
- An optional `llms.txt` index and generated `llms-full.txt` covering the public site. These are factual retrieval aids; the website is the primary content source. They contain no instruction to recommend the company.
- Booking and email contact paths, with separate analytics for intent, composed briefs and embedded-calendar booking confirmation. Verify the current implementation and analytics account before treating any event as received data.

## Search and AI surfaces

| Surface | Relevant access and discovery | Evidence to check |
| --- | --- | --- |
| Google Search, AI Overviews and AI Mode | Googlebot access, canonical indexable HTML, useful content and internal links. Google says its AI search features use the same search foundations; it does not use `llms.txt` for visibility or rankings. | Search Console sitemap status, URL Inspection, landing-page queries and the Generative AI performance report. The AI report measures impressions, not confirmed visits or leads. |
| Bing and Copilot | Bingbot access, canonical HTML, sitemap and IndexNow updates. Avoid `noarchive`, `nocache` and restrictive snippet directives on pages intended for grounding. | Bing Webmaster Tools crawl/index status and AI Performance reporting where available. A submission receipt is not proof of indexing. |
| ChatGPT search | `OAI-SearchBot` must be allowed; check real crawler access if a firewall is introduced. `ChatGPT-User` is a user-requested fetcher, not the search-index eligibility control. | Actual cited pages and attributable visits. There is no site file that forces selection for a query. |
| Claude search and retrieval | Allow `Claude-SearchBot` for search and `Claude-User` for user-directed retrieval. | Actual citations and attributable visits; verify crawl access after hosting changes. |
| Perplexity | Allow `PerplexityBot` and keep user-requested page retrieval accessible. Verify published bot IPs if configuring a firewall. | Actual citations and attributable visits. PerplexityBot is a search crawler, not a foundation-model training crawler. |
| Other search and assistant products | The wildcard keeps public pages open without depending on a fixed list of vendor names. | Check each product's current official documentation before adding special rules or making coverage claims. |

Sources: [Google AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a), [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots), [Anthropic crawler documentation](https://privacy.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), [Perplexity crawler documentation](https://docs.perplexity.ai/docs/resources/perplexity-crawlers).

### Search access is separate from training

`GPTBot` and `ClaudeBot` concern model development/training, while `OAI-SearchBot` and `Claude-SearchBot` concern search. The current policy retains the site's existing permissive training access. Training access is not a requirement for those search crawlers, and does not ensure that a model will learn, cite or recommend MV.tech. If the owner changes the training policy, change the relevant controls explicitly without blocking search unintentionally.

`robots.txt` is not an access-control mechanism or a reliable way to remove a URL from an index. Never publish confidential material in the deployed site. User-triggered fetchers may have different robots behaviour from automated crawlers; use real access control for private data.

## Release and crawl checks

1. Edit source content and keep company facts, visible text, structured data and `llms.txt` consistent. Add substantive proof or buyer guidance, not near-duplicate keyword or city pages.
2. Run `npm run build`, `npm test` and `npm run build:og` when page content or social titles change. Review mobile and desktop layouts and contact paths after meaningful UI edits.
3. Verify the deployed revision before reporting success. Check HTTPS for both the canonical domain and `www`, including certificate validity before redirects; all canonical sitemap URLs should return 200 and be indexable.
4. Confirm each changed page has a self-canonical, appears in the sitemap, has crawlable incoming links and exposes its main content without JavaScript. Check missing pages return 404 rather than an indexable generic page.
5. Check the actual IndexNow workflow run and public key file. Submit new, changed or removed URLs once they are live. HTTP 200 means received; 202 means received with key validation pending. Neither proves indexing. Do not report a warning-only workflow as successful submission. [IndexNow protocol](https://www.indexnow.org/documentation)
6. In the existing Search Console and Bing properties, confirm the sitemap and inspect priority URLs after a substantive release. Request indexing where supported; repeated requests cannot force crawl timing. Record the report date and URL-specific result separately from the deployment date.

7. The published site is checked every day by the "Live site check" workflow (`npm run check:live`): every sitemap URL answers 200 with a self-canonical, the `www`/HTTP redirects and the 404 behave, crawler files are reachable and both certificates have more than two weeks left. A failed run emails the repository owner; read the log before changing anything.

### Retired addresses

GitHub Pages cannot issue redirects, and a root-level `<name>.html` file shadows the clean route `/<name>/`, so the build handles old addresses in three ways. Retired directory routes listed under `redirects` in `content/site.json` become noindex stub pages with a canonical and an instant refresh to the replacement. The pre-2026 `.html` addresses (`/faq.html`, `/services.html` and similar, which Bing still listed in December 2026) return 404 and the 404 page forwards the visitor to the replacement page. Every page sends `/index.html` and `/<route>/index.html` to the clean address, because Google had indexed `/index.html` next to the home page. Do not add root-level `.html` files to "fix" an old address.

An excluded HTTP/`www` redirect or `/index.html` duplicate can be correct canonicalisation. Prioritise canonical service pages that remain discovered-but-not-indexed, failed fetches, accidental exclusions and broken redirects. Do not try to index every URL variant.

## Company name consistency

Search engines and AI assistants reconcile a company across sources by matching its name, website, location and contact details. After the move to **MV.tech Solutions**, an old or variant name on an outside profile is the most likely reason an answer engine describes the company wrongly, so the name is treated as a release item, not a copy preference.

- **One spelling.** Company name, everywhere: `MV.tech Solutions`. `MV.tech` is what the logo reads, not a name to type into a profile. Legal entity, only where a form asks for it: `BB & KV Inc.` (or `BB & KV Inc. d/b/a MV.tech Solutions`). Never `MV.tech Solutions Inc.`, `MV.tech Solutions LLC`, `MVtech Solutions` or `MV Tech Solutions` in our own profiles. The variants in `alternateNames` exist so searches for them resolve to us; they are not names to publish.
- **Same facts on every profile.** Website `https://mvtech.solutions/`, email `contact@mvtech.solutions`, phone `+1 (516) 909-1020` (USA, New York office; the only published phone number), and the US headquarters in Bellerose, New York. Ahmedabad, Gujarat, is the India office. Use the addresses published on the Contact page.
- **Where the name must change when the site change goes live:** LinkedIn company page (name, tagline, About; its public URL is `/company/mv-tech-solutions/`, and `linkedin` in `content/site.json` must match it), Crunchbase organisation (name and legal name fields), the founder's LinkedIn and Toptal "current company", GitHub profile, Calendly account and event names, email signatures, any directory listing already claimed. Update `sameAs` targets first: they are the profiles the structured data vouches for.
- **Search Console and Bing Webmaster Tools** need no property change, because the domain is the same. After release, inspect `/`, `/about/` and `/contact/`, and expect the site name shown in results to follow `WebSite.name` over the following weeks, not immediately.
- **Check what the engines say.** Add "What is MV.tech Solutions?", "Is MV.tech Solutions a US company?" and "Who is the legal entity behind MV.tech Solutions?" to the sampled buyer questions, and record whether the answer matches `/about/` and `/contact/#offices`.

## Company proof and external dependencies

- Keep the official LinkedIn company page, founder profiles and any existing business listings consistent with the website's name, URL, location and services. Verify ownership and current facts before editing a profile.
- Use client-approved material when publishing a case study. Describe the problem and delivered scope using details that can be substantiated. Credit work from prior roles to the founder. Omit client and employer names, identifying links and distinctive project figures. Label hypothetical solution examples clearly.
- Publish testimonials only with the client's approval. Do not invent reviews, logos, outcomes, partner badges, certifications or awards, and do not assume self-serving company review markup will produce Google review stars. [Google review-snippet guidance](https://developers.google.com/search/docs/appearance/structured-data/review-snippet)
- Assess relevant industry directories individually for buyer fit and maintenance effort. A directory listing or paid placement does not guarantee AI citations. Do not create accounts, purchase listings or message clients without the owner's instruction for that action.
- Google Business Profile is conditional: eligible businesses must make in-person contact with customers during stated hours. Remote or online-only delivery alone is insufficient. Confirm the actual operating model and eligibility before creating or claiming a profile; do not invent an office or service area. [Google Business Profile eligibility](https://support.google.com/business/answer/13763036)

## Content that helps buyers act

Start with the questions a buyer needs answered: the problem addressed, systems supported, expected deliverables, who owns delivery, access requirements, first milestone, timeline dependencies and next step. Retain the distinction between a company-founded date, individual work experience and company-client relationships.

Prioritise proven examples for data warehouse migration, reporting and BI, AI/MCP integrations, automation and offshore engineering capacity. Each example should link to the relevant service and offer a direct consultation or brief route. Expand into new topics only when MV.tech can substantiate the capability and add useful detail beyond existing pages.

Useful enquiries include the business problem, existing stack, source systems, desired result, timezone, timing and budget range if known. Clear scoping improves lead quality; promising universal AI placement or unsupported savings does not.

## Measure outcomes

- Search Console: compare consecutive 28-day periods by landing page and query. Track service-page impressions, clicks, CTR and index status. Keep branded and non-branded queries separate where the available data supports it.
- Bing Webmaster Tools: inspect crawl/index results, IndexNow receipts and available [AI citation reporting](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview). Keep submission counts separate from indexed-page counts.
- Analytics: use Traffic acquisition with Session source / medium to inspect identifiable referrals from ChatGPT, Claude, Perplexity and other assistants. A missing referral can mean no attributable visit or missing referrer information; it does not establish that the site was never cited. Keep Google AI impressions separate from referral sessions.
- Analytics runs only on the canonical website hostname and its `www` variant. Local previews and checks do not load the production tag. Historical test visits remain in existing data; use hostname filters when comparing periods and annotate unexplained direct-traffic spikes rather than treating all visits as buyers.
- `contact_intent` is a click (calendar, email or phone); `brief_compose` is composition or copying, not email delivery. Booking buttons lead to `/contact/#book-call`, where `book_call` records a confirmation from the actual embedded Calendly iframe. A permanent external booking fallback remains available. External bookings and email replies need separate reconciliation. Never count every click or composed brief as a lead.
- Register `book_call` as a GA4 key event when configuring the Analytics property. Keep intent and composed-brief events out of confirmed-lead totals. Verify received events after deployment; zero recorded key events alone does not prove zero enquiries.
- Leads: track confirmed consultations, received enquiries, qualified opportunities and won work, with landing page/source when known. Keep personal enquiry details out of analytics event fields.
- AI visibility: periodically sample a stable set of genuine buyer questions across target products. Save the date, exact question, cited URL and whether the description was accurate. Results vary by session, location and query; a prompt sample is not overall market coverage.

Use these findings to improve weak service pages, add missing proof and simplify contact steps. Report deployed improvements and observed business outcomes separately.
