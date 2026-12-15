import type { Transition, Variants } from 'framer-motion';

/**
 * The rebuild's one motion vocabulary (§3 of the spec).
 *
 * Something arriving fades up: opacity 0→1 with a 12px rise, 600ms, on the
 * same ease the exhibition already uses for Scene transitions. Rooms cut to
 * each other through black over 500ms. Under `prefers-reduced-motion` every
 * one of these collapses to a 200ms fade with no movement — pass the result of
 * `enter(reduced)` rather than branching at each call site.
 */
export const STAGE_EASE = [0.22, 1, 0.36, 1] as const;
export const ENTER_MS = 600;
export const ROOM_CROSSFADE_MS = 500;
export const REDUCED_MS = 200;

export function enter(reduced: boolean | null): Variants {
  return reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 0 },
      };
}

export function enterTransition(reduced: boolean | null, delaySeconds = 0): Transition {
  return reduced
    ? { duration: REDUCED_MS / 1000, delay: delaySeconds }
    : { duration: ENTER_MS / 1000, ease: STAGE_EASE, delay: delaySeconds };
}

/** Stagger helper: the nth item in a list, in seconds. */
export function stagger(index: number, stepMs: number, reduced: boolean | null) {
  return reduced ? 0 : (index * stepMs) / 1000;
}
