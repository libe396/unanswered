import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import { useCallback, useState, type ComponentType } from 'react';
import { useExperienceStore } from '../store/experienceStore';
import { useCrossSceneDebug } from '../hooks/useCrossSceneDebug';
import { LandingScene } from '../scenes/LandingScene';
import { BoardScene } from '../scenes/BoardScene';
import { ElevatorArrivalScene } from '../scenes/ElevatorArrivalScene';
import { IntroScene } from '../scenes/IntroScene';
import { IntroFilmScene } from '../scenes/IntroFilmScene';
import { InvestigationStartScene } from '../scenes/InvestigationStartScene';
import { RegistrationScene } from '../scenes/RegistrationScene';
import { LightArchiveScene } from '../scenes/LightArchiveScene';
import {
  CollectedTrace01Scene,
  CollectedTrace02Scene,
  CollectedTrace03Scene,
} from '../scenes/CollectedTraceScene';
import { RecordLayerFirstVisitScene } from '../scenes/RecordLayerFirstVisitScene';
import { Zone03IntroScene } from '../scenes/Zone03IntroScene';
import { SoundCluesScene } from '../scenes/SoundCluesScene';
import { MemorySketchScene } from '../scenes/MemorySketchScene';
import { SentenceCluesScene } from '../scenes/SentenceCluesScene';
import { RecordLayerSecondVisitScene } from '../scenes/RecordLayerSecondVisitScene';
import { FinalReportScene } from '../scenes/FinalReportScene';
import type { SceneId } from '../types';
import { DevSceneNav } from './DevSceneNav';
import { DevSceneNavigator } from './DevSceneNavigator';
import { PostElevatorSoundManager } from './PostElevatorSoundManager';
import { ZoneLabel } from './ZoneLabel';
import { ArchiveHUD } from './ArchiveHUD';
import { HesitationNudge } from './HesitationNudge';
import { BackButton } from './BackButton';
import { ZoneExperienceHost } from './ZoneExperienceHost';
import { ZONE_FILMS } from '../data/zoneFilms';

const SCENE_COMPONENTS: Record<SceneId, ComponentType> = {
  landing: LandingScene,
  intro: IntroScene,
  introFilm: IntroFilmScene,
  elevatorArrival: ElevatorArrivalScene,
  board: BoardScene,
  investigationStart: InvestigationStartScene,
  registration: RegistrationScene,
  lightArchive: LightArchiveScene,
  recordLayerFirstVisit: RecordLayerFirstVisitScene,
  collectedTrace01: CollectedTrace01Scene,
  zone03Intro: Zone03IntroScene,
  soundClues: SoundCluesScene,
  collectedTrace02: CollectedTrace02Scene,
  memorySketch: MemorySketchScene,
  collectedTrace03: CollectedTrace03Scene,
  sentenceClues: SentenceCluesScene,
  recordLayerSecondVisit: RecordLayerSecondVisitScene,
  finalReport: FinalReportScene,
};

const motionVariants: Variants = {
  initial: { opacity: 0, scale: 0.98, filter: 'blur(8px)' },
  animate: { opacity: 1, scale: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, scale: 1.02, filter: 'blur(8px)' },
};

const reducedVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

/** A true cut: no fade in, no fade out, no blur, no scale. */
const cutVariants: Variants = {
  initial: { opacity: 1 },
  animate: { opacity: 1 },
  exit: { opacity: 1 },
};

/**
 * Landing and Elevator Entry are joined by a match cut, so both are listed.
 *
 * Landing ends on a vertical line of light and Elevator Entry opens on the same
 * line in the same place, which only works as one continuous shot if nothing at
 * all happens between the two frames.
 *
 * Both ends have to be listed, not just the incoming one. AnimatePresence keeps
 * an exiting child rendered with the props it last had, so listing only 'intro'
 * left Landing exiting on the default 0.9s blur-and-scale — and because the mode
 * is "wait", the elevator did not mount until that finished. Measured: the store
 * changed at 1312ms and IntroScene mounted at 2228ms, with a blurred gap in
 * between where the cut was supposed to be.
 */
const MATCH_CUT_SCENES: ReadonlySet<SceneId> = new Set<SceneId>([
  /*
    Since the Figma rebuild, Landing no longer hands over to the elevator's
    line of light; it hands over to M0-R, which is the same board with a
    modal on top. A crossfade there would dissolve the board into itself, so
    the two cut. ('intro' used to be listed for the old Landing→Elevator
    match cut — that pair no longer meets.)
  */
  'landing',
  'registration',
]);

/**
 * Scenes that arrive through black: a plain fade out, then a plain fade in,
 * 500ms each way, no blur and no scale — §3 of the rebuild spec's "블랙
 * 크로스페이드". The elevator opens out of the dark, the film closes into
 * it, and the board is found on the far side of it.
 */
const THROUGH_BLACK_SCENES: ReadonlySet<SceneId> = new Set<SceneId>([
  'intro',
  'introFilm',
  'board',
  'lightArchive',
]);

const throughBlackVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

/**
 * Scenes rebuilt against the Figma Main section.
 *
 * Each one carries its own top bar, HUD and status line at fixed seats on a
 * 1920×1080 stage, so the pre-rebuild overlays — ZoneLabel, BackButton, the
 * ArchiveHUD and the hesitation nudge — must not be drawn over them as well.
 * A Scene leaves this set only by being rebuilt into it.
 */
const REBUILT_SCENES: ReadonlySet<SceneId> = new Set<SceneId>([
  'landing',
  'registration',
  'intro',
  'introFilm',
  'board',
  'lightArchive',
  'soundClues',
  'memorySketch',
  'sentenceClues',
  'finalReport',
]);

export function SceneController() {
  const currentScene = useExperienceStore((s) => s.currentScene);
  const visitId = useExperienceStore((s) => s.visitId);
  const [readyScene, setReadyScene] = useState<SceneId | null>(null);
  const handleReady = useCallback((scene: SceneId, ready: boolean) => setReadyScene(ready ? scene : null), []);
  const isZone = Boolean(ZONE_FILMS[currentScene]);
  const interactionReady = !isZone || readyScene === currentScene;
  const prefersReducedMotion = useReducedMotion();
  useCrossSceneDebug();
  const ActiveScene = SCENE_COMPONENTS[currentScene];
  const isMatchCut = MATCH_CUT_SCENES.has(currentScene);
  const isThroughBlack = THROUGH_BLACK_SCENES.has(currentScene);

  /*
    The Scene that is actually on screen. `currentScene` changes as soon as a
    Scene completes, but with mode="wait" the outgoing Scene stays mounted for
    its whole exit — so anything rendered outside AnimatePresence that reads
    the store directly runs ahead of what the visitor is looking at.
    `onExitComplete` fires exactly as the incoming Scene mounts, which is the
    beat the ArchiveHUD's zone marker should move on.
  */
  const [displayedScene, setDisplayedScene] = useState<SceneId>(currentScene);

  /* Either end of a transition counts: the overlays must already be gone as a
     rebuilt Scene arrives, and must not reappear over the one leaving. */
  const isRebuilt = REBUILT_SCENES.has(displayedScene) || REBUILT_SCENES.has(currentScene);

  const variants = isMatchCut
    ? cutVariants
    : prefersReducedMotion
      ? reducedVariants
      : isThroughBlack
        ? throughBlackVariants
        : motionVariants;
  const transition = isMatchCut
    ? { duration: 0 }
    : prefersReducedMotion
      ? { duration: 0.15 }
      : isThroughBlack
        ? { duration: 0.5, ease: 'easeInOut' as const }
        : { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <>
      <PostElevatorSoundManager currentScene={currentScene} suspended={!interactionReady} />
      <AnimatePresence
        mode="wait"
        onExitComplete={() => setDisplayedScene(useExperienceStore.getState().currentScene)}
      >
        {!isZone && <motion.div
          key={currentScene}
          className="scene-frame"
          initial="initial"
          animate="animate"
          exit="exit"
          variants={variants}
          transition={transition}
        >
          <ActiveScene />
        </motion.div>}
      </AnimatePresence>
      <ZoneExperienceHost key={visitId} currentScene={currentScene} components={SCENE_COMPONENTS} onReady={handleReady} />
      {interactionReady && !isRebuilt && <ZoneLabel />}
      {interactionReady && !isRebuilt && <BackButton />}
      {/* Decides for itself which Zones it belongs on — see ArchiveHUD. */}
      {interactionReady && !isRebuilt && <ArchiveHUD scene={isZone ? currentScene : displayedScene} />}
      {interactionReady && !isRebuilt && (
        <HesitationNudge key={`${visitId}-${currentScene}`} scene={currentScene} />
      )}
      {/* Above every Scene and below nothing. Static, decorative, never
          interactive — see .grain-overlay in styles/global.css. */}
      <div className="grain-overlay" aria-hidden="true" />
      <DevSceneNav />
      <DevSceneNavigator />
    </>
  );
}
