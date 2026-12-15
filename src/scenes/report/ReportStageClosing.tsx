import { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { selectRecordLayerDerived, useExperienceStore } from '../../store/experienceStore';
import { ROOM_SCENE, deriveRoomLog } from '../../lib/roomRecord';
import { roomSummary } from '../../lib/roomSummary';
import { EMOTION_KEYWORDS, MEMORY_ROOM_OBJECTS, SENTENCE_RECONSTRUCTION_FRAGMENTS, SOUND_CLUES } from '../../data/content';
import { ARCHIVE_META } from '../../archiveMeta';
import { CtaButton, CtaRow } from '../../components/stage';
import { ReportReading } from './ReportReading';
import './ReportStageClosing.css';

interface Props {
  index: number;
  total: number;
  locked: boolean;
  onAdvance: () => void;
}

/**
 * The close of the reading — back to the exhibition's own premise rather
 * than to a conclusion about the visitor. Figma R5R-3: what was chosen
 * stays bright, and what was shown and not chosen stays beside it, dim.
 */
const LINES = [
  '고른 답만 남은 것이 아닙니다.\n멈춘 시간과 바꾼 선택,\n끝내 고르지 않은 것도 적혀 있습니다.',
];
const FINAL_LINE = '답하지 못한 것도\n당신의 기록입니다.';

/* Seats from the Figma word field (1481:1488), in its own 1680×539 box. */
const PICKED_SEATS: [number, number][] = [
  [560, 119], [880, 69], [1180, 179], [470, 279], [760, 309], [1000, 269], [200, 109], [1400, 329],
];
const PICKED_LINE_SEATS: [number, number][] = [[300, 419], [900, 399]];
const UNPICKED_SEATS: [number, number, number][] = [
  [380, 49, 20], [700, 19, 18], [1080, 39, 16], [1320, 89, 17], [1400, 219, 18], [1050, 139, 16],
  [1500, 309, 20], [1250, 279, 16], [300, 189, 17], [330, 359, 18], [640, 219, 16], [1260, 379, 17],
  [860, 209, 16], [1500, 419, 16],
];
const UNPICKED_LINE_SEATS: [number, number, number][] = [[260, 479, 16], [1180, 479, 16], [740, 499, 15], [60, 249, 15]];

type Word = { zone: string; text: string };

const plain = (text: string) => text.replace(/[.。]$/, '');

/** Alternate between rooms so no one room fills the dim field. */
function interleave(groups: string[][]) {
  const out: string[] = [];
  for (let i = 0; groups.some((group) => i < group.length); i += 1) {
    groups.forEach((group) => { if (i < group.length) out.push(group[i]); });
  }
  return out;
}

export function ReportStageClosing({ index, total, locked, onAdvance }: Props) {
  const reduced = useReducedMotion();
  const behavior = useExperienceStore((s) => s.behavior);
  const record = useExperienceStore(useShallow(selectRecordLayerDerived));

  const field = useMemo(() => {
    const source = {
      lightArchive: record.light,
      soundClues: record.soundClues,
      memorySketch: record.memorySketch,
      sentenceClues: record.sentenceClues,
    };
    const lightPicked = roomSummary('light', source, deriveRoomLog(behavior[ROOM_SCENE.light])).picked;
    const lightWords =
      (record.light?.rules as unknown as { emotionKeywords?: string[] } | undefined)?.emotionKeywords ?? [];
    const soundId = record.soundClues.selectedSoundId;
    const objects = record.memorySketch.selectedObjects ?? [];
    const sentenceIds = record.sentenceClues.selectedSentenceIds;
    const wrote = record.sentenceClues.responseSkipped ? '' : record.sentenceClues.responseText.trim();

    const words: Word[] = [
      ...lightPicked.map((text) => ({ zone: 'LIGHT', text })),
      ...SOUND_CLUES.filter((clue) => clue.id === soundId).map((clue) => ({ zone: 'SOUND', text: clue.label })),
      ...MEMORY_ROOM_OBJECTS.filter((object) => objects.includes(object.id)).map((object) => ({ zone: 'MEMORY', text: object.label })),
    ];
    const lines: Word[] = [
      ...(wrote ? [{ zone: 'SENTENCE', text: wrote }] : []),
      ...SENTENCE_RECONSTRUCTION_FRAGMENTS.filter((f) => sentenceIds.includes(f.id)).map((f) => ({ zone: 'SENTENCE', text: plain(f.text) })),
    ];

    const unpickedWords = interleave([
      EMOTION_KEYWORDS.filter((keyword) => !lightWords.includes(keyword.ko)).map((keyword) => keyword.ko),
      SOUND_CLUES.filter((clue) => clue.id !== soundId).map((clue) => clue.label),
      MEMORY_ROOM_OBJECTS.filter((object) => !objects.includes(object.id)).map((object) => object.label),
    ]);
    const unpickedLines = SENTENCE_RECONSTRUCTION_FRAGMENTS.filter((f) => !sentenceIds.includes(f.id)).map((f) => plain(f.text));
    const photosLeft = ARCHIVE_META.length - (record.light ? 1 : 0);

    return {
      words,
      lines,
      unpickedWords,
      unpickedLines,
      picked: words.length + lines.length,
      unpicked: unpickedWords.length + unpickedLines.length + photosLeft,
    };
  }, [behavior, record]);

  // R5R-3 keeps the second half of the line under the question.
  const note = LINES[0].split('\n').slice(1).join(' ');

  return (
    <ReportReading
      className="report-closing"
      room="기록"
      ask={FINAL_LINE.replace(/\n/g, ' ')}
      note={note}
      readIndex={index}
      readTotal={total}
      cta={
        <CtaRow>
          <CtaButton onClick={onAdvance} disabled={locked}>계속 읽기</CtaButton>
        </CtaRow>
      }
    >
      <div className="report-words" aria-label={`고른 것 ${field.picked}, 고르지 않은 것 ${field.unpicked}`}>
        {field.unpickedWords.slice(0, UNPICKED_SEATS.length).map((text, i) => {
          const [x, y, size] = UNPICKED_SEATS[i];
          return <p key={`u-${text}`} className="report-words__dim" style={{ left: x, top: y, fontSize: size }}>{text}</p>;
        })}
        {field.unpickedLines.slice(0, UNPICKED_LINE_SEATS.length).map((text, i) => {
          const [x, y, size] = UNPICKED_LINE_SEATS[i];
          return <p key={`ul-${text}`} className="report-words__dim" style={{ left: x, top: y, fontSize: size }}>{text}</p>;
        })}
        {[
          ...field.words.slice(0, PICKED_SEATS.length).map((word, i) => ({ word, seat: PICKED_SEATS[i], line: false })),
          ...field.lines.slice(0, PICKED_LINE_SEATS.length).map((word, i) => ({ word, seat: PICKED_LINE_SEATS[i], line: true })),
        ].map(({ word, seat, line }, i) => (
          <motion.div
            key={`p-${word.zone}-${word.text}`}
            className={`report-words__picked${line ? ' report-words__picked--line' : ''}`}
            style={{ left: seat[0], top: seat[1] }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduced ? 0.1 : 0.9, delay: reduced ? 0 : 0.3 + i * 0.12 }}
          >
            <span>{word.zone}</span>
            <strong>{word.text}</strong>
          </motion.div>
        ))}
      </div>
      <p className="report-words__count">
        <strong>고른 것 {field.picked}</strong>
        <span>고르지 않은 것 {field.unpicked}</span>
      </p>
    </ReportReading>
  );
}
