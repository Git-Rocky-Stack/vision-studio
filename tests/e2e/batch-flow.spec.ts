/**
 * E2E: the Batch prompt queue. No backend is started, so no batch is run here.
 */
import { test, expect } from '../e2e/fixtures/electron.fixture';
import { BatchPage } from './pages/batch.page';
import { SidebarPage } from './pages/sidebar.page';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAIN_ENTRY = path.resolve(__dirname, '../../dist-electron/main.mjs');

test.describe('Batch Generation Flow', () => {
  test.skip(!fs.existsSync(MAIN_ENTRY), 'Skipped: run `npm run build` first');

  test('navigating to Batch panel shows batch UI', async ({ page }) => {
    const sidebar = new SidebarPage(page);

    await sidebar.navigateTo('batch');
    expect(await sidebar.getActivePanel()).toBe('batch');

    await expect(page.getByTestId('batch-panel')).toBeVisible();
    // Nothing to export or delete yet, and the panel says so.
    await expect(page.getByText('Export and delete appear once the batch has results.')).toBeVisible();
    await expect(page.getByTestId('batch-results-toolbar')).toHaveCount(0);
  });

  test('can add multiple prompts to the batch queue', async ({ page }) => {
    const sidebar = new SidebarPage(page);
    const batch = new BatchPage(page);

    await sidebar.navigateTo('batch');

    const before = await batch.promptCards.count();
    await batch.addPrompt('a red fox');
    await batch.addPrompt('a grey owl');
    await expect(batch.promptCards).toHaveCount(before + 2);

    // The queue is kept while another page is open.
    await sidebar.navigateTo('settings');
    await sidebar.navigateTo('batch');
    await expect(batch.promptCards).toHaveCount(before + 2);
    await expect(batch.promptInput(before + 1)).toHaveValue('a red fox');
    await expect(batch.promptInput(before + 2)).toHaveValue('a grey owl');
  });
});
