import { useCameraPreference } from '../store/cameraPreference';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { selectRecordLayerDerived, useExperienceStore } from '../store/experienceStore';
import { buildReport } from '../utils/report';
import { buildFinalReportPresentation } from '../lib/finalReportPresentation';
import { buildReportUrl, buildSharedReport, encodeReport } from '../lib/reportShare';
import { hasReportStorage, storeReport } from '../lib/reportTransfer';
import { getChoiceReplays } from '../lib/replay/choiceReplay';
import { isVenueMode } from '../lib/venueMode';
import { analyzePersonalFindings } from '../lib/personalFindings';
import {
  hasRemoteInterpreter,
  interpretPersonalFindings,
  requestRemoteInterpretation,
  type PersonalFinding,
} from '../lib/personalFindingInterpretation';
import { ReportStage06SubjectReveal } from './report/ReportStage06SubjectReveal';
import { ReportStageMethod } from './report/ReportStageMethod';
import { ReportStageFinding } from './report/ReportStageFinding';
import { ReportStageClosing } from './report/ReportStageClosing';
import { ReportStageIntent } from './report/ReportStageIntent';
import { FinalRecordLayer } from './report/FinalRecordLayer';
import { PrintableFullReport } from './report/PrintableFullReport';
import './report/ReportStage.css';
import './FinalReportScene.css';

/**
 * The viewed Final Report — a no-scroll, one-viewport-per-idea Narrative
 * Flow: SUBJECT REVEAL → REFRAME / METHOD → PERSONAL FINDINGS (one per
 * screen, each with its Evidence Layer) → CLOSING → ARTIST NOTE
 * (`ReportStageIntent`, the exhibition's premise in the catalogue's own
 * words), ending on
 * the 'archive' stage's screen receipt (`FinalReportSummaryReceipt`) and the
 * A4 document behind its "전체 조사 기록 발급하기" button
 * (`PrintableFullReport`, print-only) — both built from the same
 * `buildFinalReportPresentation` model so they can never disagree about the
 * same visit.
 *
 * Every behavioural claim in this sequence is a Personal Finding from
 * `src/lib/personalFindings.ts` — relationships *between* recorded
 * behaviours, read off the existing Scene Summaries / Scene Patterns and
 * `analyzeCrossScene` — put into words by
 * `src/lib/personalFindingInterpretation.ts`. The stages only render those
 * Findings; none reads raw interaction data. A visit with fewer Findings
 * gets fewer Finding stages (zero to three), never a filled-in one.
 *
 * The earlier one-behaviour-per-screen stages (ReportStage01–05,
 * ReportBridgeBeat) are no longer in the sequence; their files are kept.
 */
type StageKey = 'reveal' | 'method' | `finding-${number}` | 'closing' | 'intent' | 'archive';

const stageVariants: Variants = {
  initial: { opacity: 0, scale: 0.985, filter: 'blur(6px)' },
  animate: { opacity: 1, scale: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, scale: 1.012, filter: 'blur(6px)' },
};

const reducedStageVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

export function FinalReportScene() {
  const record = useExperienceStore(useShallow(selectRecordLayerDerived));
  const behavior = useExperienceStore((s) => s.behavior);
  const finalReportMeta = useExperienceStore((s) => s.finalReport);
  const devFinalReportEntryStage = useExperienceStore((s) => s.devFinalReportEntryStage);
  const markFinalReportGenerated = useExperienceStore((s) => s.markFinalReportGenerated);
  const completeScene = useExperienceStore((s) => s.completeScene);
  const reset = useExperienceStore((s) => s.reset);
  const prefersReducedMotion = useReducedMotion();

  const report = buildReport(record);
  const analysis = useMemo(() => analyzePersonalFindings(behavior, record), [behavior, record]);
  const templateFindings = useMemo(() => interpretPersonalFindings(analysis.findings), [analysis]);
  // Only ever set when VITE_REPORT_INTERPRETATION_ENDPOINT is configured and
  // its answer passed validation — and only before any Finding is on screen,
  // so a line never changes while it is being read.
  const [remoteFindings, setRemoteFindings] = useState<PersonalFinding[] | null>(null);
  const findingShownRef = useRef(false);
  const personalFindings = remoteFindings ?? templateFindings;
  useEffect(() => {
    if (!hasRemoteInterpreter()) return;
    let cancelled = false;
    void requestRemoteInterpretation(templateFindings).then((result) => {
      if (!cancelled && result && !findingShownRef.current) setRemoteFindings(result);
    });
    return () => { cancelled = true; };
  }, [templateFindings]);
  const presentation = useMemo(
    () => buildFinalReportPresentation(record, report, finalReportMeta?.generatedAt ?? null),
    [record, report, finalReportMeta],
  );

  const reportUrl = useMemo(
    () => buildReportUrl(encodeReport(record, behavior, presentation, personalFindings)),
    [record, behavior, presentation, personalFindings],
  );
  const [venue] = useState(isVenueMode);

  const generatedRef = useRef(false);
  useEffect(() => {
    if (generatedRef.current) return;
    generatedRef.current = true;
    markFinalReportGenerated();
    completeScene('finalReport');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const findingCount = personalFindings.length;
  const stageKeys = useMemo(() => {
    const keys: StageKey[] = ['reveal', 'method'];
    for (let i = 0; i < findingCount; i += 1) keys.push(`finding-${i}`);
    keys.push('closing', 'intent', 'archive');
    return keys;
  }, [findingCount]);

  const transitionLine =
    findingCount === 0
      ? null
      : analysis.crossScene
        ? '다른 공간에서도\n같은 방식으로 골랐습니다.'
        : personalFindings[0]?.id === 'no-convergence'
          ? '고른 답들을 공간별로\n나란히 놓아 보았습니다.'
          : `고른 답들을 나란히 놓자\n${findingCount > 1 ? '몇 가지가' : '한 가지가'} 눈에 띄었습니다.`;

  // Dev-only shortcut (see experienceStore.ts's `devFinalReportEntryStage`
  // doc): 'summary' starts the sequence already on its last stage — the
  // Summary Receipt — instead of at 'reveal'. Read once, on mount, exactly
  // like `stageIndex` itself; a real visit's value is always 'sequence',
  // so this is a no-op outside DevSceneNavigator.tsx's shortcut.
  const [rawStageIndex, setStageIndex] = useState(() =>
    devFinalReportEntryStage === 'summary' ? stageKeys.length - 1 : 0,
  );
  // The number of Finding stages follows the record; if it ever shrinks
  // while the report is open, stay on a stage that still exists.
  const stageIndex = Math.min(rawStageIndex, stageKeys.length - 1);
  const [locked, setLocked] = useState(false);
  /* R5B-3 prints the report on the stage; only R5B-4, the unfolded report, scrolls. */
  const [reportOpened, setReportOpened] = useState(false);

  function handleAdvance() {
    if (locked || stageIndex >= stageKeys.length - 1) return;
    setLocked(true);
    setStageIndex(stageIndex + 1);
  }

  const handleRestart = useCallback(() => { useCameraPreference.getState().setEnabled(false); reset(); }, [reset]);

  function renderStage(key: StageKey, stageNumber: number, total: number) {
    /* The reading pages (method, each Finding, closing, intent) count among
       themselves, as R5R-1 … R5R-4 do: reveal comes before, the record after. */
    const readNumber = stageNumber - 1;
    const readTotal = total - 2;
    if (key.startsWith('finding-')) {
      const order = Number(key.slice('finding-'.length));
      const finding = personalFindings[order];
      if (!finding) return null;
      findingShownRef.current = true;
      return (
        <ReportStageFinding
          finding={finding}
          order={order + 1}
          count={findingCount}
          index={readNumber}
          total={readTotal}
          locked={locked}
          onAdvance={handleAdvance}
          nextLabel={order + 1 < findingCount ? '다음 발견' : '기록 마무리'}
        />
      );
    }
    switch (key) {
      case 'reveal':
        return (
          <ReportStage06SubjectReveal
            index={stageNumber}
            total={total}
            locked={locked}
            onAdvance={handleAdvance}
          />
        );
      case 'method':
        return (
          <ReportStageMethod
            index={readNumber}
            total={readTotal}
            locked={locked}
            onAdvance={handleAdvance}
            transitionLine={transitionLine}
            nextLabel="계속 읽기"
          />
        );
      case 'closing':
        return <ReportStageClosing index={readNumber} total={readTotal} locked={locked} onAdvance={handleAdvance} />;
      case 'intent':
        return <ReportStageIntent index={readNumber} total={readTotal} locked={locked} onAdvance={handleAdvance} />;
      case 'archive':
        return (
          <FinalRecordLayer
            record={record}
            presentation={presentation}
            findings={personalFindings}
            index={stageNumber}
            total={total}
            onIssueFullReport={() => window.print()}
            onRestart={handleRestart}
            reportUrl={storedUrl ?? reportUrl}
            venue={venue}
            storage={hasReportStorage ? { onPrepare: handlePrepareStoredReport, pending: uploadPending, ready: Boolean(storedUrl), notice: transferNotice } : undefined}
            opened={reportOpened}
            onOpen={() => setReportOpened(true)}
          />
        );
    }
    return null;
  }

  const variants = prefersReducedMotion ? reducedStageVariants : stageVariants;
  const transition = prefersReducedMotion
    ? { duration: 0.15 }
    : { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const };

  const activeKey = stageKeys[stageIndex];
  const [storedUrl, setStoredUrl] = useState<string | null>(null);
  const [transferNotice, setTransferNotice] = useState('');
  const [uploadPending, setUploadPending] = useState(false);
  const uploadController = useRef<AbortController | null>(null);
  const prepareReportRef = useRef(handlePrepareStoredReport);
  prepareReportRef.current = handlePrepareStoredReport;
  useEffect(() => {
    if (activeKey !== 'archive' || !hasReportStorage) return;
    // Defer the request so StrictMode's trial setup can cancel it. Only the
    // scene key triggers preparation, never unstable derived report objects.
    const timer = window.setTimeout(() => prepareReportRef.current(), 0);
    return () => { window.clearTimeout(timer); uploadController.current?.abort(); };
  }, [activeKey]);

  // Prepare one report on archive entry; the same action retries a failed request.
  function handlePrepareStoredReport() {
    if (activeKey !== 'archive' || !hasReportStorage || storedUrl || (uploadController.current && !uploadController.current.signal.aborted)) return;
    const controller = new AbortController();
    uploadController.current = controller;
    setStoredUrl(null);
    setUploadPending(true);
    setTransferNotice('휴대폰에서 볼 전체 기록을 준비하고 있습니다.');
    const timer = window.setTimeout(() => { setTransferNotice('전체 기록 연결이 지연되고 있습니다. 현재 QR에서는 선택한 단서와 해석을 볼 수 있습니다.'); setUploadPending(false); controller.abort(); }, 25000);
    void storeReport({ v: 1, report: buildSharedReport(record, behavior, presentation, personalFindings), findings: [...personalFindings], replays: getChoiceReplays().filter((item, index, all) => !all.slice(index + 1).some(next => next.scene === item.scene && next.phase === item.phase)), strokes: record.memorySketch.strokes, light: record.light ? { imageId: record.light.imageId, rules: record.light.rules, variation: record.light.variation } : null }, controller.signal)
      .then(url => { if (!controller.signal.aborted) { setStoredUrl(url); setTransferNotice(''); } })
      .catch(() => { if (!controller.signal.aborted) setTransferNotice('전체 기록을 연결하지 못했습니다. 현재 QR에서는 선택한 단서와 해석을 볼 수 있습니다.'); })
      .finally(() => {
        window.clearTimeout(timer);
        if (uploadController.current === controller) { uploadController.current = null; setUploadPending(false); }
      });
  }


  return (
    <div
      className={`final-report-scene${
        activeKey === 'archive' && reportOpened ? ' final-report-scene--scrollable scroll-quiet' : ''
      }`}
    >

      <AnimatePresence mode="wait" onExitComplete={() => setLocked(false)}>
        <motion.div
          key={activeKey}
          className={activeKey === 'archive' && reportOpened ? undefined : 'final-report-scene__stage'}
          initial="initial"
          animate="animate"
          exit="exit"
          variants={variants}
          transition={transition}
        >
          {renderStage(stageKeys[stageIndex], stageIndex + 1, stageKeys.length)}
        </motion.div>
      </AnimatePresence>
      <PrintableFullReport record={record} presentation={presentation} />
    </div>
  );
}
