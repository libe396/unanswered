import { useEffect, useState, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { VENUE_IDLE_RESET_MS } from '../../lib/venueMode';
import { useExperienceStore } from '../../store/experienceStore';
import { roomTitle } from '../../lib/board';
import { StageHud, STAGE_W, TopBar } from '../../components/stage';
import { ReportPrintBeat } from './ReportPrintBeat';
import pageGlow from '../../assets/report/report-page-glow.svg';
import type { FinalReportPresentation } from '../../lib/finalReportPresentation';
import type { RecordLayerDerived } from '../../types';
import { FinalReportDetail } from './FinalReportDetail';
import type { PersonalFinding } from '../../lib/personalFindingInterpretation';
import { ReportQr } from './ReportQr';
import type { ReportStorageAction } from './ReportStorageOptIn';
import './FinalRecordLayer.css';

interface Props {
  record: RecordLayerDerived;
  presentation: FinalReportPresentation;
  findings: readonly PersonalFinding[];
  index: number;
  total: number;
  onIssueFullReport: () => void;
  onRestart: () => void;
  reportUrl: string;
  venue: boolean;
  storage?: ReportStorageAction;
  /** R5B-3 → R5B-4: whether the printed report has been unfolded. */
  opened: boolean;
  onOpen: () => void;
}

const ROOM_LABEL = roomTitle('report');

/** The unfolded report is drawn on the 1920 stage and scrolls: scale by width only. */
function usePageScale() {
  const [scale, setScale] = useState(() => (typeof window === 'undefined' ? 1 : window.innerWidth / STAGE_W));
  useEffect(() => {
    const measure = () => setScale(window.innerWidth / STAGE_W);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return scale;
}

const VENUE_GUIDE = `QR을 찍어 보고서를 받아 가세요.

입구에서 받은 조사원증 카드에
이름과, 아직 대답하지 못한 것 하나를 적어
벽에 꽂아 주세요.
비워 두어도 괜찮습니다.`;

const IDLE_INPUTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

/** Venue only: the next visitor should find Landing, not this receipt. */
function useVenueIdleReset(enabled: boolean, onRestart: () => void) {
  useEffect(() => {
    if (!enabled) return;
    let timer = window.setTimeout(onRestart, VENUE_IDLE_RESET_MS);
    const restartTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onRestart, VENUE_IDLE_RESET_MS);
    };
    // Capture: the receipt scrolls inside its own container, and scroll does not bubble.
    IDLE_INPUTS.forEach((type) => window.addEventListener(type, restartTimer, { capture: true, passive: true }));
    return () => {
      window.clearTimeout(timer);
      IDLE_INPUTS.forEach((type) => window.removeEventListener(type, restartTimer, { capture: true }));
    };
  }, [enabled, onRestart]);
}

/**
 * Final Record Layer — the Narrative Flow's last stage.
 *
 * Figma R5B-3 then R5B-4: the report first comes out of the printer
 * (`ReportPrintBeat`), and pressing the paper unfolds it into
 * `FinalReportDetail`, an issued document on a scrolling page. The same
 * `presentation` model (src/lib/finalReportPresentation.ts) feeds
 * `PrintableFullReport`; "전체 조사 기록 발급하기" hands off to
 * `onIssueFullReport` (FinalReportScene.tsx's `window.print()`).
 */
export function FinalRecordLayer({ record, presentation, findings, onIssueFullReport, onRestart, reportUrl, venue, storage, opened, onOpen }: Props) {
  const prefersReducedMotion = useReducedMotion();
  const reportId = useExperienceStore((state) => state.investigator?.reportId ?? null);
  const returnToBoard = useExperienceStore((state) => state.returnToBoard);
  const scale = usePageScale();
  useVenueIdleReset(venue, onRestart);

  if (!opened) return <ReportPrintBeat onOpen={onOpen} />;

  return (
    <div className={`final-record-layer${venue ? ' final-record-layer--venue' : ''}`}>
      <div className="final-record-layer__page" style={{ zoom: scale } as CSSProperties}>
        <img className="final-record-layer__glow" src={pageGlow} alt="" aria-hidden="true" />
        <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
        <motion.div
          className="final-record-layer__document"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.15 : 1, ease: [0.22, 1, 0.36, 1] }}
        >
          <FinalReportDetail
            record={record}
            presentation={presentation}
            findings={findings}
            onIssueFullReport={onIssueFullReport}
            onRestart={onRestart}
            reportUrl={reportUrl}
            venue={venue}
            storage={storage}
          />
        </motion.div>
        <div className="final-record-layer__hud">
          <StageHud recordId={reportId} />
        </div>
      </div>

      {venue ? (
        <aside className="final-record-layer__venue">
          <motion.div
            className="final-record-layer__venue-body"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 1, delay: prefersReducedMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            {storage && !storage.ready && (!storage.notice || storage.pending) ? <p role="status">보고서를 연결하고 있습니다.</p> : <ReportQr url={reportUrl} size={220} className="final-record-layer__venue-qr" />}
            {storage?.notice && <p role="status">{storage.notice}</p>}
            {storage && !storage.pending && !storage.ready && storage.notice && <button className="cta cta--text" onClick={storage.onPrepare}>QR 연결 다시 시도</button>}
            <p className="final-record-layer__venue-scan">{storage?.ready ? '폰으로 전체 기록 받기' : '폰으로 요약본 받기'} / SCAN TO KEEP</p>
            <p className="final-record-layer__venue-guide">{VENUE_GUIDE}</p>
          </motion.div>
        </aside>
      ) : null}
    </div>
  );
}
