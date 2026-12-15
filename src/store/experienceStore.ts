import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Investigator,
  LandingData,
  LightArchiveData,
  MemoryPosition,
  MemorySketchData,
  RecordLayerDerived,
  RecordLayerFirstVisitData,
  SceneBehaviorRecord,
  SceneId,
  SentenceCluesData,
  SoundCluesData,
  SoundPlayEvent,
} from '../types';
import { generateReportId } from '../utils/id';

// 'recordLayerFirstVisit' ("기록이 저장되었습니다.") is deliberately absent —
// removed from the flow. LightArchiveScene still calls completeScene
// ('lightArchive'), which now lands directly on 'zone03Intro'; the scene's
// own file, type, and store field are untouched (see markRecordLayerFirstVisit
// and RecordLayerFirstVisitData below) so nothing downstream that still
// references the id breaks — it is simply never visited.
/*
  The Figma rebuild (2026-11-20) turned the straight line into a board.

  Up to the board this is still a sequence, and `getFurthestAllowedScene`
  still walks it. After the board it is not: the visitor goes into a room,
  the room sends them back to the board, and the board decides what may be
  opened next (see lib/board.ts). The rooms are listed here anyway, in their
  locking order, because `getFurthestAllowedScene` needs a total order to
  fall back on and because DevSceneNavigator builds its list from it.

  Scenes that left the flow — 'investigationStart', 'recordLayerFirstVisit',
  'zone03Intro', the three 'collectedTrace' beats, 'recordLayerSecondVisit'
  and the rebuild's own E2 'elevatorArrival' — are simply absent. Their
  files, types and store fields are untouched, exactly as
  'recordLayerFirstVisit' has been since it was dropped; nothing that still
  references an id breaks, the ids are just never visited. What replaced
  them: the investigation letter is folded into M0's invitation, and the
  Collected Trace readouts are now the board's own A1–A4 collection beat.

  'intro' — the pre-rebuild elevator, with its doors, its 3F→B1 readout and
  its door sound — is back, unchanged, after the user tried the Figma E1/E2
  doors and found them awkward (2026-11-20). It now follows the pass rather
  than the landing, and the film still follows it.
*/
export const SCENE_ORDER: SceneId[] = [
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
];

/** The four rooms, which return to the board rather than to each other. */
const ROOM_SCENES: ReadonlySet<SceneId> = new Set<SceneId>([
  'lightArchive',
  'soundClues',
  'memorySketch',
  'sentenceClues',
]);

/**
 * Scenes Back steps over: transit and readouts, not work screens to revisit.
 * The stairs were already skipped; the three Collected Trace beats join them
 * because each one only reports what the Zone before it recorded — stepping
 * back into one would show the same readout again instead of returning the
 * visitor to the choice they wanted to change.
 */
const BACK_TRANSIT_SCENES: ReadonlySet<SceneId> = new Set<SceneId>([
  'zone03Intro',
  'collectedTrace01',
  'collectedTrace02',
  'collectedTrace03',
]);

function getFurthestAllowedScene(completedScenes: SceneId[]): SceneId {
  for (const id of SCENE_ORDER) {
    if (!completedScenes.includes(id)) return id;
  }
  return SCENE_ORDER[SCENE_ORDER.length - 1];
}

interface ExperienceState {
  /** In-memory visit identity: clears only presentation caches on reset. */
  visitId: number;
  currentScene: SceneId;
  completedScenes: SceneId[];
  /**
   * Dev-only navigation hint: which of FinalReportScene's internal stages to
   * mount on. Read once on mount, the same way `currentScene` itself is
   * navigation rather than answer data — never persisted (absent from
   * `partialize` below), and always `'sequence'` outside of
   * DevSceneNavigator.tsx's "Summary Receipt" shortcut, which is the only
   * place that ever sets it to `'summary'`.
   */
  devFinalReportEntryStage: 'sequence' | 'summary';
  /**
   * The room whose record the board still has to collect (A1–A4), or null.
   *
   * Navigation rather than answer data, so — like `currentScene` — it is
   * deliberately absent from `partialize` and never survives a reload.
   */
  justRecorded: SceneId | null;
  landing: LandingData;
  investigator: Investigator | null;
  lightArchive: LightArchiveData | null;
  recordLayerFirstVisit: RecordLayerFirstVisitData | null;
  soundClues: SoundCluesData;
  memorySketch: MemorySketchData;
  sentenceClues: SentenceCluesData;
  finalReport: { generatedAt: number } | null;
  /*
    Behavioural records, one per Zone that has been instrumented.

    Keyed by scene and kept beside the answers rather than inside them, so a
    Zone's answer shape stays exactly what it was and adding tracking to the
    next Zone is a new key, not a migration.
  */
  behavior: Partial<Record<SceneId, SceneBehaviorRecord>>;

  updateLanding: (data: Partial<LandingData>) => void;
  setInvestigator: (name: string) => void;
  setLightArchive: (data: LightArchiveData) => void;
  markRecordLayerFirstVisit: () => void;
  recordSoundEvent: (event: SoundPlayEvent) => void;
  setSoundSelection: (soundId: string, memoryPosition: MemoryPosition) => void;
  setMemorySketch: (data: MemorySketchData) => void;
  setSentenceClues: (data: SentenceCluesData) => void;
  setSceneBehavior: (record: SceneBehaviorRecord) => void;
  markFinalReportGenerated: () => void;
  completeScene: (id: SceneId) => void;
  /** Open a room from the board. The board checks the lock before calling. */
  enterRoom: (id: SceneId) => void;
  /** Leave a room without finishing it — the top bar's `← BOARD`. */
  returnToBoard: () => void;
  /** The board has played the collection beat; forget which room it was for. */
  clearJustRecorded: () => void;
  /** Dev-only direct scene jump. Never expose in user-facing UI. */
  goToScene: (id: SceneId) => void;
  /**
   * User-facing Back — one step earlier in `SCENE_ORDER`, nothing else.
   * Deliberately separate from `goToScene`/`completeScene`: it never touches
   * `completedScenes` (so `getFurthestAllowedScene` still reflects real
   * progress) and never touches any answer field, so every Zone's already
   * saved data is exactly as it was when the visitor left it. A no-op at
   * `SCENE_ORDER[0]`.
   */
  goToPreviousScene: () => void;
  reset: () => void;
}

const initialState = {
  visitId: 0,
  currentScene: SCENE_ORDER[0],
  completedScenes: [] as SceneId[],
  devFinalReportEntryStage: 'sequence' as 'sequence' | 'summary',
  justRecorded: null as SceneId | null,
  landing: {
    enteredAt: 0,
    timeToEnterMs: 0,
    figureDwellMs: 0,
    cursorTravelPx: 0,
    bounced: false,
  } as LandingData,
  investigator: null as Investigator | null,
  lightArchive: null as LightArchiveData | null,
  recordLayerFirstVisit: null as RecordLayerFirstVisitData | null,
  soundClues: {
    events: [] as SoundPlayEvent[],
    selectedSoundId: null,
    memoryPosition: null,
    // Retired — the Zone no longer asks for a word. See SoundCluesData.
    selectedKeyword: null,
  } as SoundCluesData,
  memorySketch: {
    strokes: [],
    emptyAreaRatio: 1,
    lastInputAt: 0,
    roomVariant: 'default',
    selectedObjects: [],
    drawingUsed: false,
    selectedColors: [],
  } as MemorySketchData,
  sentenceClues: {
    selectedSentenceIds: [],
    selectedSentences: [],
    customSentence: '',
    dwellTimes: {},
    selectionOrder: [],
    repeatedKeywords: [],
    questionTargetFragmentId: null,
    questionOpenSlot: null,
    generatedQuestion: '',
    questionSource: null,
    responseText: '',
    responseSkipped: false,
    noQuestionAvailable: false,
    responseEditCount: 0,
    responseDeleteCount: 0,
    behavioralTrace: null,
    sceneDurationMs: 0,
  } as SentenceCluesData,
  finalReport: null as { generatedAt: number } | null,
  behavior: {} as Partial<Record<SceneId, SceneBehaviorRecord>>,
};

export const useExperienceStore = create<ExperienceState>()(
  persist(
    (set) => ({
      ...initialState,

      updateLanding: (data) => set((state) => ({ landing: { ...state.landing, ...data } })),

      setInvestigator: (name) =>
        set({
          investigator: {
            investigatorName: name,
            reportId: generateReportId(),
            entryTime: Date.now(),
            registrationStatus: 'registered',
          },
        }),

      setLightArchive: (data) => set({ lightArchive: data }),

      markRecordLayerFirstVisit: () => set({ recordLayerFirstVisit: { enteredAt: Date.now() } }),

      recordSoundEvent: (event) =>
        set((state) => {
          const events = state.soundClues.events.filter((e) => e.soundId !== event.soundId);
          return { soundClues: { ...state.soundClues, events: [...events, event] } };
        }),

      setSoundSelection: (soundId, memoryPosition) =>
        set((state) => ({
          soundClues: { ...state.soundClues, selectedSoundId: soundId, memoryPosition },
        })),

      setMemorySketch: (data) => set({ memorySketch: data }),

      setSentenceClues: (data) => set({ sentenceClues: data }),

      setSceneBehavior: (record) =>
        set((state) => ({ behavior: { ...state.behavior, [record.sceneId]: record } })),

      markFinalReportGenerated: () => set({ finalReport: { generatedAt: Date.now() } }),

      completeScene: (id) =>
        set((state) => {
          const completedScenes = state.completedScenes.includes(id)
            ? state.completedScenes
            : [...state.completedScenes, id];
          /*
            A room always hands the visitor back to the board, which then
            plays the collection beat for the room they just left (A1–A4) and
            unlocks the next card. `justRecorded` is how the board knows which
            one — it is read once and cleared, and is never persisted.
          */
          if (ROOM_SCENES.has(id)) {
            return { completedScenes, currentScene: 'board' as SceneId, justRecorded: id };
          }
          return {
            completedScenes,
            // Revisiting a completed scene must not skip its completed neighbours.
            currentScene: state.completedScenes.includes(id) && state.currentScene === id
              ? SCENE_ORDER[Math.min(SCENE_ORDER.indexOf(id) + 1, SCENE_ORDER.length - 1)] ?? getFurthestAllowedScene(completedScenes)
              : getFurthestAllowedScene(completedScenes),
          };
        }),

      enterRoom: (id) => set({ currentScene: id, justRecorded: null }),

      returnToBoard: () => set({ currentScene: 'board', justRecorded: null }),

      clearJustRecorded: () => set({ justRecorded: null }),

      goToScene: (id) => set({ currentScene: id }),

      goToPreviousScene: () =>
        set((state) => {
          /*
            Every room's way out is the board, not the room before it — the
            top bar says so (`← BOARD`). Without this, Back out of SOUND would
            walk into LIGHT, which the visitor has already recorded and did
            not ask to see again.
          */
          if (ROOM_SCENES.has(state.currentScene)) {
            return { currentScene: 'board' as SceneId, justRecorded: null };
          }
          const index = SCENE_ORDER.indexOf(state.currentScene);
          if (index <= 0) return {};
          let previous = index - 1;
          while (previous > 0 && BACK_TRANSIT_SCENES.has(SCENE_ORDER[previous])) previous -= 1;
          return { currentScene: SCENE_ORDER[previous] };
        }),

      reset: () => set((state) => ({ ...initialState, visitId: state.visitId + 1 })),
    }),
    {
      name: 'unanswered-experience-v2',
      partialize: (state) => ({
        landing: state.landing,
        investigator: state.investigator,
        lightArchive: state.lightArchive,
        recordLayerFirstVisit: state.recordLayerFirstVisit,
        soundClues: state.soundClues,
        memorySketch: state.memorySketch,
        sentenceClues: state.sentenceClues,
        finalReport: state.finalReport,
        behavior: state.behavior,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        // A browser visit always starts at the exhibition entrance. Persisted
        // answers from other zones remain available; navigation is intentionally
        // session-local so reloads never resume into a later Zone.
        state.currentScene = 'landing';
        state.completedScenes = [];
        // Reload starts a new visit for these two scenes. Back navigation does
        // not rehydrate, so current-visit answers and drafts remain intact.
        state.memorySketch = { ...initialState.memorySketch, strokes: [], selectedObjects: [], selectedColors: [] };
        state.sentenceClues = { ...initialState.sentenceClues };
        state.behavior = { ...state.behavior };
        delete state.behavior.memorySketch;
        delete state.behavior.sentenceClues;
        // Storage written before behavioural tracking existed has no such key,
        // and the merge leaves it undefined rather than falling back.
        if (!state.behavior) state.behavior = {};
        // Likewise for storage written while SOUND still asked for a feeling
        // word: it holds a keyword and no position at all.
        if (state.soundClues && state.soundClues.memoryPosition === undefined) {
          state.soundClues.memoryPosition = null;
        }
        // Storage written before MEMORY had a Room has strokes and nothing
        // else — Free Drawing was the whole Zone then, so a visit that made
        // any mark at all is read as having used it. `roomVariant` reads
        // 'default' rather than nothing, matching every visit made since,
        // since no visit before the Room existed had one to record.
        if (state.memorySketch && (state.memorySketch as { roomVariant?: string }).roomVariant === undefined) {
          const strokes = state.memorySketch.strokes ?? [];
          state.memorySketch.roomVariant = 'default';
          state.memorySketch.selectedObjects = [];
          state.memorySketch.drawingUsed = strokes.length > 0;
          state.memorySketch.selectedColors = [...new Set(strokes.map((s) => s.color))];
        }
        // Three earlier answer shapes are possible in storage, older to
        // newest: (1) pre-Archive-v2 — the fragment selection/order fields
        // only; (2) Archive v2, which added an auto-picked `gapIndex` and a
        // question/response; (3) v2.x, which replaced `gapIndex` with a
        // visitor-chosen `connectedSentenceIds` pair. None of them carry
        // `questionTargetFragmentId`, so its absence is the one guard this
        // needs — every field below is backfilled to Narrative System
        // v3.0's empty state regardless of which of the three left it
        // missing. Fields orphaned by this — `gapIndex`, `connectedSentenceIds`,
        // `connectionChangeCount`, if present — are simply never read again;
        // nothing here deletes them, and nothing needs to.
        if (
          state.sentenceClues &&
          (state.sentenceClues as { questionTargetFragmentId?: string | null }).questionTargetFragmentId ===
            undefined
        ) {
          state.sentenceClues.questionTargetFragmentId = null;
          state.sentenceClues.questionOpenSlot = null;
          state.sentenceClues.generatedQuestion = '';
          state.sentenceClues.questionSource = null;
          state.sentenceClues.responseText = '';
          state.sentenceClues.responseSkipped = false;
          state.sentenceClues.responseEditCount = 0;
          state.sentenceClues.responseDeleteCount = 0;
          state.sentenceClues.behavioralTrace = null;
          state.sentenceClues.sceneDurationMs = 0;
        }
        // A separate, independent guard: `noQuestionAvailable` was added in
        // the Final Logic Patch, after `questionTargetFragmentId` above —
        // so a record saved by the v3.0 build that introduced that field
        // already has it and skips the block above entirely, yet still
        // predates this one. Checked on its own absence rather than folded
        // into the block above, which is why.
        if (
          state.sentenceClues &&
          (state.sentenceClues as { noQuestionAvailable?: boolean }).noQuestionAvailable === undefined
        ) {
          state.sentenceClues.noQuestionAvailable = false;
        }
      },
    },
  ),
);

export function selectRecordLayerDerived(state: ExperienceState): RecordLayerDerived {
  return {
    investigator: state.investigator,
    light: state.lightArchive,
    soundClues: state.soundClues,
    memorySketch: state.memorySketch,
    sentenceClues: state.sentenceClues,
    completedCount: state.completedScenes.length,
    totalCount: SCENE_ORDER.length,
  };
}
