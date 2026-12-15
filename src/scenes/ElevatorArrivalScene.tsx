import { useEffect, useMemo, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Stage, StageHud } from '../components/stage';
import { Board, BOARD_ZOOM } from '../components/board/Board';
import { boardStates } from '../lib/board';
import { useExperienceStore } from '../store/experienceStore';
import './ElevatorArrivalScene.css';

/**
 * E2 (Figma 1344:189) — the doors open on the board.
 *
 * This is the hinge of the entry sequence. The doors slide apart over 900ms
 * onto the board at 2.2×, and then the board itself pulls back to 1× over
 * 1200ms — which is exactly the hub's zoom, so when M3-C mounts underneath
 * nothing moves. The visitor is never shown a cut between arriving and
 * standing in front of the board; it is one shot.
 */
const DOORS_MS = 900;
const ZOOM_MS = 1200;
const FLOORS = ['B1', 'B2', 'B3', 'B4', 'B5'];

export function ElevatorArrivalScene() {
  const completeScene = useExperienceStore((s) => s.completeScene);
  const completedScenes = useExperienceStore((s) => s.completedScenes);
  const investigator = useExperienceStore((s) => s.investigator);
  const prefersReducedMotion = useReducedMotion();

  const [open, setOpen] = useState(false);
  const [pulledBack, setPulledBack] = useState(false);
  const states = useMemo(() => boardStates(completedScenes), [completedScenes]);

  useEffect(() => {
    if (prefersReducedMotion) {
      // No slide and no dolly: the doors are simply already open, and the
      // board is already where the hub will have it.
      setOpen(true);
      setPulledBack(true);
      const done = window.setTimeout(() => completeScene('elevatorArrival'), 400);
      return () => window.clearTimeout(done);
    }
    const opening = window.setTimeout(() => setOpen(true), 200);
    const zooming = window.setTimeout(() => setPulledBack(true), 200 + DOORS_MS);
    const done = window.setTimeout(
      () => completeScene('elevatorArrival'),
      200 + DOORS_MS + ZOOM_MS,
    );
    return () => {
      window.clearTimeout(opening);
      window.clearTimeout(zooming);
      window.clearTimeout(done);
    };
  }, [completeScene, prefersReducedMotion]);

  return (
    <Stage className="arrival-scene">
      <div className="arrival-scene__field">
        <Board
          zoom={pulledBack ? BOARD_ZOOM.hub : BOARD_ZOOM.arrival}
          zoomMs={prefersReducedMotion ? 0 : ZOOM_MS}
          states={states}
          interactive={false}
          bare={!pulledBack}
          reducedMotion={prefersReducedMotion}
        />
        {/* The light the open doors let into the car (1344:222). */}
        <div className={`arrival-scene__spill${open ? ' is-open' : ''}`} aria-hidden="true" />
      </div>

      {/* E1 ends with the film gone dark behind the doors and only the seam
          lit. E2 opens on exactly that frame — dark glass, one line of light —
          and the dark lifts as the doors part, so the board is found through
          the opening rather than already showing through the glass. */}
      <div className={`arrival-scene__dark${open ? ' is-open' : ''}`} aria-hidden="true" />

      <div className={`arrival-scene__doors${open ? ' is-open' : ''}`} aria-hidden="true">
        <div className="arrival-scene__door arrival-scene__door--l">
          <span className="arrival-scene__edge" />
        </div>
        <div className="arrival-scene__door arrival-scene__door--r">
          <span className="arrival-scene__edge" />
        </div>
      </div>

      <div className="arrival-scene__floor" data-node-id="1344:227">
        <p className="arrival-scene__floor-no">B5 · ARCHIVE</p>
        <div className="arrival-scene__floor-bars" aria-hidden="true">
          {FLOORS.map((floor, index) => (
            <span
              key={floor}
              className={`arrival-scene__floor-bar${index === FLOORS.length - 1 ? ' is-current' : ''}`}
            />
          ))}
        </div>
      </div>

      <StageHud recordId={investigator?.reportId ?? null} />
    </Stage>
  );
}
