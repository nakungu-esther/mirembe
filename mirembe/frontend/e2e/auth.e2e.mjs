// End-to-end check of authentication and organisation verification, through the real UI,
// the real Express API and a real PostgreSQL database. Nothing is mocked.
//
//   E2E_BASE_URL     frontend URL (default http://localhost:5174)
//   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD   an existing administrator in that database
//   E2E_ACCESS_TTL   the backend's ACCESS_TOKEN_TTL_SECONDS (keep it short, e.g. 8, so expiry is testable)
//   CHROME_PATH      a Chrome/Chromium executable
//
// Run: node e2e/auth.e2e.mjs
import { chromium } from 'playwright-core';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174';
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };
const TTL = Number(process.env.E2E_ACCESS_TTL ?? 8);
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!ADMIN.email || !ADMIN.password) throw new Error('Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

const run = Date.now().toString(36);
const PASSWORD = 'E2eTest2026';
const orgs = {
  NGO: { name: `E2E Relief NGO ${run}`, email: `ngo-${run}@e2e.test`, user: `ngo.user-${run}@e2e.test` },
  CBO: { name: `E2E Community CBO ${run}`, email: `cbo-${run}@e2e.test`, user: `cbo.user-${run}@e2e.test` },
};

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
const expectUrl = async (page, re, timeout = 10_000) => page.waitForURL(re, { timeout });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const newPage = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  return { ctx, page: await ctx.newPage() };
};

async function login(page, email, password) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function register(page, type, o) {
  await page.goto(`${BASE}/register`);
  await page.getByRole('radio', { name: type === 'NGO' ? /Non-Governmental/ : /Community-Based/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Organisation name').fill(o.name);
  await page.getByLabel(/Registration number/).fill(`REG-${type}-${run}`);
  await page.getByRole('combobox', { name: /Head office district/ }).click();
  await page.getByPlaceholder('Search districts…').fill('Gulu');
  await page.getByRole('option', { name: 'Gulu', exact: true }).click();
  await page.getByLabel('Organisation email').fill(o.email);
  await page.getByLabel('Phone number').fill('+256 700 123456');
  await page.getByLabel('Physical address').fill('Plot 12, Gulu Road');
  await page.getByLabel('What does your organisation do?').fill('We support vulnerable households in Gulu district with essential services.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Contact person').fill('Grace Akello');
  await page.getByLabel('Your full name').fill(`${type} Coordinator`);
  await page.getByLabel('Your sign-in email').fill(o.user);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Review').first().waitFor();
  await page.getByRole('button', { name: 'Register organisation' }).click();
  await page.getByRole('heading', { name: 'Registration received' }).waitFor({ timeout: 15_000 });
}

console.log(`\nMirembe authentication E2E against ${BASE} (run ${run})\n`);

// ---------------------------------------------------------------- Public / anonymous
{
  const { ctx, page } = await newPage();
  await check('protected route redirects an anonymous visitor to /login', async () => {
    await page.goto(`${BASE}/admin/dashboard`);
    await expectUrl(page, /\/login$/);
  });
  await check('login form validates input before calling the API', async () => {
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByText('Enter your email address').waitFor();
    await page.getByText('Enter your password').waitFor();
  });
  await check('invalid credentials show a clear error and stay on /login', async () => {
    await login(page, ADMIN.email, 'Wrong-password-1');
    await page.getByRole('alert').filter({ hasText: 'do not match an active account' }).waitFor();
    if (!page.url().endsWith('/login')) throw new Error('left the login page');
  });
  await check('registration form validates each step', async () => {
    await page.goto(`${BASE}/register`);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Choose the type of organisation').waitFor();
    await page.getByRole('radio', { name: /Non-Governmental/ }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Organisation name is required').waitFor();
    await page.getByText('Choose a district').waitFor();
  });
  await check('registration page offers no administrator option', async () => {
    const radios = await page.getByRole('radio').allTextContents().catch(() => []);
    if (radios.some((t) => /admin/i.test(t))) throw new Error('admin option present');
  });
  await ctx.close();
}

// ---------------------------------------------------------------- Registration
for (const type of ['NGO', 'CBO']) {
  const { ctx, page } = await newPage();
  await check(`a ${type} registers its organisation and account (pending confirmation shown)`, async () => {
    await register(page, type, orgs[type]);
    await page.getByText('Status: pending verification').waitFor();
  });
  await check(`duplicate ${type} sign-in email is rejected on the right step`, async () => {
    await page.goto(`${BASE}/register`);
    const dup = { ...orgs[type], name: `${orgs[type].name} again`, email: `dup-${type}-${run}@e2e.test` };
    await register(page, type, dup).catch(() => {});
    await page.getByText('An account with this email already exists').waitFor({ timeout: 10_000 });
  });
  await ctx.close();
}

// ---------------------------------------------------------------- Pending organisation
{
  const { ctx, page } = await newPage();
  await check('pending NGO signs in and is held in its registration area', async () => {
    await login(page, orgs.NGO.user, PASSWORD);
    await expectUrl(page, /\/ngo\/verification$/);
    await page.getByText('Waiting for an administrator').waitFor();
  });
  await check('pending NGO cannot open operational pages', async () => {
    await page.goto(`${BASE}/ngo/incoming-referrals`);
    await expectUrl(page, /\/ngo\/verification$/);
  });
  await check("an NGO cannot open the admin or CBO workspace", async () => {
    await page.goto(`${BASE}/admin/dashboard`);
    await expectUrl(page, /\/ngo\//);
    await page.goto(`${BASE}/cbo/dashboard`);
    await expectUrl(page, /\/ngo\//);
  });
  await check('pending NGO adds a verification document', async () => {
    await page.goto(`${BASE}/ngo/verification`);
    await page.getByRole('button', { name: 'Add document' }).click();
    await page.getByRole('combobox', { name: 'Document type' }).click();
    await page.getByRole('option', { name: 'Registration certificate' }).click();
    await page.getByLabel('Title').fill('NGO Bureau certificate');
    await page.getByLabel('Document number or secure link').fill(`INDR-${run}`);
    await page.getByRole('button', { name: 'Save document' }).click();
    await page.getByText(`INDR-${run}`).waitFor();
  });
  await check('session survives a browser refresh', async () => {
    await page.reload();
    await expectUrl(page, /\/ngo\/verification$/);
    await page.getByText('NGO Bureau certificate').waitFor();
  });
  await check('access token is silently refreshed after it expires', async () => {
    await sleep((TTL + 2) * 1000);
    await page.getByRole('button', { name: 'Check status' }).click();
    await sleep(1500);
    await page.getByText('NGO Bureau certificate').waitFor();
    if (!page.url().includes('/ngo/verification')) throw new Error(`unexpected ${page.url()}`);
  });
  await check('logout ends the session; protected pages need sign-in again', async () => {
    await page.getByRole('button', { name: /NGO Coordinator/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click();
    await expectUrl(page, /\/login$/);
    await page.goto(`${BASE}/ngo/dashboard`);
    await expectUrl(page, /\/login$/);
    const r = await page.request.post(`${BASE}/api/auth/refresh`);
    if (r.status() !== 401) throw new Error(`refresh after logout returned ${r.status()}`);
  });
  await ctx.close();
}

// ---------------------------------------------------------------- Administrator approval
{
  const { ctx, page } = await newPage();
  await check('administrator signs in and lands on /admin/dashboard', async () => {
    await login(page, ADMIN.email, ADMIN.password);
    await expectUrl(page, /\/admin\/dashboard$/);
  });
  for (const type of ['NGO', 'CBO']) {
    await check(`administrator reviews and verifies the ${type}`, async () => {
      await page.goto(`${BASE}/admin/verification-monitoring`);
      await page.getByRole('link', { name: orgs[type].name }).click();
      await expectUrl(page, /\/admin\/organisations\//);
      if (type === 'NGO') await page.getByText(`INDR-${run}`).waitFor();
      await page.getByRole('button', { name: 'Start review' }).click();
      await page.getByText('Under review').first().waitFor();
      await page.getByRole('button', { name: 'Verify', exact: true }).click();
      await page.getByRole('button', { name: 'Verify organisation' }).click();
      await page.getByText(`${orgs[type].name} is verified`).waitFor();
    });
  }
  await ctx.close();
}

// ---------------------------------------------------------------- Approved users
for (const type of ['NGO', 'CBO']) {
  const { ctx, page } = await newPage();
  const base = type.toLowerCase();
  await check(`approved ${type} signs in to its operational dashboard`, async () => {
    await login(page, orgs[type].user, PASSWORD);
    await expectUrl(page, new RegExp(`/${base}/dashboard$`));
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    const listPath = type === 'NGO' ? 'incoming-referrals' : 'assigned-reports';
    await page.goto(`${BASE}/${base}/${listPath}`);
    await expectUrl(page, new RegExp(`/${base}/${listPath}$`));
  });
  if (type === 'CBO') {
    await check('expired session (refresh revoked elsewhere) sends the user to sign in', async () => {
      // Sign out of all devices from a second browser: this browser's refresh session is revoked too.
      const other = await newPage();
      await login(other.page, orgs.CBO.user, PASSWORD);
      await expectUrl(other.page, /\/cbo\/dashboard$/);
      await other.page.getByRole('button', { name: /CBO Coordinator/ }).click();
      await other.page.getByRole('menuitem', { name: 'Sign out of all devices' }).click();
      await other.page.getByRole('button', { name: 'Sign out everywhere' }).click();
      await expectUrl(other.page, /\/login$/);
      await other.ctx.close();
      await sleep((TTL + 2) * 1000);
      await page.getByRole('link', { name: 'Assigned reports' }).click();
      await expectUrl(page, /\/login$/, 15_000);
      await page.getByText('Your session has expired').waitFor();
    });
  }
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
