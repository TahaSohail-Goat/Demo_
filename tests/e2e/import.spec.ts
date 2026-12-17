import { column, dialog, expect, sample, test } from './fixtures.ts';

const fileInput = 'input[type=file]';

test('adds one clinic, naming the fields that need fixing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Add clinic' }).click();
  await expect(page.getByLabel('Clinic name')).toBeFocused();
  await page.getByLabel('State').fill('Washington');
  await page.getByRole('button', { name: 'Add clinic' }).click();
  await expect(page.getByText('Every clinic needs a name')).toBeVisible();
  await expect(page.getByText('is not a two-letter state')).toBeVisible();

  await page.getByLabel('Clinic name').fill('Harbor Light ABA');
  await page.getByLabel('State').fill('WA');
  await page.getByLabel('Source (required)').selectOption('Website');
  await page.getByLabel('Notes').fill('Wants a demo in January');
  await page.getByRole('button', { name: 'Add clinic' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Harbor Light ABA' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(column(page, 'Inquiry').getByText('Wants a demo in January')).toBeVisible();
});

test('downloads the template', async ({ page }) => {
  await page.goto('/add/bulk');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download .xlsx' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('therapz-clinic-template.xlsx');
});

test('refuses a renamed column, then takes the good rows from a mixed sheet', async ({ page }) => {
  await page.goto('/add/bulk');
  await page.locator(fileInput).setInputFiles(sample('3-renamed-column.xlsx'));
  await expect(page.getByRole('alert')).toContainText('Column B should be “City” but is “Town”');

  await page.locator(fileInput).setInputFiles(sample('1-problems-found.xlsx'));
  await expect(page.getByText('2 of 5 rows are ready to import')).toBeVisible();
  await expect(page.getByText('2 ready · 1 already here · 2 need fixing')).toBeVisible();
  const [failed] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'download just the failed rows' }).click(),
  ]);
  expect(failed.suggestedFilename()).toBe('therapz-failed-rows.xlsx');

  await page.getByRole('button', { name: 'Import the 2 clean rows' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(column(page, 'Inquiry').getByText('Cedar Grove Behavioral')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(17);
});

test('imports a clean sheet', async ({ page }) => {
  await page.goto('/add/bulk');
  await page.locator(fileInput).setInputFiles(sample('2-clean-file.xlsx'));
  await expect(page.getByText('All 5 rows match the template')).toBeVisible();
  await expect(
    page.getByText(/5 ready · split across (Alex and Priya|Priya and Alex)/),
  ).toBeVisible();
  await expect(page.getByText('postcode kept its leading zero')).toBeVisible();
  await page.getByRole('button', { name: 'Import 5 clinics' }).click();
  await expect(page.getByRole('article')).toHaveCount(20);
});
