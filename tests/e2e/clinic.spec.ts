import { column, dialog, expect, NIGHT, test, tile } from './fixtures.ts';

test('the panel leads with what is holding the deal up', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /^NorthStar/ }).click();
  const panel = dialog(page);
  await expect(panel.getByText('Counsel flagged clause 8')).toBeVisible();
  await expect(panel.getByText('day 4 of 6')).toBeVisible();
  await expect(panel.getByText('Opened, not signed')).toBeVisible();
  await expect(panel.getByText('Executive Director · texts allowed')).toBeVisible();

  await panel.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(panel.getByText('Nothing. It is inside its stage clock')).toBeVisible();
});

test('adds a note that blocks the deal', async ({ page }) => {
  await page.goto('/clinics/cascade');
  await page.getByRole('button', { name: 'Note' }).click();
  await page.getByLabel('Note headline').fill('Budget frozen until January');
  await page.getByLabel('This is holding it up').check();
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('heading', { name: 'Budget frozen until January' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the board' }).click();
  await expect(tile(page, 'Cascade').getByText('Budget frozen until January')).toBeVisible();
});

test('saves discovery figures, which replace the quote on the tile', async ({ page }) => {
  await page.goto('/clinics/soundbridge');
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Active clients').fill('40');
  await page.getByLabel('Running on').fill('Paper');
  await page.getByLabel('Mobile').fill('12');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('That is not a ten-digit US number')).toBeVisible();
  await page.getByLabel('Mobile').fill('(425) 555-0142');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Back to the board' }).click();
  await expect(tile(page, 'Sound Bridge').getByText('40 clients · on Paper')).toBeVisible();
});

test('marks a clinic won', async ({ page }) => {
  await page.goto('/clinics/northstar');
  await page.getByRole('button', { name: 'Mark won' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(column(page, 'Closed Won').getByText('NorthStar')).toBeAttached();
});

test('changes stage from the panel, and sets a revisit date on a lost clinic', async ({ page }) => {
  await page.goto('/clinics/coastal');
  await page.getByLabel('Stage').selectOption('Closed Lost');
  const date = page.getByLabel('Bring it back to Inquiry on');
  await date.fill('2031-03-03');
  await date.blur();
  await expect(page.getByText('It comes back on its own')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the board' }).click();
  await expect(tile(page, 'Coastal').getByText('Revisit Mar 2031')).toBeAttached();
});

test('sends the agreement, and the clinic opens and signs it', async ({ page, context }) => {
  await page.goto('/clinics/meridian');
  await page.getByRole('button', { name: 'Send the agreement' }).click();
  await expect(page.getByText('Sent, not opened')).toBeVisible();

  const [clinic] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open the page they were sent' }).click(),
  ]);
  await expect(clinic.getByText('Prepared for Meridian Behavior Health')).toBeVisible();
  await clinic.getByLabel('Type your full name to sign').fill('Samir Haddad');
  await clinic.getByRole('button', { name: 'Sign agreement' }).click();
  await expect(clinic.getByText('Samir Haddad signed for Meridian')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Contract signed by Samir Haddad')).toBeVisible();
  await expect(page.getByText('Contract opened, not submitted')).toHaveCount(1);
});

test('no consent: writing is off until the contact opts in', async ({ page, context }) => {
  await page.goto('/clinics/evergreen/compose/sms');
  await expect(page.getByText('No SMS consent on file')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Request opt-in' }).click();

  const [clinic] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open the page they were sent' }).first().click(),
  ]);
  await clinic.getByRole('button', { name: 'Yes, you can text me' }).click();
  await expect(clinic.getByRole('heading', { name: 'You’re opted in' })).toBeVisible();

  await page.goto('/clinics/evergreen/compose/sms');
  await expect(page.getByText('Consent on file — confirmed the opt-in email')).toBeVisible();
});

test('consent on file: a template fills in, counts segments, and sends', async ({ page }) => {
  await page.goto('/clinics/soundbridge/compose/sms');
  const message = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send' });
  await expect(send).toBeDisabled();
  await message.fill('My own words');
  await expect(page.getByText('12 chars · 1 segment')).toBeVisible();

  await page.getByRole('button', { name: 'Quick nudge' }).click();
  await expect(message).toHaveValue(/^Hi Dana, Maya from Therapz.*Reply STOP to opt out$/);
  await page.getByRole('button', { name: 'Quick nudge' }).click();
  await expect(message).toHaveValue('My own words');

  await send.click();
  await expect(page.getByText('Text sent to Dana')).toBeVisible();
});

test('quiet hours: the text is queued for the morning', async ({ page }) => {
  await page.goto(`${NIGHT}/clinics/northstar/compose/sms`);
  await expect(page.getByText(/Quiet hours — .* in Sacramento/)).toBeVisible();
  await page.getByRole('textbox').fill('Counsel is fine with 90 days.');
  await page.getByRole('button', { name: 'Queue for 8:00 AM' }).click();
  await expect(page.getByText('Text queued for 8:00 AM their time')).toBeVisible();
});

test('email has no consent gate', async ({ page }) => {
  await page.goto('/clinics/evergreen');
  await page.getByRole('link', { name: 'Email', exact: true }).click();
  await expect(page.getByText('Sends as Maya, not as no-reply')).toBeVisible();
  await page.getByRole('button', { name: 'Contract nudge' }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Sent: Re: Service Agreement')).toBeVisible();
});

test('an unknown clinic says so and leads back to the board', async ({ page }) => {
  await page.goto('/clinics/nobody');
  await expect(page.getByText('That clinic is not on the board.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
});
