import { ARCHIVE_META } from '../archiveMeta';
import { EMOTION_KEYWORDS, MEMORY_ROOM_OBJECTS, SOUND_CLUES } from '../data/content';
import type { LightArchiveData, MemorySketchData, SentenceCluesData, SoundCluesData } from '../types';
import type { RoomKey, RoomLog } from './roomRecord';

/**
 * The one line the board prints under a room once its record lands (A3).
 *
 * Figma's example reads `바닷가 발자국 · 그리움 + 고요함 · 아련함 · 지나친
 * 사진 5장`, which is the spec's rule made concrete: what was chosen, then
 * what was not. Both halves are read from the visit, never from the Figma
 * example — a different visit says something different, and a visit that
 * chose nothing says so.
 *
 * "지나친" means passed over, not merely absent: it counts what the visitor
 * actually looked at and left, which is why the behavioural log is needed
 * here and a plain `catalogue − picked` is not enough.
 */
export interface RoomSummary {
  picked: string[];
  unpicked: string[];
}

export interface SummarySource {
  lightArchive: LightArchiveData | null;
  soundClues: SoundCluesData;
  memorySketch: MemorySketchData;
  sentenceClues: SentenceCluesData;
}

/** What the visitor looked at in this room and did not take. */
function passedOver(log: RoomLog, picked: readonly string[]) {
  return Object.keys(log.hoverMs).filter((id) => !picked.includes(id));
}

function archiveLabel(imageId: string | undefined) {
  if (!imageId) return null;
  // Ids run IMAGE_01…IMAGE_10, and ARCHIVE_META is keyed by the same slot.
  const slot = imageId.replace(/^IMAGE_/, '');
  return ARCHIVE_META.find((entry) => entry.slot === slot)?.label ?? null;
}

export function roomSummary(key: RoomKey, source: SummarySource, log: RoomLog): RoomSummary {
  switch (key) {
    case 'light': {
      const light = source.lightArchive;
      // LIGHT writes its chosen words onto the analysis it saves — see the
      // `mergedRules` cast in LightArchiveScene — so they ride along inside
      // `rules` without being part of LightAnalysisRules proper.
      const words =
        (light?.rules as unknown as { emotionKeywords?: string[] } | undefined)?.emotionKeywords ?? [];
      const label = archiveLabel(light?.imageId);
      const seenWords = passedOver(log, words).filter((id) =>
        EMOTION_KEYWORDS.some((keyword) => keyword.ko === id),
      );
      const passedPhotos = passedOver(log, light ? [light.imageId] : []).filter((id) =>
        id.startsWith('IMAGE_'),
      ).length;
      return {
        picked: [label, ...words].filter((value): value is string => Boolean(value)),
        unpicked: [
          ...seenWords.slice(0, 2),
          passedPhotos > 0 ? `지나친 사진 ${passedPhotos}장` : null,
        ].filter((value): value is string => Boolean(value)),
      };
    }

    case 'sound': {
      const chosen = source.soundClues.selectedSoundId;
      const label = SOUND_CLUES.find((clue) => clue.id === chosen)?.label ?? null;
      const heard = source.soundClues.events.length;
      const passed = Math.max(0, heard - (chosen ? 1 : 0));
      return {
        picked: label ? [label] : [],
        unpicked: passed > 0 ? [`들어 보고 지나친 소리 ${passed}개`] : [],
      };
    }

    case 'memory': {
      const chosen = source.memorySketch.selectedObjects ?? [];
      const labels = chosen
        .map((id) => MEMORY_ROOM_OBJECTS.find((object) => object.id === id)?.label)
        .filter((value): value is string => Boolean(value));
      const left = Math.max(0, MEMORY_ROOM_OBJECTS.length - chosen.length);
      return {
        picked: [
          ...labels,
          source.memorySketch.drawingUsed ? '직접 그린 흔적' : null,
        ].filter((value): value is string => Boolean(value)),
        unpicked: left > 0 ? [`남겨 둔 자리 ${left}곳`] : [],
      };
    }

    case 'sentence': {
      const picked = source.sentenceClues.selectedSentences ?? [];
      const wrote = source.sentenceClues.responseText?.trim();
      return {
        picked: [
          ...picked.slice(0, 2),
          picked.length > 2 ? `외 ${picked.length - 2}장` : null,
          wrote ? '직접 쓴 한 줄' : null,
        ].filter((value): value is string => Boolean(value)),
        unpicked: source.sentenceClues.responseSkipped ? ['비워 둔 마지막 줄'] : [],
      };
    }

    default:
      return { picked: [], unpicked: [] };
  }
}

/** The summary as the board prints it: chosen, then `+`, then what was not. */
export function summaryLine(summary: RoomSummary): string {
  if (summary.picked.length === 0 && summary.unpicked.length === 0) return '비워 둔 방';
  const left = summary.picked.length > 0 ? summary.picked.join(' · ') : '고른 것 없음';
  if (summary.unpicked.length === 0) return left;
  return `${left} + ${summary.unpicked.join(' · ')}`;
}
