import { useEffect, type RefObject } from 'react';

/**
 * The hub's cursor follow: the spotlight sits under the cursor and the board
 * drifts the other way.
 *
 * Two lessons from the first version (user review, 2026-11-20 — "slightly
 * fast, not smooth, a little dizzying"):
 *
 * 1. It no longer goes through React. The first version set state on every
 *    animation frame, which re-rendered the whole board — five cards, their
 *    images, the lines — sixty times a second, and the dropped frames are what
 *    read as roughness. Now each frame writes four CSS custom properties onto
 *    the field element and the browser does the rest on the compositor.
 *    `.board` and the spotlight inherit them.
 *
 * 2. It is slower and travels less. The easing is time-based (a time constant,
 *    not a per-frame fraction, so a 120Hz display moves at the same speed as a
 *    60Hz one), settling over roughly half a second rather than a tenth, and
 *    the board travels ±40px instead of the spec's ±80px.
 *
 * Writes, on `ref`'s element:
 *   --spot-x / --spot-y    the cursor in stage pixels (0…1920, 0…1080)
 *   --board-px / --board-py the board's drift, opposite the cursor
 */
export interface BoardPointerOptions {
  enabled?: boolean;
  /** How far the board may drift from centre, in stage pixels. */
  parallaxPx?: number;
  /** Time constant of the follow, in ms. Larger is slower and softer. */
  settleMs?: number;
}

export function useBoardPointer(
  ref: RefObject<HTMLElement | null>,
  { enabled = true, parallaxPx = 40, settleMs = 450 }: BoardPointerOptions = {},
) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!enabled) {
      element.style.removeProperty('--spot-x');
      element.style.removeProperty('--spot-y');
      element.style.removeProperty('--board-px');
      element.style.removeProperty('--board-py');
      return;
    }

    const target = { x: 960, y: 540 };
    const current = { x: 960, y: 540 };

    const onMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      // The stage is scaled, so viewport pixels are divided back out into
      // the 1920×1080 plane before they mean anything.
      target.x = ((event.clientX - rect.left) / rect.width) * 1920;
      target.y = ((event.clientY - rect.top) / rect.height) * 1080;
    };

    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // Capped so a tab coming back from the background does not jump.
      const dt = Math.min(64, now - last);
      last = now;
      const k = 1 - Math.exp(-dt / settleMs);
      current.x += (target.x - current.x) * k;
      current.y += (target.y - current.y) * k;

      const nx = (current.x - 960) / 960;
      const ny = (current.y - 540) / 540;
      element.style.setProperty('--spot-x', `${current.x.toFixed(1)}px`);
      element.style.setProperty('--spot-y', `${current.y.toFixed(1)}px`);
      element.style.setProperty('--board-px', `${(-nx * parallaxPx).toFixed(2)}px`);
      element.style.setProperty('--board-py', `${(-ny * parallaxPx).toFixed(2)}px`);
      frame = window.requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove);
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.cancelAnimationFrame(frame);
    };
  }, [ref, enabled, parallaxPx, settleMs]);
}
