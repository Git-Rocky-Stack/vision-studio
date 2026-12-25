import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TokenWeightedEditor } from './TokenWeightedEditor';

afterEach(cleanup);

function renderEditor(value: string) {
  render(<TokenWeightedEditor label="Prompt" value={value} onChange={vi.fn()} />);
}

describe('TokenWeightedEditor', () => {
  it.each(['a (red:1.4) door', 'a ((red)) door', 'a [red] door'])('says where weights work: %s', (value) => {
    renderEditor(value);
    expect(
      screen.getByText(
        'Weights work on the built-in engine and ComfyUI. OpenRouter and HuggingFace read the marks as plain text.',
      ),
    ).toBeInTheDocument();
  });

  it('draws the highlight over the text as typed, marks included', () => {
    const value = 'a (red (big:1.4) door) at [night]';
    const { container } = render(<TokenWeightedEditor label="Prompt" value={value} onChange={vi.fn()} />);
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent(value, { normalizeWhitespace: false });
  });

  it('says nothing about weights when the prompt has none', () => {
    renderEditor('a red door');
    expect(screen.queryByText(/weight marks/)).not.toBeInTheDocument();
  });

  it('does not advise weighting terms to get under the token limit', () => {
    renderEditor('word '.repeat(90));
    expect(screen.getByText(/Over the token limit/)).toHaveTextContent(
      'Over the token limit. SD 1.5 and SDXL ignore the words past it, so shorten the prompt.',
    );
  });
});
