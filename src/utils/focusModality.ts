/**
 * Remembers whether the element focused inside `root` got its focus from a
 * pointer (a mouse click or a touch) or from the keyboard, the same split
 * the browser's :focus-visible heuristic makes, but deterministic and
 * testable. A control someone clicked has not asked for Space the way a
 * control they tabbed to has, so a transport can take Space back from it.
 */
export interface FocusModalityTracker {
  /** True when `target` is the element that last took focus from a pointer. */
  focusedByPointer(target: EventTarget | null): boolean;
  dispose(): void;
}

export function trackFocusModality(root: HTMLElement, win: Window = window): FocusModalityTracker {
  let pointerActive = false;
  let pointerFocused: EventTarget | null = null;

  const onPointerDown = () => {
    pointerActive = true;
  };
  const onKeyDown = () => {
    pointerActive = false;
  };
  const onFocusIn = (event: FocusEvent) => {
    pointerFocused = pointerActive ? event.target : null;
  };

  // Capture phase: the input that caused a focus change is seen before the
  // focus event it causes, whatever handlers below stop propagation.
  win.addEventListener('pointerdown', onPointerDown, true);
  win.addEventListener('mousedown', onPointerDown, true);
  win.addEventListener('keydown', onKeyDown, true);
  root.addEventListener('focusin', onFocusIn);

  return {
    focusedByPointer: (target) => target !== null && target === pointerFocused,
    dispose() {
      win.removeEventListener('pointerdown', onPointerDown, true);
      win.removeEventListener('mousedown', onPointerDown, true);
      win.removeEventListener('keydown', onKeyDown, true);
      root.removeEventListener('focusin', onFocusIn);
    },
  };
}
