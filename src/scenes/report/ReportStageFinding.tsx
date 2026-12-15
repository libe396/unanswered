import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { PersonalFinding } from '../../lib/personalFindingInterpretation';
import { useExperienceStore } from '../../store/experienceStore';
import { BOARD_META } from '../../lib/board';
import { ROOM_ORDER, ROOM_SCENE, deriveRoomLog, firstAnswerExtremes, type RoomKey, type RoomLog } from '../../lib/roomRecord';
import { CtaButton, CtaRow } from '../../components/stage';
import { ChoiceReplayPlayer } from './ChoiceReplayPlayer';
import { ReportReading } from './ReportReading';
import haloDim from '../../assets/report/halo-dim.svg';
import haloLit from '../../assets/report/halo-lit.svg';
import './ReportStageFindings.css';
import './ReportStageFinding.css';

const ZONE_ROOM: Record<string, RoomKey> = { LIGHT: 'light', SOUND: 'sound', MEMORY: 'memory', SENTENCE: 'sentence' };
/** Pillars stand on y500 of the 560-tall field; the tallest is 400. */
const PILLAR_MAX = 400;
const PILLAR_MIN = 20;

/** The interpretation's closing line, which R5R-2 sets under the headline. */
function noteLine(finding: PersonalFinding) {
  const lines = finding.interpretation.split('\n').filter(Boolean);
  const last = lines[lines.length - 1] ?? '';
  // Only the first sentence of that line fits the seat.
  const first = last.match(/^.*?[.?!](?=\s|$)/);
  return first ? first[0] : last;
}

interface Props {
  finding: PersonalFinding;
  /** 1-based position among this visit's Findings. */
  order: number;
  count: number;
  index: number;
  total: number;
  locked: boolean;
  onAdvance: () => void;
  nextLabel: string;
}

export function ReportStageFinding({ finding, order, count, index, total, locked, onAdvance, nextLabel }: Props) {
  const reduced = useReducedMotion();
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const openButton = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);
  const evidenceRef = useRef<HTMLElement | null>(null);

  // Reading and the next action are available together; no timed reading gate.

  useEffect(() => {
    if (!evidenceOpen) return;
    const dialog = evidenceRef.current;
    if (!dialog) return;
    // Disable only siblings of the dialog's ancestor path; restore their
    // original state on close so global scene controls remain untouched.
    const background: { node: HTMLElement; inert: boolean }[] = [];
    let branch: HTMLElement = dialog;
    while (branch.parentElement) {
      const parent = branch.parentElement;
      Array.from(parent.children).forEach((node) => {
        if (node !== branch && node instanceof HTMLElement) {
          background.push({ node, inert: node.inert });
          node.inert = true;
        }
      });
      if (parent === document.body) break;
      branch = parent;
    }
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeEvidence();
      } else if (event.key === 'Tab') {
        // The evidence currently has one action: close. Keep both Tab
        // directions here while the scrollable record remains readable.
        event.preventDefault();
        closeButton.current?.focus();
      }
    };
    const keepFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !dialog.contains(event.target)) closeButton.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', keepFocus);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', keepFocus);
      background.forEach(({ node, inert }) => { node.inert = inert; });
    };
  }, [evidenceOpen]);

  function closeEvidence() {
    setEvidenceOpen(false);
    window.setTimeout(() => openButton.current?.focus(), 0);
  }

  const behavior = useExperienceStore((state) => state.behavior);

  /* R5R-2: one pillar per room, as tall as the time to its first answer.
     The quickest and the slowest are lit (see firstAnswerExtremes); with
     fewer than two answered rooms, the rooms this Finding rests on are. */
  const pillars = useMemo(() => {
    const logs = Object.fromEntries(
      ROOM_ORDER.map((room) => [room, deriveRoomLog(behavior[ROOM_SCENE[room]])]),
    ) as Record<RoomKey, RoomLog>;
    const named = finding.zones.map((zone) => ZONE_ROOM[zone]).filter(Boolean);
    const { longest, shortest } = firstAnswerExtremes(logs);
    const extremes = [longest, shortest].filter((room): room is RoomKey => Boolean(room));
    const lit = new Set<RoomKey>(extremes.length ? extremes : named);
    const max = Math.max(1, ...ROOM_ORDER.map((room) => logs[room].firstAnswerMs));
    return ROOM_ORDER.map((room) => {
      const ms = logs[room].firstAnswerMs;
      return {
        room,
        name: BOARD_META[room].korean,
        ms,
        height: ms > 0 ? Math.max(PILLAR_MIN, (ms / max) * PILLAR_MAX) : 0,
        lit: lit.has(room),
      };
    });
  }, [behavior, finding.zones]);

  return (
    <ReportReading
      className={`report-finding${evidenceOpen ? ' report-finding--evidence' : ''}`}
      room={count > 1 ? `발견 ${order} / ${count}` : '발견'}
      ask={finding.headline.replace(/\n/g, ' ')}
      note={noteLine(finding)}
      readIndex={index}
      readTotal={total}
      cta={
        <CtaRow>
          <span className="report-finding__why-capture" ref={(node) => { openButton.current = node?.querySelector('button') ?? null; }}>
            <CtaButton variant="secondary" onClick={() => setEvidenceOpen(true)}>
              내 기록 살펴보기
            </CtaButton>
          </span>
          <CtaButton onClick={onAdvance} disabled={locked || evidenceOpen}>
            {nextLabel}
          </CtaButton>
        </CtaRow>
      }
    >
      <div className="report-pillars" aria-hidden={evidenceOpen} role="img" aria-label="첫 답까지 걸린 시간">
        <div className="report-pillars__floor" />
        {pillars.map((pillar, i) => {
          const x = i * 350;
          const top = 500 - pillar.height;
          const tone = pillar.lit ? 'lit' : 'dim';
          return (
            <div key={pillar.room} className={`report-pillars__item report-pillars__item--${tone}`}>
              <img className="report-pillars__halo" src={pillar.lit ? haloLit : haloDim} alt="" style={{ left: x - 90 }} />
              <motion.div
                className="report-pillars__pillar"
                style={{ left: x, top, height: pillar.height }}
                initial={{ scaleY: reduced ? 1 : 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: reduced ? 0.1 : 1.1, delay: reduced ? 0 : 0.2 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
              />
              <div className="report-pillars__cap" style={{ left: x, top }} />
              <p className="report-pillars__value" style={{ left: x, top: top - (pillar.lit ? 78 : 54) }}>
                <span>{pillar.ms > 0 ? (Math.round(pillar.ms / 100) / 10).toFixed(1) : '—'}</span>
                {pillar.ms > 0 ? <em>초</em> : null}
              </p>
              <p className="report-pillars__name" style={{ left: x, width: 150 }}>{pillar.name}</p>
            </div>
          );
        })}
      </div>
      <p className="report-pillars__axis">첫 답까지 걸린 시간</p>

      <AnimatePresence>
        {evidenceOpen ? (
          <motion.section
            ref={evidenceRef}
            key="evidence"
            className="report-evidence-layer report-evidence-layer--replay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-evidence-title"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: reduced ? 0.1 : 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="report-evidence-layer__head">
              <p id="report-evidence-title" className="report-evidence-layer__title">조사 기록</p>
              <button ref={closeButton} type="button" className="report-evidence-layer__close" onClick={closeEvidence}>
                닫기
              </button>
            </header>
            <ChoiceReplayPlayer finding={finding} />
            <p className="report-evidence-layer__note">이번 방문의 실제 선택 기록입니다. 머문 시간에는 읽기와 조작 시간이 포함되며, 그 이유까지 알 수는 없습니다. 전체 기록은 마지막 보고서에 남아 있습니다.</p>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </ReportReading>
  );
}
