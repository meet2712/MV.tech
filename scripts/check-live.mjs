// Checks the published website, not the repository: every sitemap URL answers, redirects still point at the
// canonical host, the certificate is not about to expire and the crawler files are reachable.
// Run with `npm run check:live`. The "Live site check" workflow runs it every day and GitHub emails a failure.
//   SITE=https://mvtech.solutions node scripts/check-live.mjs
import { readFile } from 'node:fs/promises';
import tls from 'node:tls';

const site = (process.env.SITE || JSON.parse(await readFile('content/site.json', 'utf8')).origin).replace(/\/$/, '');
const host = new URL(site).hostname;
const failures = [];
const fail = (message) => { failures.push(message); console.error('FAIL', message); };

/** Fetch with two retries, so one dropped connection does not raise a false alarm. */
async function get(url, options = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'mvtech-live-check' }, ...options });
      if (response.status < 500) return response;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) { lastError = error; }
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
  throw lastError;
}

async function expectStatus(url, status, label = url) {
  try {
    const response = await get(url);
    if (response.status !== status) fail(`${label}: expected HTTP ${status}, got ${response.status}`);
    return response;
  } catch (error) { fail(`${label}: ${error.message}`); return null; }
}

// 1. Sitemap: the published copy lists the same URLs as the repository, and each one is a healthy, indexable page.
const sitemapResponse = await expectStatus(`${site}/sitemap.xml`, 200);
const liveSitemap = sitemapResponse ? await sitemapResponse.text() : '';
const urls = [...liveSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
if (urls.length === 0) fail('sitemap.xml lists no URLs');
const committed = await readFile('sitemap.xml', 'utf8').catch(() => '');
if (committed) {
  const expected = [...committed.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const missing = expected.filter((url) => !urls.includes(url));
  if (missing.length) fail(`published sitemap is missing ${missing.length} URL(s) that the repository lists, e.g. ${missing[0]} (deployment behind or failed?)`);
}

async function checkPage(url) {
  try {
    const response = await get(url);
    if (response.status !== 200) return fail(`${url}: HTTP ${response.status}`);
    const html = await response.text();
    if (!html.includes(`<link rel="canonical" href="${url}">`)) fail(`${url}: canonical does not point at itself`);
    if (/<meta name="robots" content="[^"]*noindex/.test(html)) fail(`${url}: page is marked noindex`);
    if (!/<h1[\s>]/.test(html) || !html.trimEnd().endsWith('</html>')) fail(`${url}: page looks incomplete`);
    if (!html.includes('application/ld+json')) fail(`${url}: structured data missing`);
  } catch (error) { fail(`${url}: ${error.message}`); }
}
const queue = [...urls];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await checkPage(queue.shift()); }));

// 2. Redirects to the canonical host, and a real 404 for unknown addresses.
for (const from of [`http://${host}/`, `https://www.${host}/`, `http://www.${host}/`]) {
  const response = await expectStatus(from, 301);
  if (response && response.headers.get('location') !== `${site}/`) fail(`${from}: redirects to ${response.headers.get('location')}, expected ${site}/`);
}
const directory = await expectStatus(`${site}/services`, 301, `${site}/services (no trailing slash)`);
if (directory && directory.headers.get('location') !== `${site}/services/`) fail(`${site}/services redirects to ${directory.headers.get('location')}`);
await expectStatus(`${site}/this-page-does-not-exist/`, 404, 'unknown address');

// 3. Files crawlers and answer engines read.
const robots = await expectStatus(`${site}/robots.txt`, 200);
if (robots && !(await robots.text()).includes(`Sitemap: ${site}/sitemap.xml`)) fail('robots.txt no longer names the sitemap');
for (const file of ['llms.txt', 'llms-full.txt', 'site.webmanifest']) await expectStatus(`${site}/${file}`, 200);
const key = (await readFile('.github/workflows/indexnow.yml', 'utf8').catch(() => '')).match(/INDEXNOW_KEY:\s*([a-f0-9]{32})/)?.[1];
if (key) await expectStatus(`${site}/${key}.txt`, 200, 'IndexNow key file');

// 4. Certificates for the bare domain and www: warn two weeks before expiry.
function certificateDaysLeft(hostname) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host: hostname, port: 443, servername: hostname, timeout: 15000 }, () => {
      const certificate = socket.getPeerCertificate();
      const authorized = socket.authorized;
      socket.end();
      if (!authorized) return reject(new Error(`certificate not trusted for ${hostname}`));
      resolve(Math.floor((new Date(certificate.valid_to) - Date.now()) / 86400000));
    });
    socket.on('error', reject);
    socket.on('timeout', () => { socket.destroy(); reject(new Error('TLS timeout')); });
  });
}
for (const hostname of [host, `www.${host}`]) {
  let days, lastError;
  for (let attempt = 1; attempt <= 3 && days === undefined; attempt++) {
    try { days = await certificateDaysLeft(hostname); } catch (error) { lastError = error; await new Promise((resolve) => setTimeout(resolve, attempt * 2000)); }
  }
  if (days === undefined) fail(`${hostname}: ${lastError.message}`);
  else if (days < 14) fail(`${hostname}: certificate expires in ${days} day(s)`);
  else console.log(`${hostname}: certificate valid for ${days} more days`);
}

if (failures.length) {
  console.error(`\n${failures.length} problem(s) on ${site}.`);
  process.exit(1);
}
console.log(`PASS: ${urls.length} published pages answer with 200, a self-canonical and structured data. Redirects, 404, robots.txt, llms files and certificates are healthy on ${site}.`);
