import { useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Stage, StageHud, CtaButton, enter, enterTransition } from '../components/stage';
import { Board, BOARD_ZOOM } from '../components/board/Board';
import { boardStates } from '../lib/board';
import { useLandingTrace } from '../hooks/useLandingTrace';
import { useExperienceStore } from '../store/experienceStore';
import './LandingScene.css';

/**
 * M0 (Figma 1340:161) — the way in.
 *
 * The board is already here, pulled in on the one card that has no name. The
 * whole entry sequence is a single camera move away from this card: M0 at
 * 1.74×, E2 at 2.2× once the doors open, then the pull back to the hub at 1×.
 * Nothing between those three is a different picture.
 *
 * The invitation carries what the investigation letter used to say on its own
 * screen; that screen is gone, and this is where its two lines live now.
 *
 * Held still on purpose. The board does not drift and the light does not
 * follow the cursor here — on the first screen, before anyone has chosen to
 * start, a moving picture read as unsteady rather than alive (user review,
 * 2026-11-20). The hub keeps both, gently.
 */
export function LandingScene() {
  const completeScene = useExperienceStore((s) => s.completeScene);
  const prefersReducedMotion = useReducedMotion();

  const subjectRef = useRef<HTMLDivElement>(null);
  const commitTrace = useLandingTrace(subjectRef);
  const [leaving, setLeaving] = useState(false);

  // Nothing is recorded yet, so every card but the first reads as locked.
  const states = useMemo(() => boardStates([]), []);

  function handleStart() {
    if (leaving) return;
    setLeaving(true);
    commitTrace();
    completeScene('landing');
  }

  const variants = enter(prefersReducedMotion);

  return (
    <Stage className="landing-scene">
      <div className="landing-scene__field">
        <Board
          zoom={BOARD_ZOOM.landing}
          states={states}
          parallax={{ x: 0, y: 0 }}
          interactive={false}
          bare
          reducedMotion={prefersReducedMotion}
        />
        {/* Measured against, not drawn: the subject's seat on the board at this
            zoom, so the trace knows when the cursor is staying with the record. */}
        <div className="landing-scene__subject-probe" ref={subjectRef} aria-hidden="true" />
        <div className="landing-scene__spotlight" aria-hidden="true" />
      </div>

      <p className="landing-scene__case">NEW CASE · 0 / 5 ROOMS</p>

      <motion.div
        className="landing-scene__invitation"
        initial="initial"
        animate="animate"
        variants={variants}
        transition={enterTransition(prefersReducedMotion, 0.2)}
        data-node-id="1340:235"
      >
        <p className="landing-scene__eyebrow">RECORD FOUND · UNIDENTIFIED</p>
        <div className="landing-scene__lines">
          <p className="landing-scene__title">최근, 이름 없는 한 사람의 기록이 발견되었습니다.</p>
          <p className="landing-scene__sub">
            단서는 전시장 곳곳에 흩어져 있습니다. 이 사람을 찾아주세요.
          </p>
        </div>
        <div>
          <CtaButton onClick={handleStart}>조사 시작</CtaButton>
        </div>
      </motion.div>

      <motion.div
        className="landing-scene__file"
        initial="initial"
        animate="animate"
        variants={variants}
        transition={enterTransition(prefersReducedMotion, 0.5)}
        data-node-id="1340:243"
      >
        <p className="landing-scene__file-dim">FILE · UNANSWERED ARCHIVE</p>
        <p className="landing-scene__file-line">
          <span>SUBJECT · </span>
          <span className="landing-scene__file-ko">이름 확인되지 않음</span>
        </p>
        <p className="landing-scene__file-line">ROOMS · 05 · LOCATED 00</p>
        <p className="landing-scene__file-accent">
          <span>STATUS · </span>
          <span className="landing-scene__file-ko">조사원 대기 중</span>
        </p>
      </motion.div>

      <StageHud recordId={null} />
    </Stage>
  );
}
