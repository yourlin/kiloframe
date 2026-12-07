import { expect, test } from '@playwright/test';
import { expectImageLoaded, fixture, unique } from './helpers.ts';

test('cast: create a character and upload its main reference image', async ({ page }) => {
  const name = unique('E2E cast');
  await page.goto('/characters');
  // The header button (the cards are buttons named after their character)
  await page.getByRole('main').getByRole('button', { name: 'New character' }).first().click();

  // The new character opens in its editor
  const editor = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Delete character' }) });
  await editor.getByRole('textbox', { name: 'Name' }).fill(name);
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await expect(editor.getByText('No images yet')).toBeVisible();
  // The images section's upload (the first Upload button is the voice sample's)
  const chooser = page.waitForEvent('filechooser');
  await editor.getByRole('button', { name: 'Upload' }).last().click();
  await (await chooser).setFiles(fixture('e2e-cast.png'));
  await expect(editor.getByText('No images yet')).toBeHidden();
  const img = editor.locator('.char-image img').first();
  await expectImageLoaded(img);
  // Character files belong to the user, not to a project
  await expect(img).toHaveAttribute('src', /^\/media\/u\//);
  await expect(editor.getByText('Main reference', { exact: true }).last()).toBeVisible();
  await editor.getByRole('button', { name: 'Close' }).click();

  // The card shows the main reference
  const card = page.getByRole('button', { name: new RegExp(name) });
  await expectImageLoaded(card.getByRole('img', { name }));
});
