import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Stage, StageHud } from '../components/stage';
import { Board, BOARD_ZOOM } from '../components/board/Board';
import { LogoMenu } from '../components/board/LogoMenu';
import { useBoardPointer } from '../components/board/useBoardPointer';
import {
  BOARD_ORDER,
  BOARD_SCENE,
  boardStates,
  nextRoom,
  type BoardKey,
} from '../lib/board';
import { deriveRoomLog, ROOM_SCENE, type RoomKey } from '../lib/roomRecord';
import { roomSummary, summaryLine } from '../lib/roomSummary';
import { useExperienceStore } from '../store/experienceStore';
import type { SceneId } from '../types';
import './BoardScene.css';

/*
  The collection beat, in ms from the visitor landing back on the board.
  A2 — the line being drawn at 600ms — is timed in Board.css rather than
  here, because it is the line's own animation delay.
*/
const A3_RECORDED_MS = 1400;
const A4_HINT_MS = 1700;


function roomKeyOf(scene: SceneId | null): RoomKey | null {
  if (!scene) return null;
  const found = (Object.keys(ROOM_SCENE) as RoomKey[]).find((key) => ROOM_SCENE[key] === scene);
  return found ?? null;
}

/**
 * M3-C — the investigation board, and the exhibition's one hub.
 *
 * Three things happen here. The board itself drifts against the cursor under a
 * spotlight that follows it. A room that has just been recorded plays the
 * A1–A4 beat: its line is drawn in, its render comes up to brightness, its
 * one-line record appears, and the next card starts to glow. And the HUD's
 * logo opens the menu (M3-M).
 */
export function BoardScene() {
  const completedScenes = useExperienceStore((s) => s.completedScenes);
  const justRecorded = useExperienceStore((s) => s.justRecorded);
  const clearJustRecorded = useExperienceStore((s) => s.clearJustRecorded);
  const enterRoom = useExperienceStore((s) => s.enterRoom);
  const investigator = useExperienceStore((s) => s.investigator);
  const behavior = useExperienceStore((s) => s.behavior);
  const lightArchive = useExperienceStore((s) => s.lightArchive);
  const soundClues = useExperienceStore((s) => s.soundClues);
  const memorySketch = useExperienceStore((s) => s.memorySketch);
  const sentenceClues = useExperienceStore((s) => s.sentenceClues);
  const reset = useExperienceStore((s) => s.reset);

  const prefersReducedMotion = useReducedMotion();
  const fieldRef = useRef<HTMLDivElement>(null);
  useBoardPointer(fieldRef, { enabled: !prefersReducedMotion });

  const [hovered, setHovered] = useState<BoardKey | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  /* Read once: the beat belongs to the arrival, not to every later render. */
  const collectingRef = useRef<RoomKey | null>(roomKeyOf(justRecorded));
  const [phase, setPhase] = useState<'idle' | 'collecting' | 'recorded' | 'hinting'>(() =>
    collectingRef.current ? 'collecting' : 'idle',
  );

  useEffect(() => {
    if (!collectingRef.current) return;
    clearJustRecorded();
    if (prefersReducedMotion) {
      setPhase('hinting');
      return;
    }
    const toRecorded = window.setTimeout(() => setPhase('recorded'), A3_RECORDED_MS);
    const toHint = window.setTimeout(() => setPhase('hinting'), A4_HINT_MS);
    return () => {
      window.clearTimeout(toRecorded);
      window.clearTimeout(toHint);
    };
  }, [clearJustRecorded, prefersReducedMotion]);

  const states = useMemo(() => boardStates(completedScenes), [completedScenes]);
  const next = useMemo(() => nextRoom(completedScenes), [completedScenes]);

  /*
    Which room's record to print under its card. During the beat it is the
    room just finished, from A3 onward; afterwards it is whichever recorded
    room the cursor is resting on (A5).
  */
  const captionKey: RoomKey | null =
    phase === 'collecting'
      ? null
      : collectingRef.current && phase !== 'idle'
        ? collectingRef.current
        : hovered && hovered !== 'report' && states[hovered] === 'recorded'
          ? (hovered as RoomKey)
          : null;

  const caption = useMemo(() => {
    if (!captionKey) return null;
    const log = deriveRoomLog(behavior[ROOM_SCENE[captionKey]]);
    const summary = roomSummary(captionKey, { lightArchive, soundClues, memorySketch, sentenceClues }, log);
    return { key: captionKey as BoardKey, text: summaryLine(summary) };
  }, [captionKey, behavior, lightArchive, soundClues, memorySketch, sentenceClues]);

  /* A4 opens the next room's tooltip on its own, once, without a cursor. */
  const shownHover = hovered ?? (phase === 'hinting' && next ? next : null);

  const recorded = BOARD_ORDER.filter((key) => states[key] === 'recorded');
  /* Figma counts the board out of five, REPORT included (`CASE · 2 / 5
     ROOMS`), which is also what the tooltip's locator strip shows. */
  const doneRooms = recorded.length;

  return (
    <Stage className="board-scene">
      <div className="board-scene__field" ref={fieldRef}>
        <Board
          zoom={BOARD_ZOOM.hub}
          states={states}
          hovered={shownHover}
          onHover={setHovered}
          onEnter={(key) => enterRoom(BOARD_SCENE[key])}
          collecting={phase === 'collecting' ? (collectingRef.current as BoardKey | null) : null}
          collected={recorded}
          caption={caption}
          reducedMotion={prefersReducedMotion}
        />
        <div className="board-scene__spotlight" aria-hidden="true" />
      </div>

      <p className="board-scene__case">{`CASE · ${doneRooms} / ${BOARD_ORDER.length} ROOMS`}</p>

      <StageHud
        recordId={investigator?.reportId ?? null}
        onLogoClick={() => setMenuOpen((open) => !open)}
      />

      {menuOpen ? (
        <LogoMenu
          onClose={() => setMenuOpen(false)}
          onReset={() => {
            setMenuOpen(false);
            reset();
          }}
        />
      ) : null}
    </Stage>
  );
}
