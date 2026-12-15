import { motion, useReducedMotion } from 'framer-motion';
import { useExperienceStore } from '../../store/experienceStore';
import { roomTitle } from '../../lib/board';
import { CtaButton, CtaRow, Question, Stage, StageHud, TopBar, enter, enterTransition } from '../../components/stage';
import { CLOSING_TITLE } from './reportClosingCopy';
import printRoom from '../../assets/report/print-room.jpg';
import printRoomOriginal from '../../assets/report/print-room-original.jpg';
import printRoomMask from '../../assets/report/print-room-mask.svg';
import questionShade from '../../assets/report/print-question-shade.svg';
import hotspot from '../../assets/report/print-hotspot.svg';
import './ReportPrintBeat.css';

const ROOM_LABEL = roomTitle('report');

/**
 * R5B-3 — the report comes out of the printer. The paper itself (the
 * breathing ring on it) and the CTA both unfold it into R5B-4.
 */
export function ReportPrintBeat({ onOpen }: { onOpen: () => void }) {
  const reduced = useReducedMotion();
  const reportId = useExperienceStore((state) => state.investigator?.reportId ?? null);
  const returnToBoard = useExperienceStore((state) => state.returnToBoard);

  return (
    <Stage className="report-print" backdrop={printRoom}>
      <div className="report-print__room" aria-hidden="true">
        <img src={printRoom} alt="" />
        <img
          className="report-print__original"
          src={printRoomOriginal}
          alt=""
          style={{ maskImage: `url("${printRoomMask}")`, WebkitMaskImage: `url("${printRoomMask}")` }}
        />
      </div>
      <div className="report-print__top-fade" aria-hidden="true" />
      <div className="report-print__bottom-fade" aria-hidden="true" />
      <img className="report-print__shade" src={questionShade} alt="" aria-hidden="true" />

      <motion.div variants={enter(reduced)} initial="initial" animate="animate" transition={enterTransition(reduced)}>
        <Question
          archive="FINAL REPORT"
          room="최종보고서"
          question={CLOSING_TITLE.replace(/\n/g, ' ')}
          note="이름 없는 사람에 대한 보고서입니다."
        />
      </motion.div>

      <button type="button" className="report-print__hotspot" onClick={onOpen} aria-label="보고서 펼치기">
        <img src={hotspot} width={64} height={64} alt="" />
      </button>

      <CtaRow>
        <CtaButton onClick={onOpen}>보고서 펼치기</CtaButton>
      </CtaRow>

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
