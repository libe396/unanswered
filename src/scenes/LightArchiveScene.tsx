import { useChoiceReplay } from '../hooks/useChoiceReplay';
import { useInteractionClock } from '../hooks/useInteractionClock';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { analyzeImage } from '../lib/imageAnalysis.js';
import { LightTransformation } from '../components/LightTransformation';
import { ARCHIVE_META } from '../archiveMeta.js';
import { EMOTION_KEYWORDS, MAX_EMOTION_KEYWORDS } from '../data/content';
import { useExperienceStore } from '../store/experienceStore';
import { logSceneTracking, useSceneTracking } from '../hooks/useSceneTracking';
import { playClueRecordedSignature } from '../lib/postElevatorAudio';
import { BOARD_META } from '../lib/board';
import {
  Stage,
  StageHud,
  TopBar,
  Question,
  CtaButton,
  CtaRow,
  enter,
  enterTransition,
} from '../components/stage';
import type { LightAnalysisRules } from '../types';
import './LightArchiveScene.css';

const ARCHIVE_IMAGE_MODULES = import.meta.glob('../assets/archive/light-trace-*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
/* Display-only WebP copies (2026-11-03): the PNGs are 1.6–2.7MB each and slowed
   the booth. The grid and the full-screen photo show these; the analysis, the
   transformation and the stored imagePath still read the original PNG, so
   the light rules — and the phone report's lightRulesCache — are unchanged. */
const ARCHIVE_PREVIEW_MODULES = import.meta.glob('../assets/archive/preview/light-trace-*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const ARCHIVE_THUMB_MODULES = import.meta.glob('../assets/archive/thumb/light-trace-*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const ROOM_RENDER = `${import.meta.env.BASE_URL}assets/rooms/light.webp`;
const META = BOARD_META.light;
const ROOM_LABEL = `ROOM ${META.no} · ${META.latin}`;

/** R1-0 holds the room render on its own for this long, then the room opens. */
const ENTRY_HOLD_MS = 2000;

interface ArchiveImage {
  id: string;
  label: string;
  /** The original PNG — the only source the analysis reads. */
  src: string;
  previewSrc: string;
  thumbSrc: string;
}

function buildArchiveImages(): ArchiveImage[] {
  const meta = ARCHIVE_META as Array<{ slot: string; label: string }>;
  // Metadata order and explicit slot paths are authoritative, never ZIP/file order.
  return meta.map(({ slot, label }) => {
    const src = ARCHIVE_IMAGE_MODULES[`../assets/archive/light-trace-${slot}.png`];
    if (!src) throw new Error(`Missing light trace image: ${slot}`);
    const previewSrc = ARCHIVE_PREVIEW_MODULES[`../assets/archive/preview/light-trace-${slot}.webp`] ?? src;
    const thumbSrc = ARCHIVE_THUMB_MODULES[`../assets/archive/thumb/light-trace-${slot}.webp`] ?? previewSrc;
    return { id: `IMAGE_${slot}`, label, src, previewSrc, thumbSrc };
  });
}

/** Figma R1B-1: "순서는 관객마다 섞임". Shuffled once per visit to the room. */
function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/*
  R1B-2 pin seats, read off Figma (1387:212 …). Each is the dot's top-left on
  the 1920×1080 stage; the line and the label hang to its right.
*/
const PIN_SEATS: Record<string, { x: number; y: number }> = {
  그리움: { x: 412, y: 412 },
  설렘: { x: 1292, y: 322 },
  고요함: { x: 852, y: 552 },
  슬픔: { x: 1552, y: 492 },
  따뜻함: { x: 292, y: 632 },
  공허함: { x: 1172, y: 632 },
  낯섦: { x: 632, y: 322 },
  불안: { x: 1632, y: 692 },
  평온: { x: 512, y: 772 },
  아련함: { x: 972, y: 752 },
};

/**
 * R1-0 → R1B-1 → R1B-2 → R1B-3/4 — the LIGHT room, rebuilt against the Figma
 * Main section. `entry` is the room render on its own; `browse` the 5×2 photo
 * grid; `feeling` the chosen photo full screen with word pins on it; `reading`
 * the light stage (R1B-3 while it transforms, R1B-4 once it is done).
 */
type Phase = 'entry' | 'browse' | 'feeling' | 'reading';

/*
  The two questions this Zone asks, and how each one answers.

  Naming them is the whole of what tracking needs from a scene: the image grid
  holds one choice at a time, the feeling row holds several. Everything the
  report reads later is derived from events filed under these two names.
*/
const TRACKING_GROUPS = { image: 'single', emotion: 'multi' } as const;

export function LightArchiveScene() {
  const archiveImages = useMemo(buildArchiveImages, []);
  const gridOrder = useMemo(() => shuffled(archiveImages.map((_, idx) => idx)), [archiveImages]);
  const storedLightArchive = useExperienceStore((s) => s.lightArchive);
  const setLightArchive = useExperienceStore((s) => s.setLightArchive);
  const completeScene = useExperienceStore((s) => s.completeScene);
  const returnToBoard = useExperienceStore((s) => s.returnToBoard);
  const reportId = useExperienceStore((s) => s.investigator?.reportId ?? null);
  const tracking = useSceneTracking('lightArchive', TRACKING_GROUPS);
  const reduced = useReducedMotion();

  const [phase, setPhase] = useState<Phase>('entry');
  const finishReplay = useChoiceReplay('lightArchive', phase, phase === 'browse' || phase === 'feeling', '.light-archive-scene');
  // Seeded from any answer this visit already saved — e.g. via Back
  // navigation and back forward again — so re-confirming without changing
  // anything re-saves the same choice instead of a blank one.
  const [selectedIdx, setSelectedIdx] = useState<number | null>(() => {
    if (!storedLightArchive) return null;
    const idx = archiveImages.findIndex((img) => img.id === storedLightArchive.imageId);
    return idx === -1 ? null : idx;
  });
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>(
    () => storedLightArchive?.rules.emotionKeywords ?? [],
  );
  const [rules, setRules] = useState<LightAnalysisRules | null>(() => storedLightArchive?.rules ?? null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [analysisStartedAt, setAnalysisStartedAt] = useState(0);

  const interactionNow = useInteractionClock();
  const enteredAtRef = useRef(interactionNow());

  const selectedImage = selectedIdx !== null ? archiveImages[selectedIdx] : null;

  /* R1-0: the render alone, then the room opens around it. */
  useEffect(() => {
    if (phase !== 'entry') return;
    const timer = window.setTimeout(() => setPhase('browse'), reduced ? 600 : ENTRY_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [phase, reduced]);

  useEffect(() => {
    setSaved(false);
  }, []);

  useEffect(() => { tracking.openGroup('image'); }, [tracking]);

  function nextKeywords(prev: string[], ko: string): string[] {
    if (prev.includes(ko)) return prev.filter((k) => k !== ko);
    if (prev.length >= MAX_EMOTION_KEYWORDS) return [...prev.slice(1), ko];
    return [...prev, ko];
  }

  function toggleKeyword(ko: string) {
    /*
      Computed from the rendered value rather than inside a functional updater:
      React invokes updaters twice under StrictMode, and a tracker called from
      in there would record every feeling the visitor picked twice over.
    */
    const next = nextKeywords(selectedKeywords, ko);
    setSelectedKeywords(next);
    tracking.setSelection('emotion', next);
  }

  async function startAnalysis() {
    if (!selectedImage) return;
    setAnalysisStartedAt(performance.now());
    finishReplay();
    tracking.commit('emotion');
    setPhase('reading');
    setRules(null);

    const analysis = await analyzeImage(selectedImage.src);
    const mergedRules = { ...analysis, emotionKeywords: selectedKeywords } as LightAnalysisRules;
    setRules(mergedRules);
  }

  function handleConfirm() {
    if (!selectedImage || !rules || saved) return;
    setSaved(true);
    setLightArchive({
      imageId: selectedImage.id,
      imagePath: selectedImage.src,
      rules,
      variation: 1,
      selectDwellMs: interactionNow() - enteredAtRef.current,
    });
    tracking.save();
    logSceneTracking('lightArchive', tracking);
    playClueRecordedSignature();
    completeScene('lightArchive');
  }

  const fade = enter(reduced);

  return (
    <Stage className={`light-archive-scene light-archive-scene--${phase}`} backdrop={ROOM_RENDER}>
      {/* ── backdrop ───────────────────────────────────────────────────────
          One room render for every step but R1B-2. Sharp on entry (R1-0),
          then blurred and dimmed behind the grid and the light stage. */}
      <div className="light-archive-scene__room" aria-hidden="true">
        <img src={ROOM_RENDER} alt="" className="light-archive-scene__room-img" />
        <div className="light-archive-scene__room-dim" />
        <div className="light-archive-scene__vignette" />
      </div>

      <AnimatePresence>
        {phase === 'feeling' && selectedImage ? (
          <motion.div
            key="photo"
            className="light-archive-scene__photo-full"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.2 : 0.5 }}
          >
            <img src={selectedImage.previewSrc} alt="" />
            <div className="light-archive-scene__photo-dim" />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {phase !== 'entry' ? <div className="light-archive-scene__top-fade" aria-hidden="true" /> : null}

      {phase === 'entry' ? (
        <button
          type="button"
          className="light-archive-scene__entry-skip"
          onClick={() => setPhase('browse')}
          aria-label="방으로 들어가기"
        />
      ) : null}

      {/* ── R1B-1 사진 고르기 ─────────────────────────────────────────────── */}
      {phase === 'browse' ? (
        <>
          <motion.div variants={fade} initial="initial" animate="animate" transition={enterTransition(reduced)}>
            <Question archive={META.archive} room={META.korean} question="그 사람은 어디에 머물렀을까요?" />
          </motion.div>
          <motion.div
            className="light-archive-scene__grid"
            data-node-id="1386:167"
            variants={fade}
            initial="initial"
            animate="animate"
            transition={enterTransition(reduced, 0.12)}
          >
            {gridOrder.map((idx) => {
              const img = archiveImages[idx];
              const isSelected = selectedIdx === idx;
              const isHovered = hoveredIdx === idx;
              return (
                <button
                  key={img.id}
                  type="button"
                  className={`light-archive-scene__cell${isSelected ? ' is-selected' : ''}${
                    isHovered ? ' is-hovered' : ''
                  }${hoveredIdx !== null && !isHovered ? ' is-dimmed' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={img.label}
                  /*
                    Looking and choosing are separate acts, and the grid shows
                    every image at once — so "viewing an image" is the pointer
                    resting on it. Focus is bound as well so a keyboard visitor
                    is recorded on the same terms as a pointer one.
                  */
                  onPointerEnter={() => {
                    setHoveredIdx(idx);
                    tracking.viewStart('image', img.id);
                  }}
                  onPointerLeave={() => {
                    setHoveredIdx((current) => (current === idx ? null : current));
                    tracking.viewEnd('image', img.id);
                  }}
                  onFocus={() => {
                    setHoveredIdx(idx);
                    tracking.viewStart('image', img.id);
                  }}
                  onBlur={() => {
                    setHoveredIdx((current) => (current === idx ? null : current));
                    tracking.viewEnd('image', img.id);
                  }}
                  onClick={() => {
                    setSelectedIdx(idx);
                    tracking.select('image', img.id);
                  }}
                >
                  <img src={img.thumbSrc} alt="" className="light-archive-scene__cell-img" />
                </button>
              );
            })}
          </motion.div>
          <CtaRow>
            <CtaButton
              disabled={selectedIdx === null}
              onClick={() => {
                finishReplay();
                tracking.commit('image');
                tracking.openGroup('emotion');
                setPhase('feeling');
              }}
            >
              이 사진으로 정하기
            </CtaButton>
          </CtaRow>
        </>
      ) : null}

      {/* ── R1B-2 단어 고르기 ─────────────────────────────────────────────── */}
      {phase === 'feeling' && selectedImage ? (
        <>
          <motion.div variants={fade} initial="initial" animate="animate" transition={enterTransition(reduced, 0.2)}>
            <Question archive={META.archive} room={META.korean} question="그 순간은 어떤 느낌인가요?" />
          </motion.div>
          <p className="light-archive-scene__count" aria-live="polite">
            {`${selectedKeywords.length} / ${MAX_EMOTION_KEYWORDS}`}
          </p>
          <div className="light-archive-scene__pins" role="group" aria-label="느낌 단어">
            {EMOTION_KEYWORDS.map((kw, i) => {
              const seat = PIN_SEATS[kw.ko] ?? { x: 200 + (i % 5) * 320, y: 360 + Math.floor(i / 5) * 200 };
              const on = selectedKeywords.includes(kw.ko);
              return (
                <motion.button
                  key={kw.ko}
                  type="button"
                  className={`light-archive-scene__pin${on ? ' is-selected' : ''}`}
                  style={{ left: seat.x, top: seat.y }}
                  aria-pressed={on}
                  onClick={() => toggleKeyword(kw.ko)}
                  variants={fade}
                  initial="initial"
                  animate="animate"
                  transition={enterTransition(reduced, 0.35 + (reduced ? 0 : i * 0.05))}
                >
                  <span className="light-archive-scene__pin-dot" />
                  <span className="light-archive-scene__pin-line" />
                  <span className="light-archive-scene__pin-label">{kw.ko}</span>
                </motion.button>
              );
            })}
          </div>
          <CtaRow>
            <CtaButton disabled={selectedKeywords.length === 0} onClick={startAnalysis}>
              빛으로 번지게 하기
            </CtaButton>
          </CtaRow>
        </>
      ) : null}

      {/* ── R1B-3 변환 중 / R1B-4 변환 결과 ────────────────────────────────── */}
      {phase === 'reading' && selectedImage ? (
        rules ? (
          <LightTransformation
            startedAt={analysisStartedAt}
            src={selectedImage.src}
            rules={rules}
            onConfirm={handleConfirm}
            saved={saved}
          />
        ) : (
          <p className="light-archive-scene__reading" role="status">
            사진에서 빛의 단서를 찾고 있습니다.
          </p>
        )
      ) : null}

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
