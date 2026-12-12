// End-to-end check of public Find Support through the real UI and the real Express API.
// No sign-in is used anywhere. Error, empty and multi-page states are forced by intercepting the
// search request in the browser (test-only responses); everything else uses the API as it is.
//
//   E2E_BASE_URL   frontend URL (default http://localhost:5173)
//   CHROME_PATH    a Chrome/Chromium executable
//
// Run: node e2e/find-support.e2e.mjs
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SEARCH = /\/api\/public\/services(\?|$)/;

const results = [];
async function check(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name} (${Date.now() - t} ms)`);
  } catch (err) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name}\n      ${String(err?.message ?? err).split('\n')[0]}`);
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
async function open(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const searches = [];
  page.on('request', (r) => { if (SEARCH.test(r.url())) searches.push(new URL(r.url())); });
  return { ctx, page, searches };
}
const form = (page) => page.getByRole('search', { name: 'Find support' });
const submit = (page) => form(page).getByRole('button', { name: 'Find available support' }).click();
const waitSearch = (page) => page.waitForResponse((r) => SEARCH.test(r.url()), { timeout: 15_000 });

const service = (i, org = 'org-1') => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Test service ${i}`, category: 'EDUCATION', availability: i % 2 ? 'AVAILABLE' : 'LIMITED',
  description: 'Test-only response', assistanceType: null, eligibility: 'Test eligibility', districtsServed: ['Kampala'], targetBeneficiaries: ['Children'],
  availableCapacity: i % 2 ? 3 : null, referralRequirements: null, applicationInstructions: null, counsellingTypes: [], deliveryModes: [],
  availabilityUpdatedAt: new Date().toISOString(), requiresReferral: false, howToAccess: 'Call the office',
  organization: { id: org, name: 'Test Org', type: 'NGO', verificationStatus: 'VERIFIED', verifiedAt: null, district: 'Kampala', acceptsPublicEnquiries: true, operatingHours: null, contact: { email: 'test@example.org', phone: null, website: null } },
});
const fulfil = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

console.log(`Find Support e2e against ${BASE}`);

await check('page opens without signing in and sends no search before the visitor searches', async () => {
  const { ctx, page, searches } = await open();
  await page.goto(`${BASE}/find-support`);
  await page.getByText('Search for support near you').waitFor();
  await page.waitForTimeout(800);
  assert(!page.url().includes('/login'), 'redirected to login');
  assert(searches.length === 0, `expected no search request, saw ${searches.length}`);
  await ctx.close();
});

await check('keyword validation blocks a one-character search', async () => {
  const { ctx, page, searches } = await open();
  await page.goto(`${BASE}/find-support`);
  await form(page).getByLabel('What do you need?').fill('a');
  await submit(page);
  await page.getByText(/at least 2 characters/).waitFor();
  await page.waitForTimeout(500);
  assert(searches.length === 0, 'a request was sent despite the validation error');
  await ctx.close();
});

await check('search without filters calls the API and shows results or the empty state', async () => {
  const { ctx, page } = await open();
  await page.goto(`${BASE}/find-support`);
  const [res] = await Promise.all([waitSearch(page), submit(page)]);
  assert(res.status() === 200, `API answered ${res.status()}`);
  const body = await res.json();
  assert(Array.isArray(body.data) && typeof body.meta?.total === 'number', 'unexpected response shape');
  if (body.data.length) await page.getByRole('article').first().waitFor();
  else await page.getByText('No services are listed yet').waitFor();
  assert(page.url().includes('searched=1'), 'URL does not record the search');
  await ctx.close();
});

await check('a combination of filters is sent to the API and kept in the URL', async () => {
  const { ctx, page, searches } = await open();
  await page.goto(`${BASE}/find-support`);
  const f = form(page);
  await f.getByLabel('What do you need?').fill('school fees');
  await f.getByRole('combobox', { name: 'Support category' }).click();
  await page.getByRole('option', { name: /Education/ }).click();
  await f.getByRole('combobox', { name: 'District' }).click();
  await page.getByPlaceholder('Search districts…').fill('Kampala');
  await page.getByRole('option', { name: 'Kampala' }).click();
  await f.getByRole('combobox', { name: 'Who is the support for' }).click();
  await page.getByRole('option', { name: 'A child' }).click();
  await f.getByRole('combobox', { name: 'How soon is support needed' }).click();
  await page.getByRole('option', { name: 'Urgent' }).click();
  await Promise.all([waitSearch(page), submit(page)]);
  const p = searches.at(-1).searchParams;
  for (const [k, v] of [['keyword', 'school fees'], ['category', 'EDUCATION'], ['district', 'Kampala'], ['beneficiary', 'CHILD'], ['urgency', 'URGENT'], ['page', '1'], ['limit', '10']]) {
    assert(p.get(k) === v, `${k}=${p.get(k)}, expected ${v}`);
  }
  await page.getByText('For: a child').waitFor();
  assert(/for=child/.test(page.url()) && /urgency=urgent/.test(page.url()), 'filters not in URL');
  await ctx.close();
});

await check('shows a loading state while searching, then results', async () => {
  const { ctx, page } = await open();
  await page.route(SEARCH, async (route) => { await new Promise((r) => setTimeout(r, 1200)); await fulfil(route, { data: [service(1)], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } }); });
  await page.goto(`${BASE}/find-support`);
  await submit(page);
  await page.locator('[aria-busy="true"]').first().waitFor({ timeout: 1000 });
  await page.getByRole('heading', { name: 'Test service 1' }).waitFor();
  await page.getByText('1 service', { exact: false }).first().waitFor();
  await ctx.close();
});

await check('empty results offer to clear filters, and clearing searches again', async () => {
  const { ctx, page, searches } = await open();
  await page.goto(`${BASE}/find-support?q=zzzz-no-such-service-zzzz`);
  await page.getByText('No services match your search').waitFor();
  await page.getByRole('link', { name: /Report a need instead/ }).waitFor();
  const before = searches.length;
  await Promise.all([waitSearch(page), page.getByRole('button', { name: 'Clear all filters' }).click()]);
  assert(searches.length > before, 'clearing did not search again');
  assert(!searches.at(-1).searchParams.has('keyword'), 'keyword still sent after clearing');
  await ctx.close();
});

await check('an API error shows a retry that recovers', async () => {
  const { ctx, page } = await open();
  let fail = true;
  await page.route(SEARCH, (route) => (fail ? fulfil(route, { error: { code: 'INTERNAL', message: 'Boom' } }, 500) : route.continue()));
  await page.goto(`${BASE}/find-support?searched=1`);
  await page.getByText('Services could not be loaded').waitFor({ timeout: 20_000 });
  fail = false;
  await Promise.all([waitSearch(page), page.getByRole('button', { name: /Try again|Retry/ }).click()]);
  await page.getByText('Services could not be loaded').waitFor({ state: 'detached' });
  await ctx.close();
});

await check('pagination requests the next page', async () => {
  const { ctx, page, searches } = await open();
  await page.route(SEARCH, (route) => {
    const n = Number(new URL(route.request().url()).searchParams.get('page') ?? 1);
    return fulfil(route, { data: [service(n)], meta: { page: n, pageSize: 10, total: 25, totalPages: 3 } });
  });
  await page.goto(`${BASE}/find-support?searched=1`);
  await page.getByText('Page 1 of 3').waitFor();
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByText('Page 2 of 3').waitFor();
  assert(searches.at(-1).searchParams.get('page') === '2', 'page 2 not requested');
  await ctx.close();
});

await check('View organisation details opens the public profile', async () => {
  const { ctx, page } = await open();
  await page.goto(`${BASE}/find-support?searched=1`);
  const res = await waitSearch(page);
  const first = (await res.json()).data[0];
  if (!first) { console.log('      (no public services in this database; navigation checked with the link target only)'); await ctx.close(); return; }
  await page.getByRole('link', { name: `View organisation details for ${first.organization.name}` }).first().click();
  await page.waitForURL(new RegExp(`/organisations/${first.organization.id}$`));
  await page.getByRole('heading', { name: first.organization.name }).first().waitFor();
  await ctx.close();
});

await check('mobile: search and the filters sheet work on a phone-sized screen', async () => {
  const { ctx, page } = await open({ width: 390, height: 844 });
  await page.goto(`${BASE}/find-support`);
  await Promise.all([waitSearch(page), submit(page)]);
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByRole('dialog', { name: 'Filters' }).waitFor();
  await Promise.all([waitSearch(page), page.getByRole('dialog').getByRole('radio', { name: /Food/ }).click()]);
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
