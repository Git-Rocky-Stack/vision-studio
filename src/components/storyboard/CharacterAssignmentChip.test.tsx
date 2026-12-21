import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CharacterAssignmentChip } from './CharacterAssignmentChip';

describe('CharacterAssignmentChip', () => {
  beforeEach(cleanup);

  it('renders character name', () => {
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={['face', 'body']}
      />
    );
    expect(screen.getByText('Captain Nova')).toBeInTheDocument();
  });

  it('renders feature lock badges', () => {
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={['face', 'body']}
      />
    );
    // A count in words, with the features named for the tooltip and screen
    // readers, instead of single-letter badges.
    const locks = screen.getByTestId('character-chip-locks');
    expect(locks).toHaveTextContent('2 locked: Face, Body');
    expect(locks).toHaveAttribute('title', 'Locked: Face, Body');
  });

  it('does not render feature badges when none are locked', () => {
    render(
      <CharacterAssignmentChip
        name="Shadow Agent"
        color="#6c5ce7"
        lockedFeatures={[]}
      />
    );
    expect(screen.queryByTestId('character-chip-locks')).not.toBeInTheDocument();
  });

  it('renders remove button when onRemove is provided', () => {
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={[]}
        onRemove={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /remove captain nova/i })).toBeInTheDocument();
  });

  it('does not render remove button when onRemove is not provided', () => {
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={[]}
      />
    );
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });

  it('calls onRemove when remove button is clicked', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={[]}
        onRemove={onRemove}
      />
    );
    await user.click(screen.getByRole('button', { name: /remove captain nova/i }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('does not propagate click when remove button is clicked', async () => {
    const onRemove = vi.fn();
    const parentClick = vi.fn();
    const user = userEvent.setup();
    render(
      // A parent stand-in that captures bubbled clicks.
      <div role="presentation" onClick={parentClick}>
        <CharacterAssignmentChip
          name="Captain Nova"
          color="#e63946"
          lockedFeatures={[]}
          onRemove={onRemove}
        />
      </div>
    );
    await user.click(screen.getByRole('button', { name: /remove captain nova/i }));
    // stopPropagation means parent click should not fire
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('renders color indicator dot', () => {
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={[]}
      />
    );
    const chip = screen.getByTestId('character-chip');
    const colorDot = chip.querySelector('[style*="background-color"]');
    expect(colorDot).toBeInTheDocument();
  });

  it('truncates long names', () => {
    render(
      <CharacterAssignmentChip
        name="Extremely Long Character Name That Should Be Truncated"
        color="#e63946"
        lockedFeatures={[]}
      />
    );
    const nameEl = screen.getByText('Extremely Long Character Name That Should Be Truncated');
    expect(nameEl).toHaveClass('truncate');
  });

  it('renders all four feature types', () => {
    render(
      <CharacterAssignmentChip
        name="Test"
        color="#e63946"
        lockedFeatures={['face', 'body', 'style', 'pose']}
      />
    );
    expect(screen.getByTestId('character-chip-locks')).toHaveTextContent('4 locked: Face, Body, Style, Pose');
  });

  it('removes with a word, not an icon', () => {
    render(
      <CharacterAssignmentChip
        name="Captain Nova"
        color="#e63946"
        lockedFeatures={[]}
        onRemove={vi.fn()}
      />
    );
    const chip = screen.getByTestId('character-chip');
    expect(chip.querySelector('svg')).toBeNull();
    expect(chip).toHaveClass('mono-label');
    expect(screen.getByRole('button', { name: /remove captain nova/i })).toHaveTextContent('Remove');
  });
});