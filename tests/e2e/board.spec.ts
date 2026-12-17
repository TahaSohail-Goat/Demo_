import type { Page } from '@playwright/test';
import { column, dialog, expect, test, tile } from './fixtures.ts';

async function drag(page: Page, name: string, to: string) {
  const from = (await tile(page, name).boundingBox())!;
  const target = (await column(page, to).boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 3 });
  await page.mouse.move(target.x + 130, target.y + 120, { steps: 8 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('article')).toHaveCount(15);
});

test('shows ten stages and the headline counts', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(10);
  await expect(page.getByText('12 open · 6 past their stage clock · 3 waiting')).toBeVisible();
});

test('filters by scope, source and search', async ({ page }) => {
  const cards = page.getByRole('article');
  await page.getByRole('button', { name: 'Mine' }).click();
  await expect(cards).toHaveCount(5);
  await page.getByRole('button', { name: /Unassigned/ }).click();
  await expect(cards).toHaveCount(3);
  await page.getByRole('button', { name: 'Everyone' }).click();
  await page.getByRole('button', { name: 'Facebook' }).click();
  await expect(cards).toHaveCount(3);
  await page.getByRole('button', { name: 'All', exact: true }).click();

  const search = page.getByRole('searchbox');
  await search.fill('alvarez');
  await expect(cards).toHaveCount(1);
  await search.fill('spokane');
  await expect(tile(page, 'Anchor Point Behavioral')).toBeVisible();
  await search.fill('zzz');
  await expect(page.getByText('No match')).toHaveCount(10);
});

test('drags a tile to another stage and it stays there', async ({ page }) => {
  await drag(page, 'Cedar Summit ABA', 'Demo Scheduled');
  const moved = column(page, 'Demo Scheduled').getByText('Cedar Summit ABA');
  await expect(moved).toBeVisible();
  await expect(tile(page, 'Cedar Summit ABA').getByText('0d')).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  await page.reload();
  await expect(moved).toBeVisible();
});

test('dragging across the seam asks for an owner', async ({ page }) => {
  await drag(page, 'Cedar Summit ABA', 'Demo Completed');
  await expect(page.getByRole('heading', { name: 'Assign an account executive' })).toBeVisible();
  await page.getByRole('button', { name: 'Assign and notify' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Dev has Cedar Summit' })).toBeVisible();
  await expect(tile(page, 'Cedar Summit ABA').getByTitle('Dev Kapoor · AE')).toBeVisible();
});

test('scrolls the board while a tile is held at its edge, and Escape cancels', async ({ page }) => {
  const from = (await tile(page, 'Bright Steps ABA').boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(1430, 400, { steps: 5 });
  await expect
    .poll(() => page.getByRole('main').evaluate((board) => board.scrollLeft))
    .toBeGreaterThan(600);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(column(page, 'Inquiry').getByText('Bright Steps ABA')).toBeAttached();
});

test('arrow keys move the focused clinic and keep it focused', async ({ page }) => {
  const link = page.getByRole('link', { name: /^Bright Steps ABA/ });
  await link.focus();
  await page.keyboard.press('ArrowRight');
  await expect(column(page, 'Call or Email').getByText('Bright Steps ABA')).toBeVisible();
  await expect(link).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(column(page, 'Inquiry').getByText('Bright Steps ABA')).toBeVisible();
});

test('puts the tile back when the server refuses the move', async ({ page }) => {
  await page.route('**/stage', (route) =>
    route.fulfill({ status: 500, json: { error: 'Something went wrong on our side. Try again.' } }),
  );
  await page.getByRole('link', { name: /^Bright Steps ABA/ }).press('ArrowRight');
  await expect(page.getByRole('alert')).toContainText('Something went wrong');
  await expect(column(page, 'Inquiry').getByText('Bright Steps ABA')).toBeVisible();
});

test('assigns from the tile, to a person or back to the pool', async ({ page }) => {
  await page.getByRole('link', { name: 'Assign AE to Sunrise' }).click();
  await expect(page.getByText('Dev Kapoor — carrying the fewest open deals')).toBeVisible();
  await page.getByRole('radio', { name: /Jon Weiss/ }).check();
  await expect(page.getByText(/Goes to Jon — back/)).toBeVisible();
  await page.getByRole('radio', { name: /Send it back/ }).check();
  await expect(page.getByRole('button', { name: 'Unassign', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /Maya Reyes/ }).check();
  await page.getByRole('button', { name: 'Assign and notify' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(tile(page, 'Sunrise').getByTitle('Maya Reyes · AE')).toBeVisible();
  await expect(tile(page, 'Sunrise').getByText('no account owner')).toBeHidden();
});

test('explains how to read a card', async ({ page }) => {
  await page.getByRole('link', { name: 'How to read a card' }).click();
  await expect(dialog(page).getByText('The handoff gap.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});
