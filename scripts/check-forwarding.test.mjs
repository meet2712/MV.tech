// The two address fixes GitHub Pages cannot do with server redirects:
//   1. every page sends /index.html and /<route>/index.html to the clean address;
//   2. the 404 page forwards the pre-2026 .html addresses (/faq.html, /services.html, ...) to their replacements.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const inlineScripts = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
const forwarder = inlineScripts(await readFile('404.html', 'utf8')).find((script) => script.includes('var routes='));
const cleaner = inlineScripts(await readFile('index.html', 'utf8')).find((script) => script.includes('.test(location.pathname)'));

function visit(script, pathname, search = '', hash = '') {
  let target = null;
  vm.runInNewContext(script, { location: { pathname, search, hash, replace: (url) => { target = url; } } });
  return target;
}

test('old .html addresses forward to the pages that replaced them', () => {
  assert(forwarder, '404.html has no old-address forwarder');
  for (const [from, to] of [
    ['/faq.html', '/faq/'], ['/services.html', '/services/'], ['/About.html', '/about/'], ['/contact.html', '/contact/'],
    ['/process.html', '/process/'], ['/compliance.html', '/compliance/'], ['/expertise.html', '/expertise/'], ['/solutions.html', '/solutions/'],
    ['/services/data-engineering.html', '/services/data-engineering/'],
    ['/us-clients.html', '/about/'], ['/tools/report-reconciliation.html', '/services/reporting-automation/'],
  ]) assert.equal(visit(forwarder, from), to, from);
  assert.equal(visit(forwarder, '/faq.html', '?utm_source=bing', '#pricing'), '/faq/?utm_source=bing#pricing');
});

test('unknown addresses stay on the 404 page', () => {
  for (const path of ['/nope.html', '/nope/', '/services/nope.html', '/faq/extra/', '/', '/index.html']) assert.equal(visit(forwarder, path), null, path);
});

test('index.html addresses resolve to the clean address', () => {
  assert(cleaner, 'pages have no clean-address script');
  assert.equal(visit(cleaner, '/index.html'), '/');
  assert.equal(visit(cleaner, '/faq/index.html', '?a=1', '#offices'), '/faq/?a=1#offices');
  for (const path of ['/', '/faq/', '/services/data-engineering/', '/faq.html']) assert.equal(visit(cleaner, path), null, path);
});
