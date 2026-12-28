/**
 * E2E: the Generate page with no AI backend running.
 *
 * Requires a built app (`npm run build`); skips if the build is missing. A run
 * that completes is covered with a mock backend in generate-completion.spec.ts.
 */
import { test, expect } from '../e2e/fixtures/electron.fixture';
import { GeneratePage } from './pages/generate.page';
import { SidebarPage } from './pages/sidebar.page';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAIN_ENTRY = path.resolve(__dirname, '../../dist-electron/main.mjs');

test.describe('Generate - Happy Path', () => {
  test.skip(!fs.existsSync(MAIN_ENTRY), 'Skipped: run `npm run build` first');

  test('app launches and shows the Generate panel by default', async ({ page }) => {
    const sidebar = new SidebarPage(page);

    // The default active panel should be "generate"
    const activePanel = await sidebar.getActivePanel();
    expect(activePanel).toBe('generate');
  });

  test('generate button is disabled when prompt is empty', async ({ page }) => {
    const generate = new GeneratePage(page);

    // Prompt should be empty by default
    await expect(generate.promptInput).toHaveValue('');

    // Generate button should be disabled
    const disabled = await generate.expectGenerateDisabled();
    expect(disabled).toBe(true);
  });

  test('typing a prompt enables the generate button', async ({ page }) => {
    const generate = new GeneratePage(page);

    await generate.setPrompt('A beautiful sunset over the ocean');

    // Generate button should now be enabled
    const disabled = await generate.expectGenerateDisabled();
    expect(disabled).toBe(false);
  });

  test('Generate without a backend says why nothing ran, and keeps the prompt', async ({ page }) => {
    const generate = new GeneratePage(page);
    const prompt = 'A cinematic portrait in golden hour light';

    await generate.setPrompt(prompt);
    await generate.clickGenerate();

    await expect(page.getByRole('alert').filter({ hasText: 'The AI backend is not running' })).toBeVisible();
    await expect(generate.progressBar).toHaveCount(0);
    await expect(generate.promptInput).toHaveValue(prompt);
    await expect(generate.generateButton).toBeEnabled();
  });

  test('sidebar navigation works between panels', async ({ page }) => {
    const sidebar = new SidebarPage(page);

    // Navigate to Settings
    await sidebar.navigateTo('settings');
    expect(await sidebar.getActivePanel()).toBe('settings');

    // Navigate to Assets
    await sidebar.navigateTo('assets');
    expect(await sidebar.getActivePanel()).toBe('assets');

    // Navigate back to Generate
    await sidebar.navigateTo('generate');
    expect(await sidebar.getActivePanel()).toBe('generate');
  });

  test('with no model installed, the model selector leads to the Foundry', async ({ page }) => {
    const generate = new GeneratePage(page);
    const sidebar = new SidebarPage(page);

    await expect(generate.modelSelector).toHaveText('Open Foundry');
    await generate.modelSelector.click();

    expect(await sidebar.getActivePanel()).toBe('foundry');
  });
});
