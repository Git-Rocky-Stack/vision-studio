import { afterEach, describe, expect, it } from 'vitest';
import { trackFocusModality } from './focusModality';

function makeRoot() {
  const root = document.createElement('div');
  const first = document.createElement('button');
  const second = document.createElement('button');
  root.append(first, second);
  document.body.appendChild(root);
  return { root, first, second };
}

function pointerFocus(target: HTMLElement) {
  target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  target.focus();
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('trackFocusModality', () => {
  it('marks a control focused by a click, and not one reached with the keyboard', () => {
    const { root, first, second } = makeRoot();
    const tracker = trackFocusModality(root);

    pointerFocus(first);
    expect(tracker.focusedByPointer(first)).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    second.focus();
    expect(tracker.focusedByPointer(second)).toBe(false);
    expect(tracker.focusedByPointer(first)).toBe(false);
    tracker.dispose();
  });

  it('stops tracking once disposed', () => {
    const { root, first } = makeRoot();
    const tracker = trackFocusModality(root);
    tracker.dispose();

    pointerFocus(first);
    expect(tracker.focusedByPointer(first)).toBe(false);
  });
});
