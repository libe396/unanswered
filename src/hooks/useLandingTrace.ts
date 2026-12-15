import { useEffect, useRef, type RefObject } from 'react';
import { useExperienceStore } from '../store/experienceStore';

/** How close to the record counts as staying with it. */
const SUBJECT_PROXIMITY_PX = 260;

/**
 * What the first screen leaves behind, lifted out of the old LandingScene so
 * the Figma rebuild keeps recording exactly what it recorded before.
 *
 * The give-away figure is `cursorTravelPx`: how far someone moved the cursor
 * trying to resolve a face that never resolves. `figureDwellMs` is time spent
 * near the record itself, and `bounced` marks a visitor who closed the tab
 * without ever starting.
 *
 * `enteredAt` is written once per visit and never overwritten — Landing is
 * re-entered on every reload, and a later pass must not restate when this
 * person first showed up.
 */
export function useLandingTrace(subjectRef: RefObject<HTMLElement | null>) {
  const updateLanding = useExperienceStore((s) => s.updateLanding);
  const mountedAt = useRef(0);
  const dwell = useRef(0);
  const travel = useRef(0);
  const advanced = useRef(false);

  useEffect(() => {
    mountedAt.current = Date.now();
    if (!useExperienceStore.getState().landing.enteredAt) {
      updateLanding({ enteredAt: mountedAt.current });
    }

    let lastPoint: { x: number; y: number } | null = null;
    let lastSampleAt = performance.now();

    const handleMove = (event: MouseEvent) => {
      const now = performance.now();
      if (lastPoint) {
        travel.current += Math.hypot(event.clientX - lastPoint.x, event.clientY - lastPoint.y);
      }
      lastPoint = { x: event.clientX, y: event.clientY };

      const element = subjectRef.current;
      if (element) {
        const rect = element.getBoundingClientRect();
        const distance = Math.hypot(
          event.clientX - (rect.left + rect.width / 2),
          event.clientY - (rect.top + rect.height / 2),
        );
        if (distance < SUBJECT_PROXIMITY_PX) {
          // Capped per sample so one stalled frame cannot report a long stay.
          dwell.current += Math.min(now - lastSampleAt, 200);
        }
      }
      lastSampleAt = now;
    };

    const handleBeforeUnload = () => {
      if (advanced.current) return;
      updateLanding({
        bounced: true,
        figureDwellMs: Math.round(dwell.current),
        cursorTravelPx: Math.round(travel.current),
      });
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
    // The trace is set up once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Call when the visitor starts the investigation, before leaving M0. */
  return function commitLandingTrace() {
    if (advanced.current) return;
    advanced.current = true;
    updateLanding({
      timeToEnterMs: Date.now() - mountedAt.current,
      figureDwellMs: Math.round(dwell.current),
      cursorTravelPx: Math.round(travel.current),
      bounced: false,
    });
  };
}
