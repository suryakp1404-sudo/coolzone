const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const base = 'https://coolzone.in/';
const sitemap = [...read('sitemap.xml').matchAll(/<loc>(.+?)<\/loc>/g)].map(match => match[1]);
const services = sitemap.filter(url => url !== base && url.endsWith('/'));
assert.ok(services.length >= 6);
const titles = new Set();
for (const url of sitemap) {
  const file = new URL(url).pathname.slice(1) + (url.endsWith('/') ? 'index.html' : '');
  const html = read(file);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, file);
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), file);
  titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
  const hrefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => new URL(m[1], url));
  const nav = html.match(/<nav id="navbar"[\s\S]*?<\/nav>/)[0];
  const menu = [...nav.matchAll(/href="([^"]+)"/g)].map(m => new URL(m[1], url).href);
  for (const service of services) assert.ok(menu.includes(service), file + ' missing ' + service);
  for (const link of hrefs) {
    if (link.origin !== new URL(base).origin) continue;
    const target = decodeURIComponent(link.pathname.slice(1)) + (link.pathname.endsWith('/') ? 'index.html' : '');
    assert.ok(fs.existsSync(path.join(root, target)), target);
    if (link.hash && !/^#page-\d+$/.test(link.hash)) {
      assert.ok(read(target).includes('id="' + link.hash.slice(1) + '"'), link.href);
    }
  }
  if (services.includes(url)) {
    const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1])['@graph'];
    assert.equal(graph.find(n => n['@type'] === 'Service').url, url);
    assert.ok(read('scripts/deploy.sh').includes(file), file + ' missing from deployment');
    assert.match(html, /<form data-enquiry=/);
  }
}
assert.equal(titles.size, sitemap.length);

// Capture the two app handoffs locally without opening apps or sending messages.
for (const general of [false, true]) {
  const events = {};
  const fields = new Map([['yourname', 'Test'], ['city', 'Hyderabad'], ['comments', 'A&B? + 10% #1']]);
  if (general) fields.set('phone', '+91 0000000000');
  const form = {
    dataset: { enquiry: 'VRF' },
    hasAttribute: key => key === 'data-general' && general,
    addEventListener: (key, fn) => { events[key] = fn; },
    querySelectorAll: () => []
  };
  const browser = { location: {}, open: url => { browser.tab = url; } };
  vm.runInNewContext(read('assets/js/enquiry.js'), {
    document: { querySelectorAll: () => [form] },
    FormData: class { get(key) { return fields.get(key) ?? null; } },
    window: browser
  });
  for (const value of ['email', 'whatsapp']) {
    let cancelled = false;
    events.submit({ preventDefault() { cancelled = true; }, submitter: { value } });
    assert.ok(cancelled);
  }
  const email = new URL(browser.location.href);
  const chat = new URL(browser.tab);
  assert.equal(email.protocol, 'mailto:');
  assert.equal(email.pathname, 'info@coolzone.in');
  assert.equal(chat.origin + chat.pathname, 'https://wa.me/918008183333');
  const message = chat.searchParams.get('text');
  assert.equal(message, email.searchParams.get('body'));
  for (const field of fields.values()) assert.ok(message.includes(field));
  assert.equal(message.includes('quotation'), !general);
}
console.log('PASS service links, unique titles, structured data, email and WhatsApp drafts');
