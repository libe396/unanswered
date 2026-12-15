import type { SceneId } from '../types';
import { ROOM_ORDER, ROOM_SCENE, type RoomKey } from './roomRecord';

/**
 * The investigation board — the hub the rebuild puts at the centre of the
 * exhibition (Figma M3-C, 1336:161).
 *
 * The exhibition used to be a straight line: one Scene completed, the next one
 * began. It is now a board the visitor returns to after every room, with the
 * rooms themselves locked in order. The order is the same order as before —
 * LIGHT → SOUND → MEMORY → SENTENCE → REPORT — so no room may be reached
 * early; what changed is that the visitor sees where they are in it.
 *
 * Lock state is derived from `completedScenes`, never stored. The store stays
 * the single record of what has been finished.
 */
export type BoardKey = RoomKey | 'report';

export const BOARD_ORDER: BoardKey[] = [...ROOM_ORDER, 'report'];

/** Which Scene each board card opens. */
export const BOARD_SCENE: Record<BoardKey, SceneId> = {
  ...ROOM_SCENE,
  report: 'finalReport',
};

export interface BoardMeta {
  /** `01`…`05`, as printed on the card. */
  no: string;
  /** The card's Latin name: LIGHT, SOUND, MEMORY, SENTENCE, REPORT. */
  latin: string;
  /** The Korean room name shown beside the question inside the room. */
  korean: string;
  /** The eyebrow above every question in that room, e.g. `SOUND ARCHIVE`. */
  archive: string;
  /** The card's own Korean subtitle on the board: `색의 잔상 · 기록됨`. */
  cardName: string;
  /** The two lines the board's hover tooltip shows. */
  invitation: [string, string];
}

export const BOARD_META: Record<BoardKey, BoardMeta> = {
  light: {
    no: '01',
    latin: 'LIGHT',
    korean: '빛의 흔적',
    archive: 'LIGHT ARCHIVE',
    cardName: '색의 잔상',
    invitation: ['빛이 남은 방입니다.', '그 사람이 오래 바라봤을 장면을 골라 주세요.'],
  },
  sound: {
    no: '02',
    latin: 'SOUND',
    korean: '소리의 흔적',
    archive: 'SOUND ARCHIVE',
    cardName: '소리의 단서',
    invitation: ['소리가 남은 방입니다.', '그 사람 곁에 있었을 소리를 들어 보세요.'],
  },
  memory: {
    no: '03',
    latin: 'MEMORY',
    korean: '기억의 흔적',
    archive: 'MEMORY ARCHIVE',
    cardName: '기억 스케치',
    // The one tooltip Figma draws in full (1336:255), word for word.
    invitation: ['누군가 머물렀던 방입니다.', '기억이 남아 있을 것 같은 곳에 색을 더하세요.'],
  },
  sentence: {
    no: '04',
    latin: 'SENTENCE',
    korean: '문장의 흔적',
    archive: 'SENTENCE ARCHIVE',
    cardName: '문장의 단서',
    invitation: ['문장이 남은 방입니다.', '끊긴 기록 뒤에 올 문장을 골라 주세요.'],
  },
  report: {
    no: '05',
    latin: 'REPORT',
    korean: '보고서',
    archive: 'FINAL REPORT',
    cardName: '결과보고서',
    invitation: ['네 방의 기록이 모두 모였습니다.', '당신이 남긴 것으로 보고서를 씁니다.'],
  },
};

/** The word a card's subtitle ends on: `색의 잔상 · 기록됨`. */
export function stateWord(state: BoardState) {
  return state === 'recorded' ? '기록됨' : state === 'next' ? '조사 가능' : '잠김';
}

/**
 * Why a locked card is locked, in the card's own words.
 *
 * Every room but the first is opened by the one before it, so the hint names
 * that room — `기억 스케치 기록 후 열림`, which is what Figma prints on
 * SENTENCE. REPORT is the exception: it waits on all four.
 */
export function lockHint(key: BoardKey): string {
  if (key === 'report') return '모든 단서 필요';
  const index = BOARD_ORDER.indexOf(key);
  const previous = BOARD_ORDER[index - 1];
  return previous ? `${BOARD_META[previous].cardName} 기록 후 열림` : '';
}

/** The line the top bar carries in a room, e.g. `ROOM 02 · SOUND`. */
export function roomTitle(key: BoardKey) {
  const meta = BOARD_META[key];
  return `ROOM ${meta.no} · ${meta.latin}`;
}

/**
 * Three states, and the card looks different in each (§01 of the spec):
 *   locked   — padlock and dimmed
 *   next     — the one room that can be entered, breathing violet
 *   recorded — back to full brightness, and hovering shows what was chosen
 */
export type BoardState = 'locked' | 'next' | 'recorded';

export function boardStates(completedScenes: readonly SceneId[]): Record<BoardKey, BoardState> {
  const states = {} as Record<BoardKey, BoardState>;
  let reachedOpen = false;
  for (const key of BOARD_ORDER) {
    if (completedScenes.includes(BOARD_SCENE[key])) {
      states[key] = 'recorded';
      continue;
    }
    // The first unfinished card in order is the one that opens; everything
    // after it stays locked.
    states[key] = reachedOpen ? 'locked' : 'next';
    reachedOpen = true;
  }
  return states;
}

/** The room the board is pointing at, or null once every room is recorded. */
export function nextRoom(completedScenes: readonly SceneId[]): BoardKey | null {
  const states = boardStates(completedScenes);
  return BOARD_ORDER.find((key) => states[key] === 'next') ?? null;
}

/** `3 / 5`, for the locator strip inside the board's hover tooltip. */
export function boardProgress(completedScenes: readonly SceneId[]) {
  const done = BOARD_ORDER.filter((key) => completedScenes.includes(BOARD_SCENE[key])).length;
  return { done, total: BOARD_ORDER.length };
}
