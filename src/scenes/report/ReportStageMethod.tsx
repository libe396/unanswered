import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { selectRecordLayerDerived, useExperienceStore } from '../../store/experienceStore';
import { BOARD_META } from '../../lib/board';
import { ROOM_ORDER, ROOM_SCENE, deriveRoomLog, firstAnswerExtremes, type RoomKey, type RoomLog } from '../../lib/roomRecord';
import { roomSummary } from '../../lib/roomSummary';
import { SENTENCE_RECONSTRUCTION_FRAGMENTS } from '../../data/content';
import { CtaButton, CtaRow } from '../../components/stage';
import { ReportReading } from './ReportReading';
import markPicked from '../../assets/report/mark-picked.svg';
import markChanged from '../../assets/report/mark-changed.png';
import markEmpty from '../../assets/report/mark-empty.svg';
import legendPicked from '../../assets/report/legend-picked.svg';
import legendChanged from '../../assets/report/legend-changed.png';
import legendEmpty from '../../assets/report/legend-empty.svg';
import './ReportStageMethod.css';

interface Props {
  /** Position among the reading pages (method, findings, closing, intent). */
  index: number;
  total: number;
  locked: boolean;
  onAdvance: () => void;
  /** Kept for the caller; R5R-1 has no seat for a transition line. */
  transitionLine?: string | null;
  nextLabel: string;
}

const REFRAME = '누구를 떠올렸든, 선택의 순간에는 당신이 있었습니다.';
const METHOD = '무엇을 골랐는지와 함께 어떻게 골랐는지도 적었습니다.';

/** The track runs x300 → x1600 inside the 1680-wide timeline box. */
const TRACK_X = 300;
const TRACK_W = 1300;
const ROW_H = 118;

type Mark = { kind: 'picked' | 'changed' | 'empty'; x: number };

const EMPTY_ROOM = '비워 둔 방';

const seconds = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)}초`;

/** Where each choice and each taken-back choice fell, on the room's own stay. */
function marksFor(sceneEvents: { type: string; at?: number }[] | undefined, log: RoomLog, empty: boolean): Mark[] {
  const stay = Math.max(1, log.leftAt - log.enteredAt);
  const marks: Mark[] = [];
  (sceneEvents ?? []).forEach((event) => {
    if (event.type !== 'select' && event.type !== 'deselect') return;
    const x = Math.max(0, Math.min(1, ((event.at ?? log.enteredAt) - log.enteredAt) / stay));
    marks.push({ kind: event.type === 'select' ? 'picked' : 'changed', x });
  });
  // Left empty by the room's saved record, not by the log, which not every room writes choices into.
  if (empty) marks.push({ kind: 'empty', x: 1 });
  return marks;
}

/**
 * REFRAME / METHOD — Figma R5R-1: the four rooms on one axis, from walking in
 * to choosing and leaving. Stretches of attention, choices, taken-back
 * choices and a room left empty are all read off this visit's own log.
 */
export function ReportStageMethod({ index, total, locked, onAdvance, nextLabel }: Props) {
  const behavior = useExperienceStore((s) => s.behavior);
  const record = useExperienceStore(useShallow(selectRecordLayerDerived));

  const rows = useMemo(() => {
    const logs = Object.fromEntries(
      ROOM_ORDER.map((room) => [room, deriveRoomLog(behavior[ROOM_SCENE[room]])]),
    ) as Record<RoomKey, RoomLog>;
    const { longest, shortest } = firstAnswerExtremes(logs);
    const source = {
      lightArchive: record.light,
      soundClues: record.soundClues,
      memorySketch: record.memorySketch,
      sentenceClues: record.sentenceClues,
    };
    return ROOM_ORDER.map((room) => {
      const log = logs[room];
      let subtitle: string;
      if (room === 'sentence') {
        const codes = record.sentenceClues.selectedSentenceIds.map((id) =>
          String(SENTENCE_RECONSTRUCTION_FRAGMENTS.findIndex((f) => f.id === id) + 1).padStart(2, '0'),
        );
        const wrote = !record.sentenceClues.responseSkipped && record.sentenceClues.responseText.trim().length > 0;
        subtitle = codes.length ? `${codes.join(' · ')}${wrote ? ' + 한 줄' : ''}` : EMPTY_ROOM;
      } else {
        const picked = roomSummary(room, source, log).picked;
        subtitle = picked.length ? picked.join(' · ') : EMPTY_ROOM;
      }
      const longestSpan = Math.max(0, ...log.dwellSpans.map(([a, b]) => b - a));
      return {
        room,
        meta: BOARD_META[room],
        subtitle,
        spans: log.dwellSpans,
        longestSpan,
        marks: marksFor(behavior[ROOM_SCENE[room]]?.events, log, subtitle === EMPTY_ROOM),
        caption:
          room === longest
            ? `가장 오래 머문 곳 · ${seconds(log.firstAnswerMs)}`
            : room === shortest
              ? `가장 빨리 고른 곳 · ${seconds(log.firstAnswerMs)}`
              : null,
      };
    });
  }, [behavior, record]);

  return (
    <ReportReading
      className="report-method"
      room="조사 방식"
      ask={METHOD}
      note={REFRAME}
      readIndex={index}
      readTotal={total}
      cta={
        <CtaRow>
          <CtaButton onClick={onAdvance} disabled={locked}>
            {nextLabel}
          </CtaButton>
        </CtaRow>
      }
    >
      <div className="report-timeline" aria-label="네 방에서 고르는 동안">
        {rows.map((row, i) => {
          const top = i * ROW_H;
          const firstChange = row.marks.find((mark) => mark.kind === 'changed');
          const empty = row.marks.find((mark) => mark.kind === 'empty');
          return (
            <div key={row.room} className="report-timeline__row" style={{ top }}>
              <p className="report-timeline__no" data-shadow>{row.meta.no}</p>
              <p className="report-timeline__name" data-shadow>{row.meta.korean}</p>
              <p className="report-timeline__sub" data-shadow>{row.subtitle}</p>
              <div className="report-timeline__track" />
              {row.spans.map(([from, to], s) => {
                const weight = row.longestSpan > 0 ? (to - from) / row.longestSpan : 0;
                return (
                  <span
                    key={s}
                    className="report-timeline__span"
                    style={{
                      left: TRACK_X + from * TRACK_W,
                      width: Math.max(14, (to - from) * TRACK_W),
                      ['--span-alpha' as string]: (0.25 + weight * 0.65).toFixed(2),
                    }}
                  />
                );
              })}
              {row.marks.map((mark, m) => (
                <img
                  key={m}
                  className={`report-timeline__mark report-timeline__mark--${mark.kind}`}
                  style={{ left: TRACK_X + mark.x * TRACK_W }}
                  src={mark.kind === 'picked' ? markPicked : mark.kind === 'changed' ? markChanged : markEmpty}
                  alt=""
                />
              ))}
              {firstChange ? (
                <p className="report-timeline__flag report-timeline__flag--changed" data-shadow style={{ left: TRACK_X + firstChange.x * TRACK_W }}>
                  바꾼 선택
                </p>
              ) : null}
              {empty ? (
                <p className="report-timeline__flag" data-shadow style={{ left: TRACK_X + empty.x * TRACK_W }}>
                  비워 둔 자리
                </p>
              ) : null}
              {row.caption ? <p className="report-timeline__caption" data-shadow>{row.caption}</p> : null}
            </div>
          );
        })}
        <p className="report-timeline__axis" data-shadow>{'들어온 순간  →  고르고 나간 순간'}</p>
        <div className="report-timeline__legend">
          <span><i className="report-timeline__legend-bar" />머문 시간</span>
          <span><img src={legendPicked} alt="" />고름</span>
          <span><img src={legendChanged} alt="" />바꿈</span>
          <span><img src={legendEmpty} alt="" />비워 둠</span>
        </div>
      </div>
    </ReportReading>
  );
}
