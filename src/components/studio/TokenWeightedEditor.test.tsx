import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TokenWeightedEditor } from './TokenWeightedEditor';

afterEach(cleanup);

function renderEditor(value: string) {
  render(<TokenWeightedEditor label="Prompt" value={value} onChange={vi.fn()} />);
}

describe('TokenWeightedEditor', () => {
  // The highlight reads as "this is weighted", and the built-in engine has no
  // weight parser: the marks reach the model as text.
  it.each(['a (red:1.4) door', 'a ((red)) door', 'a [red] door'])('says weights are plain text here: %s', (value) => {
    renderEditor(value);
    expect(screen.getByText(/The built-in engine reads weight marks as plain text/)).toBeInTheDocument();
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
