import { useChoiceReplay } from '../hooks/useChoiceReplay';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { SOUND_CLUES } from '../data/content';
import { useExperienceStore } from '../store/experienceStore';
import { logSceneTracking, useSceneTracking } from '../hooks/useSceneTracking';
import { detectSoundPatterns } from '../lib/soundPatterns';
import { detectPositionPatterns } from '../lib/positionPatterns';
import { playClueRecordedSignature, setArchiveAmbienceDucked } from '../lib/postElevatorAudio';
import {
  POSITION_GROUP,
  SOUND_GROUP,
  SOUND_TRACKING_GROUPS,
  summarizeSound,
} from '../lib/soundTracking';
import { SOUND_THRESHOLDS } from '../lib/soundThresholds';
import { POSITION_THRESHOLDS } from '../lib/positionThresholds';
import type {
  MemoryPosition,
  PlayStopReason,
  SceneBehaviorRecord,
  SoundPlayEvent,
} from '../types';
import { useReducedMotion, motion } from 'framer-motion';
import { BOARD_META, roomTitle } from '../lib/board';
import {
  Stage,
  StageHud,
  TopBar,
  Question,
  CtaButton,
  CtaRow,
  StageStatus,
  enter,
  enterTransition,
} from '../components/stage';
import domeMask from '../assets/sound/dome-mask.svg';
import domeGlow from '../assets/sound/dome-glow.svg';
import domeHalo from '../assets/sound/dome-halo.svg';
import fieldGlow from '../assets/sound/field-glow.svg';
import dotGrid from '../assets/sound/dot-grid.svg';
import ring480 from '../assets/sound/ring-480.png';
import ring317 from '../assets/sound/ring-317.png';
import ring158 from '../assets/sound/ring-158.png';
import pointGlow from '../assets/sound/point-glow.svg';
import pointRing from '../assets/sound/point-ring.svg';
import myPoint from '../assets/sound/my-point.svg';
import { SilkWaveform } from '../components/sound/SilkWaveform';
import './SoundCluesScene.css';

/** What the list needs to draw itself. Everything countable is derived from the
 *  event log instead — see summarizeSound — so nothing here is a tally. */
interface SoundRuntime {
  isPlaying: boolean;
  progress: number;
  heardToEnd: boolean;
  /** Live playhead / clip length, in seconds — only so the player strip
   *  can show a time readout. Still not a tally: every measured figure comes
   *  from the event log via summarizeSound. */
  currentSec: number;
  durationSec: number;
}

function emptyRuntime(): SoundRuntime {
  return { isPlaying: false, progress: 0, heardToEnd: false, currentSec: 0, durationSec: 0 };
}

/** mm:ss for the player readout. */
function formatClock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const META = BOARD_META.sound;
const ROOM_LABEL = roomTitle('sound');

/** R2B-1: the seven domes, front on. Re-rendered for the seven sounds this
 *  Zone has always had (SOUND_01–07, in that order on the shelf). */
const DOME_RENDER = `${import.meta.env.BASE_URL}assets/rooms/sound-domes.webp`;
/** R2B-2: the room itself, kept only as a faint memory behind the field. */
const ROOM_RENDER = `${import.meta.env.BASE_URL}assets/rooms/sound.webp`;

/** Where Figma seats the render (1409:176): 1596.6×798.3 from 161.7,150 —
 *  the 1774×887 image at 0.9. Every dome position below is on that grid. */
const RENDER_LEFT = 161.7;

/**
 * Each dome's centre line on the stage, in SOUND_CLUES order. Measured off
 * the render (centres at 222, 446, 668, 891, 1113, 1336, 1557 image px) and
 * carried through the 0.9 placement above.
 */
const DOME_SEATS = [361.5, 563.1, 762.9, 963.6, 1163.4, 1364.1, 1563.0];
const DOME_HIT_W = 180;

/** Ticks every 60px along both axes of the 480 field, centre excluded. */
const FIELD_TICKS = [0, 60, 120, 180, 300, 360, 420, 480];

/** Which of the Zone's two questions is in front of the visitor. */
type Phase = 'browse' | 'positioning';

const SOUND_CLUE_VOLUME = 0.5;

/**
 * How the Zone reads its own record back, in development.
 *
 * Named rather than raw, because the point of looking is to check a figure
 * against something that just happened in the browser, and `listenTimeBySound`
 * answers that where a list of events does not. The events are still here,
 * underneath, as the thing every figure above them can be checked against.
 */
function readSoundTracking(record: SceneBehaviorRecord) {
  const summary = summarizeSound(record);
  return {
    events: record.events,
    sessions: summary.sessions,

    listenTimeBySound: summary.listenTimeBySound,
    playCountBySound: summary.playCountBySound,
    resumeCountBySound: summary.resumeCountBySound,
    completionCountBySound: summary.completionCountBySound,
    completionRatioBySound: summary.completionRatioBySound,

    listenPath: summary.listenPath,
    firstPlayedSound: summary.firstPlayedSound,
    lastPlayedSound: summary.lastPlayedSound,
    mostListenedSound: summary.mostListenedSound,

    replayCount: summary.replayCount,
    replayCountBySound: summary.replayCountBySound,
    returnCount: summary.returnCount,
    returnCountBySound: summary.returnCountBySound,

    firstSelected: summary.firstSelected,
    finalSelected: summary.finalSelected,
    selectionPath: summary.selectionPath,
    selectionChangeCount: summary.selectionChangeCount,

    positioning: summary.positioning,
    positionPath: summary.positioning.positionPath,
    firstPosition: summary.positioning.firstPosition,
    finalPosition: summary.positioning.finalPosition,
    msToFirstPlacement: summary.positioning.msToFirstPlacement,
    positioningTime: summary.positioning.positioningTime,
    totalDragDistance: summary.positioning.totalDragDistance,
    directionChangeCount: summary.positioning.directionChangeCount,
    positionRevisionCount: summary.positioning.positionRevisionCount,
    longestPositionPauseMs: summary.positioning.longestPositionPauseMs,
    distanceBetweenFirstAndFinal: summary.positioning.distanceBetweenFirstAndFinal,
    soundReplayDuringPositioning: summary.soundReplayDuringPositioning,
    soundReplayAfterFinalPlacement: summary.soundReplayAfterPlacement,

    decisionMs: summary.decisionMs,
    postDecisionMs: summary.postDecisionMs,

    patterns: detectSoundPatterns(summary),
    positioningPatterns: detectPositionPatterns(summary),
    thresholds: { ...SOUND_THRESHOLDS, ...POSITION_THRESHOLDS },
    summary,
  };
}

export function SoundCluesScene() {
  const storedSoundClues = useExperienceStore((s) => s.soundClues);
  const recordSoundEvent = useExperienceStore((s) => s.recordSoundEvent);
  const setSoundSelection = useExperienceStore((s) => s.setSoundSelection);
  const completeScene = useExperienceStore((s) => s.completeScene);
  const returnToBoard = useExperienceStore((s) => s.returnToBoard);
  const reportId = useExperienceStore((s) => s.investigator?.reportId ?? null);
  const reduced = useReducedMotion();
  const [hoveredSoundId, setHoveredSoundId] = useState<string | null>(null);
  const tracking = useSceneTracking('soundClues', SOUND_TRACKING_GROUPS, {
    debugView: readSoundTracking,
  });

  /*
    The Zone asks two things, and now asks them one at a time: which sound, and
    then where it stayed. Splitting them is not only presentation — it is what
    makes "the field appeared" a moment that exists, so the wait before the
    first mark is measured against a field the visitor could actually see.

    The chosen sound comes along to the second step. It has to: going back to
    it after placing the point is exactly what POST_PLACEMENT_REPLAY is about,
    and a step that could not replay it would make the pattern unobservable.
  */
  const [phase, setPhase] = useState<Phase>('browse');
  const finishReplay = useChoiceReplay('soundClues', phase, phase === 'browse' || phase === 'positioning', '.sound-clues-scene');
  // Activity retains local state; each return to this scene starts at its sound shelf.
  useEffect(() => { setPhase('browse'); }, []);
  useEffect(() => {
    const backToSounds = (event: Event) => {
      if (phase !== 'positioning') return;
      event.preventDefault();
      finalizeRef.current('paused');
      setPhase('browse');
    };
    window.addEventListener('unanswered:sound-back', backToSounds);
    return () => window.removeEventListener('unanswered:sound-back', backToSounds);
  }, [phase]);

  const [runtime, setRuntime] = useState<Record<string, SoundRuntime>>({});
  // Seeded from an answer this visit already saved (e.g. Back navigation and
  // forward again) so a re-confirm without changes re-saves the same choice
  // rather than forcing it to be redone from nothing. A first-ever visit has
  // no prior selection, so this is null exactly as before.
  const [selectedSoundId, setSelectedSoundId] = useState<string | null>(
    () => storedSoundClues.selectedSoundId,
  );
  // Every dome that has been played at least once — drives the "N / 7 들어 본 소리"
  // readout and the small "heard" mark on a dome. Presentation only; kept
  // separate from selection, which is still a single deliberate choice.
  // Seeded from any dome this visit already recorded a listen for.
  const [listenedIds, setListenedIds] = useState<Set<string>>(
    () => new Set(storedSoundClues.events.filter((e) => e.totalPlayedMs > 0).map((e) => e.soundId)),
  );
  // The dome the player strip is currently describing: the last one the
  // visitor opened. Not the same as the selected one — you can listen back
  // through the shelf without changing your answer.
  const [focusedSoundId, setFocusedSoundId] = useState<string | null>(null);
  // Null until the visitor puts the point down. Deliberately not seeded at the
  // centre: an empty field asks a question, and a point already sitting in the
  // middle answers it before they arrive. A field that already holds a real
  // prior answer (Back navigation, forward again) is a different case —
  // restoring it, not pre-answering for a first-time visitor.
  const [position, setPosition] = useState<MemoryPosition | null>(() => storedSoundClues.memoryPosition);

  const [echo, setEcho] = useState<(MemoryPosition & { key: number }) | null>(null);
  const echoSequence = useRef(0);
  function pulse(point: MemoryPosition) { setEcho({ ...point, key: ++echoSequence.current }); }

  const fieldRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  /*
    One audio element per clue, kept for the life of the scene.

    Per clue rather than one shared element because each keeps its own playhead:
    coming back to a sound picks it up where it was left, which is what makes
    resuming distinguishable from starting it over — and that distinction is the
    difference between a pause and a re-listen everywhere downstream.
  */
  const audiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const activeIdRef = useRef<string | null>(null);
  /** Playhead where the current stretch of playback began, in ms. */
  const startedAtMsRef = useRef(0);

  function audioFor(soundId: string): HTMLAudioElement | null {
    const existing = audiosRef.current.get(soundId);
    if (existing) return existing;

    const clue = SOUND_CLUES.find((c) => c.id === soundId);
    if (!clue) return null;

    const audio = new Audio(clue.src);
    audio.preload = 'metadata';
    audio.volume = SOUND_CLUE_VOLUME;

    audio.addEventListener('timeupdate', () => {
      if (activeIdRef.current !== soundId) return;
      const duration = audio.duration;
      if (!Number.isFinite(duration) || duration <= 0) return;
      const progress = Math.min(1, audio.currentTime / duration);
      setRuntime((prev) => ({
        ...prev,
        [soundId]: {
          ...(prev[soundId] ?? emptyRuntime()),
          progress,
          currentSec: audio.currentTime,
          durationSec: duration,
        },
      }));
    });

    audio.addEventListener('loadedmetadata', () => {
      const duration = audio.duration;
      if (!Number.isFinite(duration) || duration <= 0) return;
      setRuntime((prev) => ({
        ...prev,
        [soundId]: {
          ...(prev[soundId] ?? emptyRuntime()),
          currentSec: audio.currentTime,
          durationSec: duration,
        },
      }));
    });

    audio.addEventListener('ended', () => finalizeRef.current('ended'));

    /*
      A safety net, not the usual route. Every stop the Zone itself makes is
      finalised before the element is paused, so by the time this runs the
      playback has already been closed and it does nothing. It is here for the
      pauses the Zone did not make — a headset disconnecting, a call arriving —
      which would otherwise leave playback recorded as still running.

      The `ended` guard is not optional: reaching the end of a clip fires
      `pause` *before* `ended`, so without it every completed listen would be
      closed as an ordinary stop and no completion would ever be recorded.
    */
    audio.addEventListener('pause', () => {
      if (audio.ended) return;
      if (activeIdRef.current !== soundId) return;
      finalizeRef.current('paused');
    });

    audiosRef.current.set(soundId, audio);
    return audio;
  }

  /**
   * Closes whatever is playing and writes down what was heard.
   *
   * Safe to call when nothing is playing. Must run before starting a different
   * sound, on a manual stop, before confirming, and on unmount — the stretch of
   * listening in progress is only recorded here, and skipping it loses it.
   */
  function finalizePlayback(reason: PlayStopReason) {
    const soundId = activeIdRef.current;
    if (soundId === null) return;
    // Cleared first, so the `pause` event this is about to provoke sees no
    // active playback and does not close the same stretch a second time.
    activeIdRef.current = null;

    const audio = audiosRef.current.get(soundId);
    if (!audio) return;

    const duration = audio.duration;
    const durationMs = Number.isFinite(duration) ? duration * 1000 : 0;
    /*
      A playhead at the end of a clip is reported a hair short of the duration
      about as often as it is reported exactly, so a completed listen is
      measured to the duration rather than to wherever the last frame landed.
    */
    const toMs = reason === 'ended' && durationMs > 0 ? durationMs : audio.currentTime * 1000;

    if (!audio.paused) audio.pause();
    setArchiveAmbienceDucked(false);

    tracking.playStop(SOUND_GROUP, soundId, {
      fromMs: startedAtMsRef.current,
      toMs,
      durationMs,
      reason,
    });

    setRuntime((prev) => {
      const current = prev[soundId] ?? emptyRuntime();
      return {
        ...prev,
        [soundId]: {
          ...current,
          isPlaying: false,
          progress: reason === 'ended' ? 1 : current.progress,
          currentSec: reason === 'ended' && current.durationSec > 0 ? current.durationSec : audio.currentTime,
          durationSec: current.durationSec || (durationMs > 0 ? durationMs / 1000 : 0),
          heardToEnd: current.heardToEnd || reason === 'ended',
        },
      };
    });
  }

  // Held in a ref so the audio listeners above — bound once, when the element
  // is built — and the unmount cleanup below always reach the current one
  // rather than the closure they happened to be created in.
  const finalizeRef = useRef(finalizePlayback);
  finalizeRef.current = finalizePlayback;

  function play(soundId: string) {
    if (activeIdRef.current === soundId) return;
    finalizePlayback('switched');

    const audio = audioFor(soundId);
    if (!audio) return;

    // A clip sitting at its end starts again from the top. Anything else picks
    // up where it stopped, which is what makes it a resume and not a replay.
    if (audio.ended || (audio.duration > 0 && audio.currentTime >= audio.duration)) {
      audio.currentTime = 0;
    }

    const positionMs = audio.currentTime * 1000;
    activeIdRef.current = soundId;
    startedAtMsRef.current = positionMs;
    tracking.playStart(SOUND_GROUP, soundId, positionMs);
    setListenedIds((prev) => (prev.has(soundId) ? prev : new Set(prev).add(soundId)));

    setRuntime((prev) => {
      const current = prev[soundId] ?? emptyRuntime();
      return {
        ...prev,
        [soundId]: {
          ...current,
          isPlaying: true,
          progress: positionMs > 0 && audio.duration > 0 ? current.progress : 0,
          currentSec: audio.currentTime,
          durationSec: Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : current.durationSec,
        },
      };
    });

    // Rejected playback is playback that never happened — rolled back rather
    // than left in the log as a listen of zero length that still counts as
    // having started the clip.
    void audio.play().catch(() => {
      setArchiveAmbienceDucked(false);
      if (activeIdRef.current === soundId) finalizePlayback('paused');
    });
    setArchiveAmbienceDucked(true);
  }

  function stop(soundId: string) {
    if (activeIdRef.current !== soundId) return;
    finalizePlayback('paused');
  }

  /*
    Opening a dome is now the same act as choosing it, so the shelf cannot log
    a `select` per click: a visitor who listens to all seven would be recorded
    as having changed their mind six times, and the Final Report would read
    that back as wavering. The choice is logged once, in `goToPositioning`,
    with whatever dome was open when the visitor moved on — which is the only
    claim the record can honestly make here, since listening and choosing are
    no longer distinguishable.
  */
  function selectSound(soundId: string) {
    if (selectedSoundId === soundId) return;
    setSelectedSoundId(soundId);
  }

  /**
   * Opening a glass dome: bring it into the player strip, play what is kept
   * inside, and file it as this visit's sound. Clicking the dome that is
   * already sounding stops it without letting the choice go — the dome stays
   * the chosen one until another is opened.
   *
   * The separate "이 소리 선택" control the player used to carry is gone: user
   * testing read the action row's "다음으로" as the thing to press and never
   * found it, and one object that both sounds and answers is the same move the
   * LIGHT Zone already makes with its images.
   */
  function handleClocheClick(soundId: string) {
    setFocusedSoundId(soundId);
    selectSound(soundId);
    if (getRuntime(soundId).isPlaying) {
      stop(soundId);
    } else {
      play(soundId);
    }
  }

  /* ── The memory field ───────────────────────────────────────────────────── */

  /**
   * Where a pointer is, as a place in the field rather than on the screen.
   *
   * Read from the element's own box every time, so the answer means the same
   * thing whatever size the field has been given — and still means it after
   * the window is resized mid-gesture.
   */
  function positionFromEvent(event: ReactPointerEvent<HTMLDivElement>): MemoryPosition {
    const rect = fieldRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0.5, y: 0.5 };
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  }

  function handleFieldPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!selectedSoundId) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = positionFromEvent(event);
    draggingRef.current = true;
    // The gesture that brings the point into existence is a different act from
    // every one after it, and the record says which this was.
    tracking.positionStart(POSITION_GROUP, next, {
      gesture: position === null ? 'place' : 'drag',
      pointerType: event.pointerType,
    });
    setPosition(next);
    pulse(next);
  }

  function handleFieldPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    const next = positionFromEvent(event);
    tracking.positionMove(POSITION_GROUP, next);
    setPosition(next);
  }

  function handleFieldPointerUp() {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    tracking.positionEnd(POSITION_GROUP, { reason: 'pointerUp' });
  }

  /**
   * Arrow keys move the point, and place it if there is none.
   *
   * Recorded as its own kind of gesture rather than as a very short drag: a
   * step is a step, and reading a row of them as a wavering hand would be
   * wrong. Placing at the centre is right here and only here — the visitor
   * asked for a point, which is not the same as finding one already sitting
   * there.
   */
  function handleFieldKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!selectedSoundId) return;
    const step = POSITION_THRESHOLDS.keyboardStep;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if ((event.key === 'Enter' || event.key === ' ') && position) { event.preventDefault(); pulse(position); return; }
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();

    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    const from = position ?? { x: 0.5, y: 0.5 };
    const next = position === null
      ? from
      : { x: clamp(from.x + move[0]), y: clamp(from.y + move[1]) };

    tracking.positionStart(POSITION_GROUP, position === null ? next : from, {
      gesture: position === null ? 'place' : 'nudge',
      pointerType: 'keyboard',
    });
    if (position !== null) tracking.positionMove(POSITION_GROUP, next);
    tracking.positionEnd(POSITION_GROUP, { reason: 'pointerUp' });
    setPosition(next);
    pulse(next);
  }

  // The sound list is on screen from the moment the Zone opens. The field is
  // not — it is a step of its own — so its group opens when that step does, and
  // everything measured from "the field appeared" is measured from a field the
  // visitor could actually see. Both are recorded once however often this runs.
  useEffect(() => {
    tracking.openGroup(SOUND_GROUP);
  }, [tracking]);

  useEffect(() => {
    if (phase === 'positioning') tracking.openGroup(POSITION_GROUP);
  }, [phase, tracking]);

  /*
    The moment the Zone's last control became usable — the NEXT on the
    positioning step, not the one that moved between steps. Leaving the sound
    list is not leaving the Zone, and the wait this anchors is the wait before
    finally moving on.
  */
  useEffect(() => {
    if (position) tracking.advanceReady();
  }, [position, tracking]);

  function goToPositioning() {
    if (!selectedSoundId) return;
    /*
      Playback is closed as `sceneExit` rather than `paused`, because that is
      what it is: the visitor moved on while a sound happened to be running,
      not a sound they turned off. The distinction matters — `paused` early in
      a clip is what EARLY_REJECTION reads, and pressing NEXT mid-listen would
      otherwise be recorded as having rejected the sound just chosen.
    */
    finalizePlayback('sceneExit');
    // The sound question is finished here, the same way LIGHT commits its
    // image question on leaving the grid.
    finishReplay();
    // The one `select` this Zone records — see selectSound.
    tracking.select(SOUND_GROUP, selectedSoundId);
    tracking.commit(SOUND_GROUP);
    setFocusedSoundId(selectedSoundId);
    setPhase('positioning');
  }

  useEffect(
    () => () => {
      finalizeRef.current('sceneExit');
      setArchiveAmbienceDucked(false);
      // A pointer still down on the field when the Zone is left would otherwise
      // leave the gesture open and its movement unrecorded.
      tracking.positionEnd(POSITION_GROUP, { reason: 'sceneExit' });
      tracking.save();
    },
    [tracking],
  );

  function handleConfirm() {
    if (!selectedSoundId || !position) return;
    // Before the commit, so a sound still playing when NEXT is pressed leaves
    // its last stretch of listening in the record rather than out of it.
    finalizePlayback('sceneExit');
    finishReplay();
    tracking.commit(POSITION_GROUP);

    /*
      The Final Report reads the older, per-sound shape, so it is still written
      — but derived from the event log at the last moment rather than counted up
      as the visitor went, so both readings of this Zone come from one source.
    */
    const summary = summarizeSound(tracking.snapshot());
    SOUND_CLUES.forEach((clue) => {
      const listenedMs = summary.listenTimeBySound[clue.id] ?? 0;
      const completions = summary.completionCountBySound[clue.id] ?? 0;
      const event: SoundPlayEvent = {
        soundId: clue.id,
        totalPlayedMs: Math.round(listenedMs),
        replayCount: summary.replayCountBySound[clue.id] ?? 0,
        completedFully: completions > 0,
        skipped: listenedMs < SOUND_THRESHOLDS.meaningfulListenMs && completions === 0,
      };
      recordSoundEvent(event);
    });

    setSoundSelection(selectedSoundId, position);
    tracking.save();
    logSceneTracking('soundClues', tracking, readSoundTracking);
    playClueRecordedSignature();
    completeScene('soundClues');
  }

  function getRuntime(id: string): SoundRuntime {
    return runtime[id] ?? emptyRuntime();
  }

  const focusedClue = SOUND_CLUES.find((clue) => clue.id === focusedSoundId) ?? null;
  const focusedRuntime = focusedSoundId ? getRuntime(focusedSoundId) : null;
  const selectedClue = SOUND_CLUES.find((clue) => clue.id === selectedSoundId) ?? null;
  const fade = enter(reduced);

  return (
    <Stage
      className={`sound-clues-scene sound-clues-scene--${phase}`}
      backdrop={phase === 'browse' ? DOME_RENDER : undefined}
    >
      {phase === 'browse' ? (
        <>
          {/* ── R2B-1 소리 고르기 ─────────────────────────────────────────────
              The render is the shelf: every dome is a button sitting on the
              dome it names. Unchosen domes stay in the dim; the chosen one is
              the same render again, unmasked through a soft ellipse. */}
          <div className="sound-clues-scene__render" aria-hidden="true">
            <img src={DOME_RENDER} alt="" className="sound-clues-scene__render-img" />
          </div>
          <div className="sound-clues-scene__dim" aria-hidden="true" />
          <div className="sound-clues-scene__edge sound-clues-scene__edge--b" aria-hidden="true" />
          <div className="sound-clues-scene__edge sound-clues-scene__edge--r" aria-hidden="true" />
          <div className="sound-clues-scene__edge sound-clues-scene__edge--t" aria-hidden="true" />
          <div className="sound-clues-scene__edge sound-clues-scene__edge--l" aria-hidden="true" />

          {SOUND_CLUES.map((clue, index) => {
            const x = DOME_SEATS[index];
            const r = getRuntime(clue.id);
            const lit = selectedSoundId === clue.id;
            const hovered = hoveredSoundId === clue.id;
            return (
              <div
                key={clue.id}
                className={`sound-clues-scene__lit${lit ? ' is-lit' : ''}${hovered && !lit ? ' is-hovered' : ''}${
                  r.isPlaying ? ' is-playing' : ''
                }`}
                aria-hidden="true"
              >
                <div
                  className="sound-clues-scene__lit-render"
                  style={{
                    WebkitMaskImage: `url("${domeMask}")`,
                    maskImage: `url("${domeMask}")`,
                    WebkitMaskPosition: `${x - RENDER_LEFT - 145}px 169px`,
                    maskPosition: `${x - RENDER_LEFT - 145}px 169px`,
                  }}
                >
                  <img src={DOME_RENDER} alt="" />
                </div>
                <img className="sound-clues-scene__glow" src={domeGlow} alt="" style={{ left: x - 120 }} />
                <img className="sound-clues-scene__halo" src={domeHalo} alt="" style={{ left: x - 190 }} />
              </div>
            );
          })}

          <div className="sound-clues-scene__top-fade" aria-hidden="true" />
          <div className="sound-clues-scene__bottom-fade" aria-hidden="true" />

          {SOUND_CLUES.map((clue, index) => {
            const x = DOME_SEATS[index];
            const r = getRuntime(clue.id);
            const listened = listenedIds.has(clue.id);
            const selected = selectedSoundId === clue.id;
            return (
              <button
                key={clue.id}
                type="button"
                className={`sound-clues-scene__dome${selected ? ' is-selected' : ''}${r.isPlaying ? ' is-playing' : ''}${
                  listened ? ' is-listened' : ''
                }`}
                style={{ left: x - DOME_HIT_W / 2 }}
                aria-pressed={r.isPlaying}
                aria-label={`${clue.label}${listened ? ', 청취함' : ''}${r.isPlaying ? ', 현재 재생 중' : ''}${selected ? ', 최종 선택됨' : ''}`}
                onClick={() => handleClocheClick(clue.id)}
                onPointerEnter={() => setHoveredSoundId(clue.id)}
                onPointerLeave={() => setHoveredSoundId((current) => (current === clue.id ? null : current))}
                onFocus={() => setHoveredSoundId(clue.id)}
                onBlur={() => setHoveredSoundId((current) => (current === clue.id ? null : current))}
              >
                <span className="sound-clues-scene__dome-label">{clue.label}</span>
              </button>
            );
          })}

          <motion.div variants={fade} initial="initial" animate="animate" transition={enterTransition(reduced)}>
            <Question
              archive={META.archive}
              room={META.korean}
              question="그 사람 곁에는 어떤 소리가 있었을까요?"
              note="유리 돔을 누르면 소리가 들립니다."
            />
          </motion.div>

          {focusedClue && focusedRuntime ? (
            <>
              <p className="sound-clues-scene__now">{focusedClue.label}</p>
              <SilkWaveform
                className="sound-clues-scene__wave"
                progress={focusedRuntime.progress}
                playing={focusedRuntime.isPlaying}
                reduced={Boolean(reduced)}
              />
              <p className="sound-clues-scene__time">
                {formatClock(focusedRuntime.currentSec)} / {formatClock(focusedRuntime.durationSec)}
              </p>
            </>
          ) : null}

          <StageStatus>
            <p className="sound-clues-scene__listened">
              <span className="sound-clues-scene__listened-count">
                {listenedIds.size} / {SOUND_CLUES.length}
              </span>
              <span className="sound-clues-scene__listened-label">들어 본 소리</span>
            </p>
          </StageStatus>
          <CtaRow>
            <CtaButton disabled={!selectedSoundId} onClick={goToPositioning}>
              이 소리로 정하기
            </CtaButton>
          </CtaRow>
        </>
      ) : (
        <>
          {/* ── R2B-2 위치 표시 ───────────────────────────────────────────────
              The whole screen is the listening place. The room is only a
              memory behind it; the field is a square the point is kept in. */}
          <div className="sound-clues-scene__room-faint" aria-hidden="true">
            <img src={ROOM_RENDER} alt="" />
          </div>

          <img className="sound-clues-scene__field-glow" src={fieldGlow} alt="" aria-hidden="true" />
          <img className="sound-clues-scene__dot-grid" src={dotGrid} alt="" aria-hidden="true" />
          <img className="sound-clues-scene__ring sound-clues-scene__ring--480" src={ring480} alt="" aria-hidden="true" />
          <img className="sound-clues-scene__ring sound-clues-scene__ring--317" src={ring317} alt="" aria-hidden="true" />
          <img className="sound-clues-scene__ring sound-clues-scene__ring--158" src={ring158} alt="" aria-hidden="true" />
          <span className="sound-clues-scene__axis sound-clues-scene__axis--h" aria-hidden="true" />
          <span className="sound-clues-scene__axis sound-clues-scene__axis--v" aria-hidden="true" />
          {FIELD_TICKS.map((offset) => (
            <span key={`x${offset}`} className="sound-clues-scene__tick sound-clues-scene__tick--x" style={{ left: 720 + offset }} aria-hidden="true" />
          ))}
          {FIELD_TICKS.map((offset) => (
            <span key={`y${offset}`} className="sound-clues-scene__tick sound-clues-scene__tick--y" style={{ top: 280 + offset }} aria-hidden="true" />
          ))}

          <p className="sound-clues-scene__axis-label sound-clues-scene__axis-label--near" aria-hidden="true">
            <span>NEAR</span>가까이 남아 있음
          </p>
          <p className="sound-clues-scene__axis-label sound-clues-scene__axis-label--far" aria-hidden="true">
            <span>FAR</span>멀리 남아 있음
          </p>
          <p className="sound-clues-scene__axis-label sound-clues-scene__axis-label--blurred" aria-hidden="true">
            <span>BLURRED</span>흐릿함
          </p>
          <p className="sound-clues-scene__axis-label sound-clues-scene__axis-label--clear" aria-hidden="true">
            <span>CLEAR</span>선명함
          </p>

          <div
            ref={fieldRef}
            className={`sound-clues-scene__field${position ? ' sound-clues-scene__field--placed' : ''}`}
            /*
              A group rather than a slider: a slider has a value, and a value
              has a number, and a number is the one thing this must never put
              in front of anybody. The label says what the space means and
              leaves the reading of it where it belongs.
            */
            role="group"
            tabIndex={0}
            aria-label="그 사람에게 이 소리는 어디쯤 있었을까요? 가로는 흐릿함에서 선명함, 세로는 가까이 남아 있음에서 멀리 남아 있음. 방향키로 표시를 옮길 수 있습니다."
            onPointerDown={handleFieldPointerDown}
            onPointerMove={handleFieldPointerMove}
            onPointerUp={handleFieldPointerUp}
            onPointerCancel={handleFieldPointerUp}
            onKeyDown={handleFieldKeyDown}
          >
            {echo && (
              <span
                key={echo.key}
                className="sound-clues-scene__echo"
                style={{ left: `${echo.x * 100}%`, top: `${echo.y * 100}%` }}
                aria-hidden="true"
              >
                {[0, 1, 2].map((i) => (
                  <i key={i} style={{ animationDelay: `${i * 160}ms` }} />
                ))}
              </span>
            )}
            {position ? (
              <>
                {/* Dashed lines from the point back to each axis (Figma
                    "projection lines"), drawn live because they follow it. */}
                <span
                  className="sound-clues-scene__projection sound-clues-scene__projection--x"
                  style={{
                    top: `${position.y * 100}%`,
                    left: `${Math.min(position.x, 0.5) * 100}%`,
                    width: `${Math.abs(position.x - 0.5) * 100}%`,
                  }}
                  aria-hidden="true"
                />
                <span
                  className="sound-clues-scene__projection sound-clues-scene__projection--y"
                  style={{
                    left: `${position.x * 100}%`,
                    top: `${Math.min(position.y, 0.5) * 100}%`,
                    height: `${Math.abs(position.y - 0.5) * 100}%`,
                  }}
                  aria-hidden="true"
                />
                <span
                  className="sound-clues-scene__point"
                  style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%` }}
                  aria-hidden="true"
                >
                  <img className="sound-clues-scene__point-glow" src={pointGlow} alt="" />
                  <img className="sound-clues-scene__point-ring" src={pointRing} alt="" />
                  <img className="sound-clues-scene__point-dot" src={myPoint} alt="" />
                  {selectedClue ? <span className="sound-clues-scene__point-label">{selectedClue.label}</span> : null}
                </span>
              </>
            ) : null}
          </div>

          <motion.div variants={fade} initial="initial" animate="animate" transition={enterTransition(reduced)}>
            <Question
              archive={META.archive}
              room={META.korean}
              question="그 사람에게 이 소리는 어디쯤 있었을까요?"
              note="가까운지 먼지, 또렷한지 흐릿한지 점으로 찍어 주세요."
            />
          </motion.div>

          {selectedClue && selectedSoundId ? (
            <>
              <SilkWaveform
                className="sound-clues-scene__wave sound-clues-scene__wave--compact"
                progress={getRuntime(selectedSoundId).progress}
                playing={getRuntime(selectedSoundId).isPlaying}
                reduced={Boolean(reduced)}
              />
              <div className="sound-clues-scene__replay">
                <p>{selectedClue.label}</p>
                <CtaButton variant="secondary" onClick={() => handleClocheClick(selectedClue.id)}>
                  {getRuntime(selectedSoundId).isPlaying ? '일시정지' : '다시 듣기'}
                </CtaButton>
              </div>
            </>
          ) : null}

          <CtaRow>
            <CtaButton disabled={!position} onClick={handleConfirm}>
              이 자리로 기록하기
            </CtaButton>
          </CtaRow>
        </>
      )}

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
