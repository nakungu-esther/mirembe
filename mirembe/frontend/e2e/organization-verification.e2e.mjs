import { chromium } from 'playwright-core';

// Use an isolated app/database with an existing pending NGO and a platform administrator.
const base = process.env.E2E_BASE_URL;
const applicant = process.env.E2E_NGO_EMAIL;
const admin = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_VERIFICATION_PASSWORD;
const id = process.env.E2E_ORGANIZATION_ID;
if (!base || !applicant || !admin || !password || !id || !process.env.E2E_ISOLATED_VERIFICATION_DB) {
  throw new Error('Configure the isolated verification fixtures and URL before running this test.');
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
async function login(page, email) {
  await page.goto(base + '/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => url.pathname !== '/login', { timeout: 20000 });
}

try {
  const applicantPage = await browser.newPage();
  await login(applicantPage, applicant);
  await applicantPage.goto(base + '/ngo/verification');
  await applicantPage.getByRole('heading', { name: 'Verification checks' }).waitFor();
  await applicantPage.getByRole('link', { name: 'Official source' }).first().waitFor();
  await applicantPage.getByRole('button', { name: 'Request URSB check' }).click();
  await applicantPage.getByText(/^manual confirmation required$/i).waitFor();
  await applicantPage.getByLabel('Verification evidence').selectOption('NGO_CERTIFICATE');
  await applicantPage.getByLabel('Number printed on the document').fill('BROWSER-BUREAU-1');
  await applicantPage.getByLabel('Private file').setInputFiles({
    name: 'browser-evidence.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII=', 'base64'),
  });
  const attachment = applicantPage.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/verification/documents') && response.request().method() === 'POST');
  await applicantPage.getByRole('button', { name: 'Upload evidence' }).click();
  if (!(await attachment).ok()) throw new Error('The evidence could not be attached.');
  await applicantPage.getByRole('heading', { name: 'Uploaded evidence' }).waitFor();
  console.log('Applicant can request reviewer-assisted URSB lookup and upload private evidence.');

  const adminPage = await browser.newPage();
  await login(adminPage, admin);
  await adminPage.goto(base + '/admin/organisations/' + id);
  await adminPage.getByRole('heading', { name: 'Verification checks' }).waitFor();
  if (!(await adminPage.getByRole('button', { name: 'Verify', exact: true }).isDisabled())) {
    throw new Error('Approval was enabled while authority checks were incomplete.');
  }
  const certificate = adminPage.getByRole('listitem').filter({ has: adminPage.getByRole('heading', { name: 'NGO Bureau certificate' }) });
  await certificate.getByRole('button', { name: 'Record authority check' }).click();
  await certificate.getByLabel('Result', { exact: true }).selectOption('DOCUMENTS_REQUESTED');
  await certificate.getByLabel('Reason and what you checked').fill('Ask the applicant for a clearer certificate copy.');
  await certificate.getByRole('button', { name: 'Save authority decision' }).click();
  await certificate.getByText('Ask the applicant for a clearer certificate copy.').waitFor();
  await adminPage.getByRole('heading', { name: 'Verification history' }).waitFor();
  console.log('Administrator can request further evidence and incomplete verification blocks approval.');
} finally {
  await browser.close();
}
