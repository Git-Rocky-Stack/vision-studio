import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLicensesMarkdown } from './parseLicensesMarkdown';

const SAMPLE = [
  '# Third-Party Licenses',
  '',
  'Vision Studio is MIT licensed (see `LICENSE.txt`).',
  '',
  '## Provisioned AI Models',
  '',
  '- **Stable Diffusion 3.5 Large** (`sd3.5-large`) - [Stability AI Community License](https://stability.ai/community-license-agreement) - Powered by Stability AI',
  '',
  '### Python',
  '',
  '- **PyTorch (torch, torchvision, torchaudio)** - [BSD-3-Clause](https://github.com/pytorch/pytorch/blob/main/LICENSE)',
].join('\n');

describe('parseLicensesMarkdown', () => {
  it('parses headings with levels', () => {
    const blocks = parseLicensesMarkdown(SAMPLE);
    expect(blocks[0]).toEqual({ kind: 'heading', level: 1, text: 'Third-Party Licenses' });
    expect(blocks).toContainEqual({ kind: 'heading', level: 2, text: 'Provisioned AI Models' });
    expect(blocks).toContainEqual({ kind: 'heading', level: 3, text: 'Python' });
  });

  it('parses a model list item into bold + link + text spans', () => {
    const item = parseLicensesMarkdown(SAMPLE).find(
      (b) => b.kind === 'listItem' && b.spans.some((s) => s.kind === 'bold' && s.text.includes('3.5')),
    );
    expect(item).toBeDefined();
    if (item?.kind !== 'listItem') throw new Error('expected list item');
    expect(item.spans).toContainEqual({ kind: 'bold', text: 'Stable Diffusion 3.5 Large' });
    expect(item.spans).toContainEqual({
      kind: 'link',
      text: 'Stability AI Community License',
      url: 'https://stability.ai/community-license-agreement',
    });
    expect(item.spans.some((s) => s.kind === 'text' && s.text.includes('Powered by Stability AI'))).toBe(true);
  });

  it('keeps plain lines as paragraphs and drops blanks', () => {
    const blocks = parseLicensesMarkdown(SAMPLE);
    expect(blocks.some((b) => b.kind === 'paragraph')).toBe(true);
    expect(blocks.every((b) => b.kind !== 'paragraph' || b.spans.length > 0)).toBe(true);
  });

  it('handles CRLF input', () => {
    const blocks = parseLicensesMarkdown('## A\r\n- item\r\n');
    expect(blocks).toHaveLength(2);
  });

  // The generator wraps every model id and the LICENSE pointer in backticks.
  // Left unparsed they reached the About screen as literal backtick characters.
  it('parses inline code into a code span, without the backticks', () => {
    const blocks = parseLicensesMarkdown(SAMPLE);
    const item = blocks.find(
      (b) => b.kind === 'listItem' && b.spans.some((s) => s.kind === 'code'),
    );
    if (item?.kind !== 'listItem') throw new Error('expected a list item with inline code');
    expect(item.spans).toContainEqual({ kind: 'code', text: 'sd3.5-large' });

    const paragraph = blocks.find((b) => b.kind === 'paragraph');
    if (paragraph?.kind !== 'paragraph') throw new Error('expected the preamble paragraph');
    expect(paragraph.spans).toContainEqual({ kind: 'code', text: 'LICENSE.txt' });

    const everyText = blocks.flatMap((b) =>
      b.kind === 'heading' ? [b.text] : b.spans.map((s) => s.text),
    );
    expect(everyText.join('')).not.toContain('`');
  });

  it('renders the shipped Non-commercial use only section as a heading, a sentence and a linked item', () => {
    // The real file the About > Licenses screen shows (backend/foundry/notices.py).
    const shipped = readFileSync(resolve(__dirname, '../../../THIRD-PARTY-LICENSES.md'), 'utf8');
    const blocks = parseLicensesMarkdown(shipped);
    const start = blocks.findIndex((b) => b.kind === 'heading' && b.text === 'Non-commercial use only');
    expect(start).toBeGreaterThan(0);
    const [heading, intro, item] = blocks.slice(start, start + 3);
    expect(heading).toEqual({ kind: 'heading', level: 2, text: 'Non-commercial use only' });
    expect(intro.kind).toBe('paragraph');
    if (item.kind !== 'listItem') throw new Error('expected the OpenPose list item');
    expect(item.spans).toContainEqual({ kind: 'bold', text: 'OpenPose Annotator' });
    expect(item.spans).toContainEqual({ kind: 'code', text: 'annotator-openpose' });
    expect(item.spans).toContainEqual({
      kind: 'link',
      text: 'CMU OpenPose Non-Commercial License',
      url: 'https://github.com/CMU-Perceptual-Computing-Lab/openpose/blob/master/LICENSE',
    });
    expect(item.spans.map((span) => span.text).join('')).toContain(
      'It may be used for non-commercial purposes only; commercial use requires a license from Carnegie Mellon University.',
    );
  });
});
