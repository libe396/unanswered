import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useExperienceStore } from '../../store/experienceStore';
import { roomTitle } from '../../lib/board';
import { Stage, StageHud, TopBar, Question, enter, enterTransition } from '../../components/stage';
import presencePoster from '../../assets/report/presence-poster.png';
import presenceRefraction from '../../assets/report/presence-refraction.png';
import './ReportReading.css';

const ROOM_LABEL = roomTitle('report');

/**
 * The shared frame of the four reading pages — Figma R5R-1 … R5R-4: the
 * revealed figure stays behind at a third of its strength, the question sits
 * in its seat, and a `n / total` rail counts the pages (one per Finding, so a
 * visit's total follows its record).
 */
export function ReportReading({
  className,
  room,
  ask,
  note,
  readIndex,
  readTotal,
  stepKey,
  children,
  cta,
}: {
  className: string;
  room: string;
  ask: string;
  note?: string;
  readIndex: number;
  readTotal: number;
  /** Changes when the question changes, so it fades in again. */
  stepKey?: string | number;
  children?: ReactNode;
  cta: ReactNode;
}) {
  const reduced = useReducedMotion();
  const reportId = useExperienceStore((state) => state.investigator?.reportId ?? null);
  const returnToBoard = useExperienceStore((state) => state.returnToBoard);

  return (
    <Stage className={`report-reading ${className}`}>
      <div className="report-reading__poster" aria-hidden="true">
        <div className="report-reading__poster-image">
          <img src={presencePoster} alt="" />
        </div>
        <img className="report-reading__refraction" src={presenceRefraction} alt="" />
      </div>
      <div className="report-reading__side-fade report-reading__side-fade--left" aria-hidden="true" />
      <div className="report-reading__side-fade report-reading__side-fade--right" aria-hidden="true" />
      <div className="report-reading__top-fade" aria-hidden="true" />
      <div className="report-reading__bottom-fade" aria-hidden="true" />

      {children}

      <motion.div
        key={stepKey ?? ask}
        variants={enter(reduced)}
        initial="initial"
        animate="animate"
        transition={enterTransition(reduced)}
      >
        <Question archive="FINAL REPORT" room={room} question={ask} note={note} />
      </motion.div>

      <div className="report-reading__progress" aria-label={`${readIndex} / ${readTotal}`}>
        {Array.from({ length: readTotal }, (_, i) => (
          <span key={i} className={i < readIndex ? 'is-on' : ''} />
        ))}
        <em>
          {String(readIndex).padStart(2, '0')} / {String(readTotal).padStart(2, '0')}
        </em>
      </div>

      {cta}

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
