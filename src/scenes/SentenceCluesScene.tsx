import { useChoiceReplay } from '../hooks/useChoiceReplay';
import { buildSentenceNarrativeContext, describeLightClue } from '../lib/sentenceNarrative';
import { useInteractionClock } from '../hooks/useInteractionClock';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  MEMORY_ROOM_OBJECTS,
  SOUND_CLUES,
  SENTENCE_MAX_FRAGMENTS,
  SENTENCE_MIN_FRAGMENTS,
  SENTENCE_MIN_NON_ENDING_BEFORE_ENDING,
  SENTENCE_RECONSTRUCTION_FRAGMENTS,
} from '../data/content';
import type { SentenceReconstructionFragment } from '../data/content';
import { useExperienceStore } from '../store/experienceStore';
import { logSceneTracking, useSceneTracking } from '../hooks/useSceneTracking';
import { detectSentencePatterns } from '../lib/sentencePatterns';
import { playClueRecordedSignature, startFinalReportBgmLayer } from '../lib/postElevatorAudio';
import {
  SENTENCE_GROUP,
  SENTENCE_TRACKING_GROUPS,
  deriveSentenceBehavioralTrace,
  summarizeSentence,
} from '../lib/sentenceTracking';
import { SENTENCE_THRESHOLDS } from '../lib/sentenceThresholds';
import {
  NO_TARGET_MESSAGE,
  findQuestionTarget,
  generateFragmentQuestion,
  type SentenceQuestionResult,
} from '../lib/sentenceQuestionService';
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
import { ZONE_INFO } from '../data/zones';
import type { SceneBehaviorRecord } from '../types';
import './SentenceCluesScene.css';

const STOPWORDS = new Set([
  '나는', '내가', '나를', '나의', '아직', '정말', '어떤', '그리고', '하지만', '그때', '이것', '저것',
]);

// Longest-first so e.g. '으로' strips before the shorter '로' would misfire on it.
const TRAILING_PARTICLES = [
  '에서', '으로', '까지', '부터', '이랑', '하고', '이나',
  '은', '는', '이', '가', '을', '를', '의', '에', '로', '와', '과', '도', '만',
];

function stripTrailingParticle(token: string): string {
  for (const particle of TRAILING_PARTICLES) {
    if (token.length > particle.length + 1 && token.endsWith(particle)) {
      return token.slice(0, -particle.length);
    }
  }
  return token;
}

function extractRepeatedKeywords(texts: string[]): string[] {
  const counts = new Map<string, number>();
  texts.forEach((text) => {
    const tokens = text
      .split(/[\s,.!?~"'…·]+/)
      .map((token) => stripTrailingParticle(token))
      .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
    new Set(tokens).forEach((token) => {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    });
  });
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([token]) => token);
}

const FRAGMENT_BY_ID = new Map(SENTENCE_RECONSTRUCTION_FRAGMENTS.map((f) => [f.id, f]));
const textOf = (id: string) => FRAGMENT_BY_ID.get(id)?.text ?? '';
const roleOf = (id: string) => FRAGMENT_BY_ID.get(id)?.narrativeRole;

/** A short archive-style code — "01".."20" — on the same visual footing as
 *  this exhibition's other catalogue marks (LIGHT's "RULE 01", SOUND's
 *  "SOUND 01"). Purely presentational: nothing downstream (tracking, the
 *  store) ever sees it. */
function archiveCodeOf(fragmentId: string): string {
  const index = SENTENCE_RECONSTRUCTION_FRAGMENTS.findIndex((f) => f.id === fragmentId);
  return String(index + 1).padStart(2, '0');
}

/** Non-`ending` fragments first, in draw order, `ending` fragments last, in
 *  their own draw order — the one reordering this Zone still does, applied
 *  only where the visitor actually reads the account (Reconstruction,
 *  Restored Record), never to the live tray while still drawing. */
function orderedForReading(drawnIds: readonly string[]): string[] {
  const nonEnding = drawnIds.filter((id) => roleOf(id) !== 'ending');
  const ending = drawnIds.filter((id) => roleOf(id) === 'ending');
  return [...nonEnding, ...ending];
}

/**
 * The ENDING gate (records 17–20 stay shut until two other records are drawn),
 * off.
 *
 * Off means the wall is twenty equal records from the first frame: no LOCKED
 * mark, no card in a third state, and no line of the instruction explaining a
 * rule the visitor never meets. It is a flag rather than a deletion because
 * the rule itself is a narrative decision, not a layout one —
 * `isEndingLocked`, `SENTENCE_MIN_NON_ENDING_BEFORE_ENDING` and the sentence
 * that announces the unlock are all still here, and flipping this back to
 * `true` restores every one of them.
 *
 * It does not touch what gets recorded: SENTENCE_MIN_FRAGMENTS/
 * SENTENCE_MAX_FRAGMENTS (3–5) and every tracking call are unchanged.
 */
const ENDING_LOCK_ENABLED = false;

/**
 * The four phases that are one screen.
 *
 * Reconstruction, Discovering, Question and Restored Record are not four
 * Scenes — they are one sheet of paper being filled in, and the sheet has to
 * stay in the same place on the screen the whole time or the Zone reads as a
 * form with three pages. Discovering is in the list for exactly that reason:
 * on its own it was a lone line on an empty screen, so the sheet vanished
 * between step 1 and step 2 and came back somewhere slightly different.
 *
 * The phase machine itself is untouched — only where these phases draw.
 */
const RECORD_PHASES: readonly Phase[] = ['reconstruction', 'discovering', 'question', 'restoredRecord'];

const META = BOARD_META.sentence;
const ROOM_LABEL = roomTitle('sentence');
const ROOM_RENDER = `${import.meta.env.BASE_URL}assets/rooms/sentence.webp`;
/** R4B-4: the finished record holds for a second, then the board collects it. */
const AUTO_BOARD_MS = 1000;

/** The words in the story so far that came from the visitor's own answers —
 *  drawn in violet (R4B-1). Object names are added per visit. */
const CLUE_WORDS = [
  '희미한 빛', '은은한 빛', '선명한 빛',
  '위쪽 왼편', '위쪽 오른편', '아래쪽 왼편', '아래쪽 오른편', '위쪽', '아래쪽', '왼편', '오른편', '한가운데',
  '손짓의 흔적',
  '가까운 곳', '먼 곳', '적당한 거리', '희미하게', '또렷하게', '어렴풋이',
];

type StoryLine = { tag: string; text: string };

/** The narrative's paragraphs as R4B-1's tagged lines: one sentence a line,
 *  each marked with the room it came from. The bridge line is shown only when
 *  objects were chosen, as before. */
function buildStoryLines(paragraphs: readonly string[], hasObjects: boolean): StoryLine[] {
  const tags = ['LIGHT', 'MEMORY', 'SOUND', '—'];
  const lines: StoryLine[] = [];
  paragraphs.forEach((paragraph, index) => {
    if (index >= 3 && !hasObjects) return;
    paragraph
      .split(/(?<=\.)\s+/)
      .filter(Boolean)
      .forEach((text) => lines.push({ tag: tags[index] ?? '—', text }));
  });
  return lines;
}

function highlight(text: string, words: readonly string[]): ReactNode[] {
  const sorted = [...new Set(words)].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!sorted.length) return [text];
  const pattern = new RegExp(`(${sorted.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return text.split(pattern).map((part, index) =>
    sorted.includes(part) ? (
      <span key={index} className="sentence-clues-scene__clue">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * Hangul Compatibility Jamo — a single ㄱ-ㅎ / ㅏ-ㅣ, i.e. a syllable that was
 * never finished. One of these at the very end of an answer is what is left
 * when a visitor commits out of a half-typed character, so it is dropped on
 * the way into the record. Exactly one, and only at the end: everything the
 * visitor actually wrote is kept as written.
 */
const TRAILING_LONE_JAMO = /[\u3131-\u318E]$/;

function dropTrailingLoneJamo(value: string): string {
  return TRAILING_LONE_JAMO.test(value) ? value.slice(0, -1).trimEnd() : value;
}

const RESPONSE_MIN_HEIGHT = 45;
const RESPONSE_MAX_HEIGHT = 135;

const RESPONSE_MAX_LENGTH = 100;
const DISCOVERING_MIN_MS = 300;
const DEFAULT_DISCOVERING_TEXT = '한 군데가 비어 있습니다.';

/**
 * How the Zone reads its own record back, in development.
 *
 * Named values rather than raw events, as in the other three Zones. Fragment
 * ids are shown as they are recorded rather than as words: what is being
 * checked is the log, and the log speaks in ids.
 */
function readSentenceTracking(record: SceneBehaviorRecord) {
  const summary = summarizeSentence(record);
  return {
    events: record.events,

    dwellMsByFragment: summary.dwellMsByFragment,
    viewCountByFragment: summary.viewCountByFragment,
    revisitCountByFragment: summary.revisitCountByFragment,
    viewPath: summary.viewPath,
    firstViewedFragment: summary.firstViewedFragment,
    longestViewedFragment: summary.longestViewedFragment,
    viewedButUnusedFragments: summary.viewedButUnusedFragments,
    hasViewData: summary.hasViewData,

    operations: summary.operations,
    finalFragments: summary.finalFragments,
    finalSentence: summary.finalFragments.map(textOf).join(' '),
    addPath: summary.addPath,
    removePath: summary.removePath,
    addCount: summary.addCount,
    removeCount: summary.removeCount,
    rewriteCount: summary.rewriteCount,
    constructionChangeCount: summary.constructionChangeCount,

    returnedFragments: summary.returnedFragments,
    removedThenReturnedFragments: summary.removedThenReturnedFragments,
    fragmentReturnCount: summary.fragmentReturnCount,
    addedButDroppedFragments: summary.addedButDroppedFragments,

    msToFirstFragment: summary.msToFirstFragment,
    msToFirstAdd: summary.msToFirstAdd,
    constructionTime: summary.constructionTime,
    msToFirstValidSentence: summary.msToFirstValidSentence,
    msFromLastEditToCommit: summary.msFromLastEditToCommit,

    firstValidAt: summary.firstValidAt,
    editsAfterFirstValidSentence: summary.editsAfterFirstValidSentence,
    becameValidCount: summary.becameValidCount,

    behavioralTrace: deriveSentenceBehavioralTrace(summary),

    patterns: detectSentencePatterns(summary),
    thresholds: SENTENCE_THRESHOLDS,
    summary,
  };
}

type Phase =
  | 'context'
  | 'explore'
  | 'reconstruction'
  | 'discovering'
  | 'question'
  | 'restoredRecord';

export function SentenceCluesScene() {
  const lightArchive = useExperienceStore((s) => s.lightArchive);
  const soundClues = useExperienceStore((s) => s.soundClues);
  const memorySketch = useExperienceStore((s) => s.memorySketch);
  const storedSentenceClues = useExperienceStore((s) => s.sentenceClues);
  const setSentenceClues = useExperienceStore((s) => s.setSentenceClues);
  const completeScene = useExperienceStore((s) => s.completeScene);
  const returnToBoard = useExperienceStore((s) => s.returnToBoard);
  const reportId = useExperienceStore((s) => s.investigator?.reportId ?? null);
  const reduced = useReducedMotion();
  const recordRef = useRef<HTMLElement>(null);
  const completedRef = useRef(false);
  const tracking = useSceneTracking('sentenceClues', SENTENCE_TRACKING_GROUPS, {
    debugView: readSentenceTracking,
  });

  const [phase, setPhase] = useState<Phase>('context');
  const finishReplay = useChoiceReplay('sentenceClues', phase, phase === 'explore' || phase === 'question', '.sentence-clues-scene');
  const interactionNow = useInteractionClock();
  const enteredAtRef = useRef(interactionNow());

  /** The visitor's drawn cards, in draw order — this *is* the account's
   *  order now, `ending` fragments aside (see `orderedForReading`). Seeded
   *  from any answer this visit already saved — handleComplete() below
   *  always writes whatever this holds, so without this, Back navigation
   *  and forward again would silently overwrite a real earlier answer with
   *  an empty one. A first-ever visit has no prior `sentenceClues`, so this
   *  falls back to empty exactly as before. */
  const [fragments, setFragments] = useState<string[]>(() => storedSentenceClues.selectedSentenceIds);
  /*
    Held where it can be read back the instant it changes — a functional
    updater would double-record under StrictMode, and the rendered value lags
    a tick behind an operation and whatever reads it in the same handler.
  */
  const fragmentsRef = useRef<string[]>(storedSentenceClues.selectedSentenceIds);

  function setDrawn(next: string[]) {
    fragmentsRef.current = next;
    setFragments(next);
  }

  const isValid = fragments.length >= SENTENCE_MIN_FRAGMENTS;
  const isFull = fragments.length >= SENTENCE_MAX_FRAGMENTS;
  const nonEndingDrawnCount = fragments.filter((id) => roleOf(id) !== 'ending').length;

  function isEndingLocked(fragment: SentenceReconstructionFragment): boolean {
    if (!ENDING_LOCK_ENABLED) return false;
    return fragment.narrativeRole === 'ending' && nonEndingDrawnCount < SENTENCE_MIN_NON_ENDING_BEFORE_ENDING;
  }

  /* ── The question and the response ──────────────────────────────────────── */
  const [questionResult, setQuestionResult] = useState<SentenceQuestionResult | null>(null);
  const [responseText, setResponseText] = useState(() => storedSentenceClues.responseText);
  const [responseSkipped, setResponseSkipped] = useState(() => storedSentenceClues.responseSkipped);
  // Set only when findQuestionTarget found no candidate at all — a separate
  // fact from responseSkipped, which means the *visitor* declined to answer
  // a real question. See SentenceCluesData.noQuestionAvailable's doc.
  const [noQuestionAvailable, setNoQuestionAvailable] = useState(() => storedSentenceClues.noQuestionAvailable);
  const [discoveringMessage, setDiscoveringMessage] = useState(DEFAULT_DISCOVERING_TEXT);
  const responseEditCountRef = useRef(0);
  const responseDeleteCountRef = useRef(0);
  const responseLengthRef = useRef(0);
  const responseInputRef = useRef<HTMLTextAreaElement>(null);
  /*
    True between compositionstart and compositionend — i.e. while a Hangul
    syllable is still being assembled out of jamo. React's onChange does fire
    mid-composition, but the value it carries is the half-built syllable, and
    a commit taken from state at that moment either drops the last letter or
    keeps a stray one ("...것이다.ㅇ"). Every commit therefore reads the
    textarea's own value instead; this flag is what tells the handlers a
    composition is in flight.
  */
  const isComposingRef = useRef(false);

  useEffect(() => {
    // Recovered Context is a reading step and records nothing. The group
    // opens once Explore itself is in front of the visitor, exactly the
    // moment `msToFirstFragment` and friends are supposed to measure from.
    if (phase !== 'explore') return;
    tracking.openGroup(SENTENCE_GROUP);
  }, [phase, tracking]);

  // Recorded the first time the collection could move on. What the wait
  // before submitting is measured from — without it, a visitor who spent a
  // minute on a two-fragment collection would read as having hesitated over
  // a decision the Zone had not yet let them make.
  useEffect(() => {
    if (isValid) tracking.advanceReady();
  }, [isValid, tracking]);

  // The field grows with the answer instead of scrolling inside itself. Run
  // on phase too, so it is sized correctly the frame it first appears.
  useEffect(() => {
    const field = responseInputRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(Math.max(field.scrollHeight, RESPONSE_MIN_HEIGHT), RESPONSE_MAX_HEIGHT)}px`;
  }, [responseText, phase]);

  useEffect(
    () => () => {
      tracking.save();
    },
    [tracking],
  );

  /* ── Explore: drawing cards from the archive ────────────────────────────── */

  function drawFragment(fragmentId: string) {
    const current = fragmentsRef.current;
    if (current.includes(fragmentId)) return;
    if (current.length >= SENTENCE_MAX_FRAGMENTS) return;
    const index = current.length;
    setDrawn([...current, fragmentId]);
    tracking.fragmentAdd(SENTENCE_GROUP, fragmentId, index);
  }

  function returnFragment(fragmentId: string) {
    const current = fragmentsRef.current;
    const index = current.indexOf(fragmentId);
    if (index === -1) return;
    setDrawn(current.filter((id) => id !== fragmentId));
    tracking.fragmentRemove(SENTENCE_GROUP, fragmentId, index);
  }

  /** A card in the archive is a plain toggle — drawn, or returned. */
  function toggleFragment(fragment: SentenceReconstructionFragment) {
    if (fragmentsRef.current.includes(fragment.id)) {
      returnFragment(fragment.id);
    } else {
      drawFragment(fragment.id);
    }
  }

  function handleExploreNext() {
    if (!isValid) return;
    // Collecting ends here — every fragmentAdd/fragmentRemove up to this
    // moment is one closed question, and everything POST_SENTENCE_HESITATION
    // and msFromLastEditToCommit read is measured against this commit. No
    // step after this one changes which fragments were drawn.
    finishReplay();
    tracking.commit(SENTENCE_GROUP);
    startFinalReportBgmLayer();
    setPhase('reconstruction');
  }

  /* ── Discovering: finding the one thing left to ask about ───────────────── */

  useEffect(() => {
    if (phase !== 'discovering') return;
    let cancelled = false;
    setDiscoveringMessage(DEFAULT_DISCOVERING_TEXT);
    const target = findQuestionTarget(fragmentsRef.current, FRAGMENT_BY_ID);
    const minDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, DISCOVERING_MIN_MS);
    });

    if (!target) {
      // Shown in place of the default line for the same minimum stretch —
      // never an abrupt cut straight to Restored Record. Not the visitor's
      // skip: `responseSkipped` stays exactly what it already was.
      setDiscoveringMessage(NO_TARGET_MESSAGE);
      minDelay.then(() => {
        if (cancelled) return;
        setQuestionResult({ fragmentId: null, openSlot: null, question: NO_TARGET_MESSAGE, source: null });
        setNoQuestionAvailable(true);
        setPhase('restoredRecord');
      });
      return () => {
        cancelled = true;
      };
    }

    Promise.all([generateFragmentQuestion(target), minDelay]).then(([result]) => {
      if (cancelled) return;
      setQuestionResult(result);
      setPhase('question');
    });
    return () => {
      cancelled = true;
    };
  }, [phase]);

  // R4B-3 has no separate "records gathered" stop: the chosen lines join the
  // story and the blank is looked for straight away.
  useEffect(() => {
    if (phase === 'reconstruction') setPhase('discovering');
  }, [phase]);

  // R4B-4: the finished record holds for a second, then the board collects it.
  useEffect(() => {
    if (phase !== 'restoredRecord') return;
    const timer = window.setTimeout(() => handleComplete(), AUTO_BOARD_MS);
    return () => window.clearTimeout(timer);
    // handleComplete reads refs and the latest state at the moment it fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // A long story scrolls inside its own column; keep the line being written in view.
  useEffect(() => {
    if (phase !== 'question') return;
    const column = recordRef.current;
    const field = responseInputRef.current;
    if (!column || !field) return;
    column.scrollTop = Math.max(0, field.offsetTop - column.clientHeight / 2);
  }, [phase]);

  /* ── Question: a short response, or none ────────────────────────────────── */

  function handleResponseChange(value: string) {
    const prevLength = responseLengthRef.current;
    if (value.length > prevLength) responseEditCountRef.current += 1;
    else if (value.length < prevLength) responseDeleteCountRef.current += 1;
    responseLengthRef.current = value.length;
    setResponseText(value);
  }

  /**
   * Force a Hangul syllable that is still being assembled to be finished.
   *
   * Blurring makes the IME commit whatever it is holding, which fires
   * compositionend and settles the textarea's value — before the click that
   * follows this mousedown reaches either button. Without it a visitor who
   * clicks straight out of a half-typed syllable commits a value that is one
   * keystroke behind what they can see.
   */
  function commitComposition() {
    if (!isComposingRef.current) return;
    responseInputRef.current?.blur();
  }

  /**
   * Commit the answer, or decline to give one.
   *
   * The value is read off the textarea rather than out of `responseText`: a
   * visitor who clicks straight from an unfinished Hangul syllable is still
   * mid-composition, and state is one jamo behind the DOM at that moment.
   *
   * Two things happen to the text and nothing else: surrounding whitespace is
   * trimmed, and a single trailing lone jamo — the leftover of that unfinished
   * syllable — is dropped. Punctuation, spelling and wording are stored exactly
   * as typed. See dropTrailingLoneJamo.
   */
  function proceedFromQuestion(skip: boolean) {
    finishReplay();
    isComposingRef.current = false;
    const live = responseInputRef.current?.value ?? responseText;
    const trimmed = dropTrailingLoneJamo(live.trim());
    const skipped = skip || trimmed.length === 0;
    setResponseSkipped(skipped);
    if (skipped) setResponseText('');
    else setResponseText(trimmed);
    responseLengthRef.current = skipped ? 0 : trimmed.length;
    setPhase('restoredRecord');
  }

  /* ── Restored Record → Behavioral Trace ─────────────────────────────────── */

  function handleComplete() {
    if (completedRef.current) return;
    completedRef.current = true;
    const record = tracking.snapshot();
    const summary = summarizeSentence(record);
    const orderedIds = fragmentsRef.current;
    const fragmentTexts = orderedIds.map(textOf);

    setSentenceClues({
      selectedSentenceIds: orderedIds,
      selectedSentences: fragmentTexts,
      customSentence: fragmentTexts.join(' '),
      dwellTimes: summary.dwellMsByFragment,
      selectionOrder: orderedIds,
      repeatedKeywords: extractRepeatedKeywords(fragmentTexts),
      questionTargetFragmentId: questionResult?.fragmentId ?? null,
      questionOpenSlot: questionResult?.openSlot ?? null,
      generatedQuestion: questionResult?.fragmentId ? questionResult.question : '',
      questionSource: questionResult?.source ?? null,
      responseText: responseSkipped ? '' : responseText,
      responseSkipped,
      noQuestionAvailable,
      responseEditCount: responseEditCountRef.current,
      responseDeleteCount: responseDeleteCountRef.current,
      behavioralTrace: deriveSentenceBehavioralTrace(summary),
      sceneDurationMs: interactionNow() - enteredAtRef.current,
    });
    tracking.save();
    logSceneTracking('sentenceClues', tracking, readSentenceTracking);
    playClueRecordedSignature();
    completeScene('sentenceClues');
  }

  /* ── Screen ─────────────────────────────────────────────────────────────────
     Figma R4B-1 (context), R4B-2 (explore), R4B-3 (reconstruction →
     discovering → question, one screen) and R4B-4 (restored record). The
     phase machine above is unchanged; only where each phase draws. */

  const narrative = buildSentenceNarrativeContext(lightArchive, soundClues, memorySketch);
  const objectLabels = memorySketch.selectedObjects.map(
    (id) => MEMORY_ROOM_OBJECTS.find((object) => object.id === id)?.label ?? id,
  );
  const clueWords = [...CLUE_WORDS, ...objectLabels];
  const storyLines = buildStoryLines(narrative.paragraphs, objectLabels.length > 0);
  const lightClue = describeLightClue(lightArchive);
  const soundClue = SOUND_CLUES.find((sound) => sound.id === soundClues.selectedSoundId)?.label ?? null;
  const fade = enter(reduced);
  const isExplore = phase === 'explore';
  const isRecord = RECORD_PHASES.includes(phase);

  const ordered = orderedForReading(fragments);
  const targetId = questionResult?.fragmentId ?? null;
  const isAsking = phase === 'question' && !!targetId;
  const isDone = phase === 'restoredRecord';
  const trimmedResponse = responseText.trim();
  const hasAddition = isDone && !responseSkipped && trimmedResponse.length > 0;
  const leftBlank = isDone && responseSkipped && !noQuestionAvailable;
  const canSubmit = trimmedResponse.length > 0;

  let question: { room: string; ask: string; note?: string };
  if (phase === 'context') {
    question = {
      room: META.korean,
      ask: '고른 단서로 이어진 앞 이야기입니다.',
      note: '보라색 단어는 앞 방에서 당신이 고른 단서입니다.',
    };
  } else if (isExplore) {
    question = {
      room: META.korean,
      ask: '그 뒤의 이야기는 어떻게 이어질까요?',
      note: `이어질 것 같은 카드를 ${SENTENCE_MIN_FRAGMENTS}–${SENTENCE_MAX_FRAGMENTS}장 눌러 주세요.`,
    };
  } else if (isDone) {
    question = {
      room: `기록 ${ZONE_INFO.sentenceClues.zone.replace(/^ZONE\s*/, '')} · 복원 완료`,
      ask: '그날, 이 방에서 있었던 일.',
    };
  } else if (isAsking) {
    question = {
      room: META.korean,
      ask: questionResult?.question ?? '',
      note: '떠오르는 말이 없다면 빈칸으로 남겨도 괜찮습니다.',
    };
  } else {
    question = { room: META.korean, ask: discoveringMessage };
  }

  return (
    <Stage
      className={`sentence-clues-scene sentence-clues-scene--${isRecord ? 'record' : phase}`}
      backdrop={ROOM_RENDER}
    >
      <div
        className={`sentence-clues-scene__render${isExplore ? ' sentence-clues-scene__render--wall' : ''}`}
        style={{ backgroundImage: `url(${ROOM_RENDER})` }}
        aria-hidden="true"
      />
      <div className="sentence-clues-scene__dim" aria-hidden="true" />
      <div className="sentence-clues-scene__top-fade" aria-hidden="true" />
      <div className="sentence-clues-scene__bottom-fade" aria-hidden="true" />

      <motion.div
        key={`${isRecord ? (isDone ? 'done' : isAsking ? 'ask' : 'find') : phase}`}
        variants={fade}
        initial="initial"
        animate="animate"
        transition={enterTransition(reduced)}
      >
        <Question archive={META.archive} room={question.room} question={question.ask} note={question.note} />
      </motion.div>

      {/* ── R4B-1: the story so far ──────────────────────────────────────── */}
      {phase === 'context' ? (
        <>
          <section className="sentence-clues-scene__story" aria-label="고른 단서로 이어진 앞 이야기">
            {storyLines.map((line, index) => (
              <motion.div
                key={index}
                className="sentence-clues-scene__line"
                style={{ opacity: line.tag === '—' ? 1 : 0.62 + index * 0.08 }}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: line.tag === '—' ? 1 : 0.62 + index * 0.08, y: 0 }}
                transition={{ duration: reduced ? 0 : 0.6, delay: reduced ? 0 : 0.25 + index * 0.35 }}
              >
                <span className="sentence-clues-scene__tag">{line.tag}</span>
                <p className="sentence-clues-scene__text">{highlight(line.text, clueWords)}</p>
              </motion.div>
            ))}
            <motion.div
              className="sentence-clues-scene__break"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduced ? 0 : 0.6, delay: reduced ? 0 : 0.25 + storyLines.length * 0.35 }}
            >
              <span>{narrative.missingSegmentText}</span>
              <span className="sentence-clues-scene__block-cursor" aria-hidden="true" />
            </motion.div>
          </section>
          <CtaRow>
            <CtaButton onClick={() => setPhase('explore')}>뒷이야기 고르기</CtaButton>
          </CtaRow>
        </>
      ) : null}

      {/* ── R4B-2: the card wall ─────────────────────────────────────────── */}
      {isExplore ? (
        <>
          <dl className="sentence-clues-scene__clues" aria-label="앞 방에서 고른 단서">
            <div>
              <dt>LIGHT</dt>
              <dd>{lightClue ?? '기록 없음'}</dd>
            </div>
            <div>
              <dt>SOUND</dt>
              <dd>{soundClue ?? '기록 없음'}</dd>
            </div>
            <div>
              <dt>MEMORY</dt>
              <dd>{objectLabels.length ? objectLabels.join(' · ') : '기록 없음'}</dd>
            </div>
          </dl>

          <div className="sentence-clues-scene__wall" aria-label="전체 문장 기록">
            {SENTENCE_RECONSTRUCTION_FRAGMENTS.map((fragment, index) => {
              const order = fragments.indexOf(fragment.id);
              const drawn = order !== -1;
              const locked = !drawn && isEndingLocked(fragment);
              return (
                <button
                  key={fragment.id}
                  type="button"
                  className={`sentence-clues-scene__card${drawn ? ' sentence-clues-scene__card--drawn' : ''}${
                    locked ? ' sentence-clues-scene__card--locked' : ''
                  }`}
                  style={{ left: (index % 10) * 168, top: Math.floor(index / 10) * 216 }}
                  onPointerEnter={() => tracking.viewStart(SENTENCE_GROUP, fragment.id)}
                  onPointerLeave={() => tracking.viewEnd(SENTENCE_GROUP, fragment.id)}
                  onFocus={() => tracking.viewStart(SENTENCE_GROUP, fragment.id)}
                  onBlur={() => tracking.viewEnd(SENTENCE_GROUP, fragment.id)}
                  onClick={() => toggleFragment(fragment)}
                  disabled={!drawn && (isFull || locked)}
                  aria-pressed={drawn}
                  title={locked ? '다른 기록을 2개 고르면 선택할 수 있습니다.' : undefined}
                >
                  <span className="sentence-clues-scene__card-holder" aria-hidden="true" />
                  <span className="sentence-clues-scene__card-head" aria-hidden="true">
                    <span>{archiveCodeOf(fragment.id)}</span>
                    {drawn ? <span className="sentence-clues-scene__card-order">{order + 1}</span> : null}
                  </span>
                  <span className="sentence-clues-scene__card-text">{fragment.text}</span>
                </button>
              );
            })}
          </div>
          <div className="sentence-clues-scene__led" aria-hidden="true" />

          <StageStatus>
            <span className="sentence-clues-scene__count" role="status">
              {fragments.length} / {SENTENCE_MAX_FRAGMENTS}
            </span>
            <span className="sentence-clues-scene__count-label">고른 카드</span>
            {fragments.map((id) => (
              <button
                key={id}
                type="button"
                className="sentence-clues-scene__chip"
                onClick={() => returnFragment(id)}
                aria-label={`${archiveCodeOf(id)}번 기록 선택 해제`}
              >
                {archiveCodeOf(id)}
              </button>
            ))}
            {fragments.length ? <span className="sentence-clues-scene__count-hint">다시 누르면 빠집니다.</span> : null}
          </StageStatus>
          <CtaRow>
            <CtaButton onClick={handleExploreNext} disabled={!isValid}>
              이어서 쓰기
            </CtaButton>
          </CtaRow>
        </>
      ) : null}

      {/* ── R4B-3 / R4B-4: the story continued, written into ─────────────── */}
      {isRecord ? (
        <>
          <section ref={recordRef} className="sentence-clues-scene__record" aria-label="그날, 이 방에서 있었던 일">
            <div className="sentence-clues-scene__record-past">
              {storyLines.map((line, index) => (
                <div key={index} className="sentence-clues-scene__line sentence-clues-scene__line--small">
                  <span className="sentence-clues-scene__tag">{line.tag}</span>
                  <p className="sentence-clues-scene__text">{highlight(line.text, clueWords)}</p>
                </div>
              ))}
            </div>
            <div className="sentence-clues-scene__record-lines">
              {ordered.map((id) => (
                <Fragment key={id}>
                  <div className="sentence-clues-scene__line sentence-clues-scene__line--drawn">
                    <span className="sentence-clues-scene__tag sentence-clues-scene__tag--violet">{archiveCodeOf(id)}</span>
                    <p className="sentence-clues-scene__text">{textOf(id)}</p>
                  </div>

                  {id === targetId && isAsking ? (
                    <div className="sentence-clues-scene__line sentence-clues-scene__line--input">
                      <span className="sentence-clues-scene__tag sentence-clues-scene__tag--accent">+</span>
                      <div className="sentence-clues-scene__input">
                        <textarea
                          id="sentence-response"
                          ref={responseInputRef}
                          className="sentence-clues-scene__response"
                          value={responseText}
                          maxLength={RESPONSE_MAX_LENGTH}
                          rows={1}
                          autoFocus
                          aria-label={`${archiveCodeOf(id)}에 덧붙이는 한 줄`}
                          aria-describedby="sentence-response-meta"
                          onChange={(event) => handleResponseChange(event.target.value)}
                          onCompositionStart={() => {
                            isComposingRef.current = true;
                          }}
                          onCompositionEnd={(event) => {
                            // The syllable is finished: take the settled value, so
                            // state and the DOM agree before anything reads either.
                            isComposingRef.current = false;
                            handleResponseChange(event.currentTarget.value);
                          }}
                        />
                        <div className="sentence-clues-scene__underline" aria-hidden="true" />
                        <div id="sentence-response-meta" className="sentence-clues-scene__meta">
                          <span>{archiveCodeOf(id)}에 덧붙이는 한 줄</span>
                          <span aria-live="polite">
                            {responseText.length} / {RESPONSE_MAX_LENGTH}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {id === targetId && hasAddition ? (
                    <div className="sentence-clues-scene__line sentence-clues-scene__line--added">
                      <span className="sentence-clues-scene__tag sentence-clues-scene__tag--violet">+</span>
                      <p className="sentence-clues-scene__text">
                        {responseText}
                        <span className="sentence-clues-scene__recorded">기록됨</span>
                      </p>
                    </div>
                  ) : null}

                  {id === targetId && leftBlank ? (
                    <div className="sentence-clues-scene__line sentence-clues-scene__line--blank">
                      <span className="sentence-clues-scene__tag sentence-clues-scene__tag--violet">+</span>
                      <p className="sentence-clues-scene__text">빈칸</p>
                    </div>
                  ) : null}
                </Fragment>
              ))}
            </div>
          </section>

          {isAsking ? (
            <CtaRow>
              {/* Mousedown is caught here, before either button's click, so a
                  half-typed Hangul syllable is committed first. */}
              <div className="sentence-clues-scene__cta-capture" onMouseDownCapture={commitComposition}>
                <CtaButton variant="secondary" onClick={() => proceedFromQuestion(true)}>
                  빈칸으로 남기기
                </CtaButton>
                <CtaButton onClick={() => proceedFromQuestion(false)} disabled={!canSubmit}>
                  기록에 남기기
                </CtaButton>
              </div>
            </CtaRow>
          ) : null}

          {isDone ? (
            <>
              <div className="sentence-clues-scene__auto-track" aria-hidden="true">
                <div
                  className="sentence-clues-scene__auto-progress"
                  style={{ animationDuration: `${AUTO_BOARD_MS}ms` }}
                />
              </div>
              <button type="button" className="sentence-clues-scene__auto-label" onClick={handleComplete}>
                BOARD →
              </button>
            </>
          ) : null}
        </>
      ) : null}

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
