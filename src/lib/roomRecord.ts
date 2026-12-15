import type { SceneBehaviorRecord, SceneId } from '../types';

/**
 * One visit's record, in the shape ROOM 05 draws from.
 *
 * §2 of the rebuild spec describes a `record` object with a `RoomLog` per
 * room. Almost all of it already exists: `SceneBehaviorRecord` is an
 * append-only event log kept per Scene, and the repo's standing rule (see the
 * note above BehaviorEvent in types/index.ts) is that nothing derived from it
 * is ever stored — dwell, revisits and changes are computed on demand so that
 * changing what a figure *means* also changes it for visits already recorded.
 *
 * So this file is a reader, not a second store. Nothing here is persisted and
 * nothing in the store changes shape. The report screens call
 * `deriveRoomLog` and get the §2 fields back, computed from the log the rooms
 * already write.
 */
export type RoomKey = 'light' | 'sound' | 'memory' | 'sentence';

/** Which Scene's log holds each room's record. */
export const ROOM_SCENE: Record<RoomKey, SceneId> = {
  light: 'lightArchive',
  sound: 'soundClues',
  memory: 'memorySketch',
  sentence: 'sentenceClues',
};

export const ROOM_ORDER: RoomKey[] = ['light', 'sound', 'memory', 'sentence'];

export interface RoomLog {
  enteredAt: number;
  /** Time from entering the room to the first thing chosen, in ms. 0 if nothing was. */
  firstAnswerMs: number;
  leftAt: number;
  /** What was chosen, in the order it was chosen. */
  picked: string[];
  /** What was shown and not chosen. */
  unpicked: string[];
  /** How many times a choice already made was taken back. */
  changes: number;
  /** True when the room was left without choosing anything. */
  skipped: boolean;
  /** Per-target time looked at (LIGHT's photos) or listened to, in ms. */
  hoverMs: Record<string, number>;
  /** Stretches of attention, as fractions of the stay, for the timeline in R5R-1. */
  dwellSpans: [number, number][];
}

const EMPTY_LOG: RoomLog = {
  enteredAt: 0,
  firstAnswerMs: 0,
  leftAt: 0,
  picked: [],
  unpicked: [],
  changes: 0,
  skipped: true,
  hoverMs: {},
  dwellSpans: [],
};

/**
 * Read one room's log out of its behavioural record.
 *
 * `shown` is the room's own catalogue — all ten photographs, all seven sounds,
 * all twenty sentence cards. It is passed in rather than inferred, because
 * "고르지 않은 것" means everything that was on screen, including what the
 * visitor never moved the cursor over; inferring the set from the log alone
 * would quietly drop exactly those. Omit it and `unpicked` falls back to what
 * the log saw, which is a floor, not the real figure.
 */
export function deriveRoomLog(
  record: SceneBehaviorRecord | undefined,
  shown?: readonly string[],
): RoomLog {
  if (!record || record.events.length === 0) {
    return shown ? { ...EMPTY_LOG, unpicked: [...shown] } : EMPTY_LOG;
  }

  const enteredAt = record.sceneEnteredAt;
  let leftAt = enteredAt;
  let firstSelectAt = 0;
  let changes = 0;
  const picked: string[] = [];
  const hoverMs: Record<string, number> = {};
  const seen = new Set<string>();
  const spans: [number, number][] = [];

  for (const event of record.events) {
    if ('at' in event && event.at > leftAt) leftAt = event.at;

    switch (event.type) {
      case 'view': {
        seen.add(event.targetId);
        hoverMs[event.targetId] = (hoverMs[event.targetId] ?? 0) + event.durationMs;
        // A `view` is written when the look ends and carries its length, so
        // the stretch runs backwards from `at`.
        spans.push([event.at - event.durationMs, event.at]);
        break;
      }
      case 'play': {
        seen.add(event.targetId);
        hoverMs[event.targetId] = (hoverMs[event.targetId] ?? 0) + (event.toMs - event.fromMs);
        spans.push([event.at - (event.toMs - event.fromMs), event.at]);
        break;
      }
      case 'select': {
        seen.add(event.targetId);
        if (firstSelectAt === 0) firstSelectAt = event.at;
        if (!picked.includes(event.targetId)) picked.push(event.targetId);
        break;
      }
      case 'deselect': {
        // Taking a choice back is the change; re-choosing afterwards is not a
        // second one, or every change would be counted twice.
        changes += 1;
        const index = picked.indexOf(event.targetId);
        if (index >= 0) picked.splice(index, 1);
        break;
      }
      default:
        break;
    }
  }

  const catalogue = shown ?? [...seen];
  const stayMs = Math.max(1, leftAt - enteredAt);

  return {
    enteredAt,
    firstAnswerMs: firstSelectAt === 0 ? 0 : firstSelectAt - enteredAt,
    leftAt,
    picked,
    unpicked: catalogue.filter((id) => !picked.includes(id)),
    changes,
    skipped: picked.length === 0,
    hoverMs,
    // Normalised to the stay so the timeline in R5R-1 can draw four rooms of
    // different lengths on one axis.
    dwellSpans: spans
      .map(
        ([from, to]) =>
          [
            Math.max(0, Math.min(1, (from - enteredAt) / stayMs)),
            Math.max(0, Math.min(1, (to - enteredAt) / stayMs)),
          ] as [number, number],
      )
      .filter(([from, to]) => to > from),
  };
}

/** How long the visitor stayed in a room, in ms. */
export function stayMs(log: RoomLog) {
  return Math.max(0, log.leftAt - log.enteredAt);
}

/**
 * The longest and the shortest room by time to first answer.
 *
 * R5R-2 lights exactly these two and names them in its question sentence.
 * Rooms that were never answered are left out — a room with no first answer
 * is not the quickest one. Returns nulls when fewer than two rooms qualify.
 */
export function firstAnswerExtremes(logs: Record<RoomKey, RoomLog>) {
  const answered = ROOM_ORDER.filter((room) => logs[room].firstAnswerMs > 0);
  if (answered.length < 2) return { longest: null, shortest: null };
  const sorted = [...answered].sort((a, b) => logs[a].firstAnswerMs - logs[b].firstAnswerMs);
  return { longest: sorted[sorted.length - 1], shortest: sorted[0] };
}
