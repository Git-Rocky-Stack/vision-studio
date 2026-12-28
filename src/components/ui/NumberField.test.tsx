import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { NumberField } from './NumberField';

function Harness({ initial = 1024, onValue, ...props }: {
  initial?: number;
  onValue?: (value: number) => void;
} & Partial<React.ComponentProps<typeof NumberField>>) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <NumberField
        aria-label="Width"
        min={256}
        max={2048}
        integer
        value={value}
        onChange={(next) => {
          setValue(next);
          onValue?.(next);
        }}
        {...props}
      />
      <button type="button" onClick={() => setValue(777)}>Reset</button>
      <output>{value}</output>
    </>
  );
}

const field = () => screen.getByLabelText<HTMLInputElement>('Width');
const stored = () => Number(screen.getByRole('status').textContent);

describe('NumberField', () => {
  it('leaves the text alone while a number is typed, and applies it once it is in range', async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await userEvent.clear(field());
    for (const [key, shown] of [['7', '7'], ['6', '76'], ['8', '768']]) {
      await userEvent.type(field(), key);
      expect(field().value).toBe(shown);
    }
    expect(onValue.mock.calls).toEqual([[768]]);
  });

  it('pulls a number outside the range to the nearest limit on leaving', async () => {
    render(<Harness />);
    await userEvent.clear(field());
    await userEvent.type(field(), '9999');
    expect(field().value).toBe('9999');
    await userEvent.tab();
    expect([field().value, stored()]).toEqual(['2048', 2048]);
  });

  it('applies on Enter without leaving the field', async () => {
    render(<Harness />);
    await userEvent.clear(field());
    await userEvent.type(field(), '12{Enter}');
    expect([field().value, stored()]).toEqual(['256', 256]);
    expect(field()).toHaveFocus();
  });

  it('puts the last value back when left empty', async () => {
    render(<Harness />);
    await userEvent.clear(field());
    expect(field().value).toBe('');
    await userEvent.tab();
    expect([field().value, stored()]).toEqual(['1024', 1024]);
  });

  it('clears an optional value instead when it can be empty', async () => {
    const onClear = vi.fn();
    render(<Harness onClear={onClear} />);
    await userEvent.clear(field());
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('shows a value set elsewhere once the field is left', async () => {
    render(<Harness />);
    await userEvent.clear(field());
    await userEvent.type(field(), '3');
    await userEvent.click(screen.getByText('Reset'));
    expect(field().value).toBe('777');
  });

  it('rounds a whole-number field, and keeps decimals in any other', async () => {
    const { unmount } = render(<Harness />);
    await userEvent.clear(field());
    await userEvent.type(field(), '512.6');
    await userEvent.tab();
    expect(stored()).toBe(513);
    unmount();

    render(<Harness initial={1} min={0} max={10} integer={false} format={(value) => value.toFixed(1)} />);
    expect(field().value).toBe('1.0');
    await userEvent.clear(field());
    await userEvent.type(field(), '2.55');
    expect([field().value, stored()]).toEqual(['2.55', 2.55]);
  });

  it('waits for the whole number where a passing value does harm, but steps at once', async () => {
    const onValue = vi.fn();
    render(<Harness initial={5} min={0} max={60} applyOnLeave onValue={onValue} />);
    await userEvent.clear(field());
    await userEvent.type(field(), '10');
    expect(onValue).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(onValue.mock.calls).toEqual([[10]]);
    // The stepper and the arrow keys send an input event with no input type.
    fireEvent.input(field(), { target: { value: '11' } });
    expect(onValue.mock.calls).toEqual([[10], [11]]);
  });

  it('is a value in the shared field recipe', () => {
    render(<Harness className="w-12" />);
    expect(field()).toHaveClass('recessed-well', 'data-mono', 'w-12');
    expect(field()).toHaveAttribute('type', 'number');
  });
});
