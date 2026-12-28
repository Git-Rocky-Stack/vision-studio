/**
 * Page Object for the Batch panel.
 *
 * Encapsulates selectors and actions for the batch generation workflow.
 */
import type { Page } from '@playwright/test';

export class BatchPage {
  constructor(private page: Page) {}

  // ── Navigation ────────────────────────────────────────────────

  /** Click the Batch nav item in the sidebar */
  async navigateTo() {
    await this.page.getByTestId('nav-generate').click();
    await this.page.getByRole('tab', { name: 'Batch' }).click();
  }

  // ── Selectors ─────────────────────────────────────────────────

  /** One card per prompt in the queue */
  get promptCards() {
    return this.page.getByTestId('batch-prompt-card');
  }

  /** The text of the prompt at `position`, counted from 1 */
  promptInput(position: number) {
    return this.page.getByRole('textbox', { name: `Prompt ${position}`, exact: true });
  }

  /** The "Add Prompt" button */
  get addPromptButton() {
    return this.page.getByRole('button', { name: /add prompt/i });
  }

  // ── Actions ───────────────────────────────────────────────────

  /** Add a prompt to the batch queue */
  async addPrompt(text: string) {
    const position = (await this.promptCards.count()) + 1;
    await this.addPromptButton.click();
    await this.promptInput(position).fill(text);
  }
}
