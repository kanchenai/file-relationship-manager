import { useEffect, type RefObject } from 'react';

/**
 * Focus and select an inline input once its node is really attached. React
 * Flow can mount a fresh node before its DOM is connected, so a single
 * animation-frame focus attempt may land on a detached element and be lost.
 */
export function useAutoFocusInput(
  inputRef: RefObject<HTMLInputElement | null>,
  active: boolean,
): void {
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let frame = 0;
    let timer = 0;
    let attempts = 0;

    const tryFocus = () => {
      if (cancelled) return;
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.select();
      if (document.activeElement === input) return;
      attempts += 1;
      if (attempts <= 10) {
        timer = window.setTimeout(tryFocus, 50);
      }
    };

    frame = window.requestAnimationFrame(tryFocus);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [active, inputRef]);
}
