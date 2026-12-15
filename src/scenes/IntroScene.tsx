import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CtaButton, Stage, StageHud } from '../components/stage';
import { useExperienceStore } from '../store/experienceStore';
import lightSpill from '../assets/elevator/light-spill.svg';
import './IntroScene.css';

/*
 * One readout, read in order, only ever one line on screen at a time. The
 * last line is the only place arrival is announced as finished — the LED
 * above no longer carries a "도착지 확인 중" caption of its own, which is
 * what used to leave the Scene claiming to be mid-check and complete at the
 * same moment. Terminology is "도착" throughout; "목적지" is not used.
 */
const STATUS_LINES = [
  '조사할 기록을 찾았습니다.',
  '기록은 여러 방에 흩어져 있습니다.',
  '도착했습니다.',
];

/**
 * Arrival timings. This Scene does not open on the elevator — it opens on the
 * line of light the Memory Field was compressed into, which is still on screen
 * from the previous Scene. The seam runs out to full height, the doors part
 * around it, and only then is there an elevator. Landing's collapse plus these
 * two beats is the whole entry, and it has to stay under three seconds.
 */
const SEAM_EXTEND_MS = 450;
const DOOR_OPEN_MS = 1150;
const STATUS_READING_HOLD_MS = 2200;

export function IntroScene() {
  const completeScene = useExperienceStore((s) => s.completeScene);
  const investigator = useExperienceStore((s) => s.investigator);
  const prefersReducedMotion = useReducedMotion();
  const timeScale = prefersReducedMotion ? 0.4 : 1;

  const [seamExtended, setSeamExtended] = useState(false);
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [statusIndex, setStatusIndex] = useState(0);
  const [departureReady, setDepartureReady] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  // Literal car-floor readout: the elevator descends from 3F to B1 on
  // departure (see handleApprove). Displayed with its unit rather than as a
  // bare "3", which read as an unexplained number.
  const [floor, setFloor] = useState('3F');
  const [floorFlicker, setFloorFlicker] = useState(false);
  const [departing, setDeparting] = useState(false);

  const timeoutsRef = useRef<number[]>([]);
  const animationFramesRef = useRef<number[]>([]);
  const elevatorAudioRef = useRef<HTMLAudioElement | null>(null);

  function schedule(fn: () => void, ms: number) {
    timeoutsRef.current.push(window.setTimeout(fn, ms));
  }

  function scheduleNextFrame(fn: () => void) {
    animationFramesRef.current.push(window.requestAnimationFrame(fn));
  }

  function setElevatorVolume(volume: number) {
    const audio = elevatorAudioRef.current;
    if (!audio) return;
    audio.volume = Math.max(0, Math.min(volume, 0.14));
  }

  function playElevatorSound(volume: number) {
    const audio = elevatorAudioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setElevatorVolume(volume);
    void audio.play().catch(() => {
      // Audio is atmospheric only; browser autoplay policy must never block the Scene.
    });
  }

  function stopElevatorSound() {
    const audio = elevatorAudioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
  }

  useEffect(() => {
    const elevatorAudio = new Audio(`${import.meta.env.BASE_URL}audio/elevator-open.wav`);
    elevatorAudio.preload = 'auto';
    elevatorAudio.loop = false;
    elevatorAudio.volume = 0;
    elevatorAudioRef.current = elevatorAudio;

    const seamAt = SEAM_EXTEND_MS * timeScale;
    const openAt = seamAt + DOOR_OPEN_MS * timeScale;
    // Everything the car does waits for the doors — the status readout must not
    // already be running behind a closed door.
    const interior = openAt * 0.75;

    if (import.meta.env.DEV) console.info('[entry] elevator-mounted');

    schedule(() => setSeamExtended(true), 40);
    schedule(() => {
      if (import.meta.env.DEV) console.info('[entry] door-open-start');
      setDoorsOpen(true);
      scheduleNextFrame(() => playElevatorSound(0.09));
    }, seamAt);
    schedule(() => setElevatorVolume(0.055), openAt + 600 * timeScale);
    // Give the longer middle line extra reading time, including reduced motion.
    schedule(() => setStatusIndex(1), interior + 2700 * timeScale);
    schedule(() => setStatusIndex(2), interior + 3700 * timeScale + STATUS_READING_HOLD_MS);
    // The departure interaction only appears once the destination readout
    // above has settled — never on entry, and never mid-animation.
    schedule(() => setDepartureReady(true), interior + 4700 * timeScale + STATUS_READING_HOLD_MS);

    return () => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      animationFramesRef.current.forEach((id) => window.cancelAnimationFrame(id));
      timeoutsRef.current = [];
      animationFramesRef.current = [];
      stopElevatorSound();
      elevatorAudioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleApprove() {
    // Guards against double-input while the departure sequence is already running.
    if (!departureReady || isApproving) return;
    setIsApproving(true);

    const stillness = 400 * timeScale;
    const doorAt = stillness + 250 * timeScale;
    const leaveAt = doorAt + (prefersReducedMotion ? 500 : 1100) * timeScale;

    schedule(() => {
      setFloorFlicker(true);
      setFloor('B1');
      setElevatorVolume(0.035);
    }, stillness);
    schedule(() => {
      setDeparting(true);
      setElevatorVolume(0.012);
    }, doorAt);
    schedule(() => {
      stopElevatorSound();
      completeScene('intro');
    }, leaveAt);
  }

  const vibrationAnimate = prefersReducedMotion
    ? {}
    : isApproving
      ? { x: [0, 1.4, -1.1, 1.6, -0.8, 0], y: [0, -0.6, 0.5, -0.4, 0.3, 0] }
      : { x: [0, 0.5, -0.4, 0.3, 0], y: [0, -0.3, 0.2, -0.2, 0] };
  const vibrationTransition = prefersReducedMotion
    ? { duration: 0 }
    : isApproving
      ? { duration: 0.5, repeat: 2, ease: 'easeInOut' as const }
      : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' as const };

  const sceneClass = [
    'intro-scene',
    seamExtended ? 'intro-scene--seam-extended' : '',
    doorsOpen ? 'intro-scene--open' : '',
    isApproving ? 'intro-scene--moving' : '',
    floorFlicker ? 'intro-scene--arrived' : '',
    departing ? 'intro-scene--departing' : '',
  ]
    .filter(Boolean)
    .join(' ');

  /*
   * E2 (Figma 1502:1398): the car stands still with its doors shut, the light
   * behind them showing only through the seam, and the readout and the one
   * action sit in the gap of that seam. The choreography is the pre-rebuild
   * elevator's, unchanged — the seam lighting up, the door sound, the three
   * status lines, then 기록 열기 → floor flicker, shake, blackout.
   */
  return (
    <Stage className={sceneClass}>
      <motion.div
        className="intro-scene__car"
        animate={vibrationAnimate}
        transition={vibrationTransition}
      >
        <div className="intro-scene__door intro-scene__door--l" aria-hidden="true" />
        <div className="intro-scene__door intro-scene__door--r" aria-hidden="true" />
        <img className="intro-scene__spill" src={lightSpill} width={900} height={900} alt="" aria-hidden="true" />
        <span className="intro-scene__seam intro-scene__seam--top" aria-hidden="true" />
        <span className="intro-scene__seam intro-scene__seam--bottom" aria-hidden="true" />

        <motion.div
          className="intro-scene__floor"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.4 * timeScale, delay: 1.8 * timeScale }}
        >
          <p className={`intro-scene__floor-no${floorFlicker ? ' is-flicker' : ''}`}>{floor}</p>
          <p className="intro-scene__floor-caption">FLOOR</p>
          <div className="intro-scene__floor-bars" aria-hidden="true">
            <span /><span /><span /><span /><span className="is-current" />
          </div>
        </motion.div>

        <motion.div
          className="intro-scene__readout"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2 * timeScale, delay: 2.3 * timeScale }}
        >
          <p className="intro-scene__status-label">STATUS</p>
          <div className="intro-scene__status" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.p
                key={statusIndex}
                className="intro-scene__status-line"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.35 }}
              >
                {STATUS_LINES[statusIndex]}
              </motion.p>
            </AnimatePresence>
          </div>

          {/* The slot is reserved from the start so the line above never jumps. */}
          <div className="intro-scene__depart-slot">
            <AnimatePresence>
              {departureReady && !isApproving ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.9 * timeScale, ease: [0.22, 1, 0.36, 1] }}
                >
                  <CtaButton onClick={handleApprove}>기록 열기</CtaButton>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </motion.div>
      </motion.div>

      <StageHud recordId={investigator?.reportId ?? null} />

      {/* Departure fades the whole car to black, so Intro Film's dark first
          frame reads as the far side of the same darkness. */}
      <div className="intro-scene__blackout" aria-hidden="true" />
    </Stage>
  );
}
