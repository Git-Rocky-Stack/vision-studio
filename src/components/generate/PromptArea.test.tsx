import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PromptArea } from './PromptArea';

function renderPromptArea(prompt: string) {
  return render(
    <PromptArea
      prompt={prompt}
      onPromptChange={vi.fn()}
      negativePrompt=""
      onNegativePromptChange={vi.fn()}
      generationType="image"
      isFavorited={false}
      onRandomize={vi.fn()}
      onEnhance={vi.fn()}
      onShowHistory={vi.fn()}
      onToggleFavorite={vi.fn()}
    />,
  );
}

afterEach(cleanup);

describe('PromptArea', () => {
  // A bare "0" beside the label read as an unexplained number.
  it('shows no count while the prompt is empty', () => {
    renderPromptArea('');
    expect(screen.queryByText(/characters?$/)).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('labels the count once there is text, in the right number', () => {
    const { rerender } = renderPromptArea('a');
    expect(screen.getByText('1 character')).toHaveClass('data-mono');

    rerender(
      <PromptArea
        prompt="a red fox"
        onPromptChange={vi.fn()}
        negativePrompt=""
        onNegativePromptChange={vi.fn()}
        generationType="image"
        isFavorited={false}
        onRandomize={vi.fn()}
        onEnhance={vi.fn()}
        onShowHistory={vi.fn()}
        onToggleFavorite={vi.fn()}
      />,
    );
    expect(screen.getByText('9 characters')).toBeInTheDocument();
  });

  // A live region here announced every keystroke to a screen reader.
  it('does not announce the count on every keystroke', () => {
    renderPromptArea('a red fox');
    expect(screen.getByText('9 characters')).not.toHaveAttribute('aria-live');
  });
});
