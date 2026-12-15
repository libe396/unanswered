import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { selectRecordLayerDerived, useExperienceStore } from '../../store/experienceStore';
import { useCameraPreference } from '../../store/cameraPreference';
import { renderLightGraphic } from '../../lib/lightRenderer.js';
import { MEMORY_ROOM_OBJECTS, SENTENCE_RECONSTRUCTION_FRAGMENTS, SOUND_CLUES } from '../../data/content';
import { BOARD_META, roomTitle } from '../../lib/board';
import { SilkWaveform } from '../../components/sound/SilkWaveform';
import {
  Stage,
  StageHud,
  TopBar,
  Question,
  CtaButton,
  CtaRow,
  enter,
  enterTransition,
} from '../../components/stage';
import screenRender from '../../assets/report/screen-render.png';
import screenFigureGlow from '../../assets/report/screen-figure-glow.svg';
import memoryRoom from '../../assets/memory/room-final.webp';
import presencePoster from '../../assets/report/presence-poster.png';
import presenceRefraction from '../../assets/report/presence-refraction.png';
import soundGlow from '../../assets/report/sound-glow.svg';
import './ReportStage06SubjectReveal.css';

interface Props { index: number; total: number; locked: boolean; onAdvance: () => void }

const ROOM_LABEL = roomTitle('report');
/** R5B-1: the four rooms' records arrive on the screen one at a time. */
const GATHER_STEP_MS = 900;
const GATHER_HOLD_MS = 1200;
const GATHER_ROOMS = [BOARD_META.light, BOARD_META.sound, BOARD_META.memory, BOARD_META.sentence];

/*
  The reveal, the same with or without the camera:
    (R5B-1 first: the four rooms' records gather on the screen, then the
     camera is asked for, immediately before the reveal.)
    0  the figure from the screen returns (R5B-2)
    1  the visitor's chosen light blooms at its head
    2  the sound they chose settles across its chest
    3  with the camera on, the live mirror settles over it
    4  보고서의 주인은 당신입니다. — held; REFRAME / METHOD follow as their
       own stage (ReportStageMethod).
  Hold for each phase before the next, in ms.
*/
const REVEAL_HOLDS = [2200, 2600, 2200, 1800];
const FINAL_PHASE = REVEAL_HOLDS.length;

export function ReportStage06SubjectReveal({ locked, onAdvance }: Props) {
  const reduced = useReducedMotion();
  const { enabled, setEnabled } = useCameraPreference();
  const record = useExperienceStore(useShallow(selectRecordLayerDerived));
  const video = useRef<HTMLVideoElement>(null);
  const light = useRef<HTMLCanvasElement>(null);
  const [lightUrl, setLightUrl] = useState<string | null>(null);
  const reportId = useExperienceStore((state) => state.investigator?.reportId ?? null);
  const returnToBoard = useExperienceStore((state) => state.returnToBoard);
  const [gathered, setGathered] = useState(0);
  const palette = record.light?.rules.palette ?? [];
  const stopCamera = useRef<() => void>(() => {});
  const [choice, setChoice] = useState<'camera' | 'without' | null>(null);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState(false);
  const [notice, setNotice] = useState('');
  const [phase, setPhase] = useState(0);

  // Ask again on each entry; a previous session choice is not permission to
  // start a new stream. The shared preference reflects only this live use.
  useEffect(() => {
    setEnabled(false);
    return () => { setEnabled(false); };
  }, [setEnabled]);

  function continueWithoutCamera() {
    stopCamera.current();
    setEnabled(false);
    setChoice('without');
  }

  useEffect(() => {
    if (choice === null) return;
    if (!enabled) { setLive(false); setReady(true); return; }
    let cancelled = false;
    let stream: MediaStream | null = null;
    setReady(false);
    const stop = () => { stream?.getTracks().forEach((track) => track.stop()); if (video.current) video.current.srcObject = null; };
    stopCamera.current = stop;
    const fallback = () => {
      if (cancelled) return;
      cancelled = true;
      stop();
      setLive(false);
      setEnabled(false);
      setNotice('카메라를 연결하지 못했습니다. 남겨진 단서로 마지막 장면을 이어갑니다.');
      setReady(true);
    };
    // Permission stays pending until the visitor decides or chooses the fallback.
    // Only an already-authorized video connection has a readiness deadline.
    let timeout: number | undefined;
    async function connect() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) { fallback(); return; }
        const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
        if (cancelled) { media.getTracks().forEach((track) => track.stop()); return; }
        stream = media;
        timeout = window.setTimeout(fallback, 8000);
        media.getVideoTracks().forEach((track) => track.addEventListener('ended', fallback));
        const element = video.current;
        if (!element) { fallback(); return; }
        element.srcObject = media;
        await element.play();
        if (cancelled) return;
        // play() resolves when playback starts; the reveal never waits on a permission prompt.
        window.clearTimeout(timeout);
        setLive(true);
        setReady(true);
      } catch { fallback(); }
    }
    const connectTimer = window.setTimeout(() => void connect(), 0);
    const hide = () => { stop(); setEnabled(false); };
    window.addEventListener('pagehide', hide);
    const unsubscribe = useExperienceStore.subscribe((state, previous) => { if (state.currentScene !== previous.currentScene) hide(); });
    return () => { cancelled = true; window.clearTimeout(timeout); window.clearTimeout(connectTimer); stop(); window.removeEventListener('pagehide', hide); unsubscribe(); };
  }, [choice, enabled, setEnabled]);

  useEffect(() => {
    if (!ready || phase >= FINAL_PHASE) return;
    const hold = REVEAL_HOLDS[phase];
    const timer = window.setTimeout(() => setPhase((p) => p + 1), reduced ? Math.min(hold, 1200) : hold);
    return () => window.clearTimeout(timer);
  }, [ready, phase, reduced]);

  // The control waits until the closing line has settled in.
  const [navReady, setNavReady] = useState(false);
  useEffect(() => {
    if (!ready || phase < FINAL_PHASE) return;
    const timer = window.setTimeout(() => setNavReady(true), reduced ? 200 : 2000);
    return () => window.clearTimeout(timer);
  }, [ready, phase, reduced]);

  // The visitor's light, rendered once and reused as the silhouette's fill.
  useEffect(() => {
    if (lightUrl || !light.current || !record.light) return;
    renderLightGraphic(light.current, record.light.rules, record.light.variation);
    try { setLightUrl(light.current.toDataURL('image/png')); } catch { /* fill falls back to the palette alone */ }
  }, [lightUrl, record.light]);

  // R5B-1: one room's record arrives at a time, then the screen holds.
  useEffect(() => {
    if (gathered > GATHER_ROOMS.length) return;
    const wait = gathered === GATHER_ROOMS.length ? GATHER_HOLD_MS : GATHER_STEP_MS;
    const timer = window.setTimeout(() => setGathered((n) => n + 1), reduced ? 150 : wait);
    return () => window.clearTimeout(timer);
  }, [gathered, reduced]);

  const t = (seconds: number) => ({ duration: reduced ? 0 : seconds });
  const fade = enter(reduced);
  const palette0 = palette[0] ?? null;
  const lightTraceStyle = palette0
    ? {
        background: `radial-gradient(circle, color-mix(in srgb, ${palette0} 45%, transparent) 0%, color-mix(in srgb, ${palette0} 15%, transparent) 55%, transparent 100%)`,
      }
    : undefined;

  // What each room left, for the four records on the screen (R5B-1).
  const soundLabel = SOUND_CLUES.find((sound) => sound.id === record.soundClues.selectedSoundId)?.label ?? '기록 없음';
  const objectLabels = record.memorySketch.selectedObjects.map(
    (id) => MEMORY_ROOM_OBJECTS.find((object) => object.id === id)?.label ?? id,
  );
  const sentence = record.sentenceClues;
  const sentenceId = sentence.questionTargetFragmentId ?? sentence.selectedSentenceIds[sentence.selectedSentenceIds.length - 1] ?? null;
  const sentenceText = sentenceId ? (SENTENCE_RECONSTRUCTION_FRAGMENTS.find((f) => f.id === sentenceId)?.text ?? '') : '';
  const added = sentence.responseSkipped ? '' : sentence.responseText;

  const gatherDone = gathered >= GATHER_ROOMS.length;
  const showGather = !ready;
  const arrived = Math.min(gathered, GATHER_ROOMS.length);

  let question: { room: string; ask: string; note?: string } | null = null;
  if (showGather) {
    if (choice !== null) {
      question = { room: '최종보고서', ask: '마지막 장면에 내 얼굴을 비추기 위해 카메라를 준비하고 있습니다.' };
    } else if (gathered > GATHER_ROOMS.length) {
      question = {
        room: '최종보고서',
        ask: '마지막 장면을 어떻게 볼까요?',
        note: '다음 장면에서 카메라로 내 모습을 실시간으로 볼 수 있습니다. 영상은 저장·전송하지 않으며 마이크는 사용하지 않습니다.',
      };
    } else {
      question = { room: '최종보고서', ask: '네 방의 기록을 하나로 모으는 중입니다.' };
    }
  }

  return (
    <Stage
      className={`report-reveal${showGather ? ' report-reveal--gather' : ''}`}
      backdrop={showGather ? screenRender : undefined}
    >
      {/* ── R5B-2: the figure fills with the visitor's traces ──────────── */}
      {choice !== null ? (
        <motion.div
          className="report-reveal__figure"
          data-reveal-phase={phase}
          initial={{ opacity: 0 }}
          animate={{ opacity: ready ? 1 : 0 }}
          transition={t(1.4)}
          aria-hidden={!ready}
        >
          <div className="report-reveal__poster">
            <div className="report-reveal__poster-image">
              <img src={presencePoster} alt="" />
            </div>
            <img className="report-reveal__refraction" src={presenceRefraction} alt="" />
            {choice === 'camera' && (
              <video
                ref={video}
                muted
                playsInline
                autoPlay
                className={`report-reveal__mirror${live && phase >= 3 ? ' report-reveal__mirror--on' : ''}`}
                aria-label="저장되지 않는 실시간 거울 화면"
                aria-hidden={!live}
              />
            )}
          </div>
          <motion.div
            className="report-reveal__light-trace"
            style={lightTraceStyle}
            initial={false}
            animate={{ opacity: phase >= 1 ? 1 : 0 }}
            transition={t(2.4)}
          />
          <motion.div
            className="report-reveal__sound-trace"
            initial={false}
            animate={{ opacity: phase >= 2 ? 0.7 : 0 }}
            transition={t(2.4)}
          >
            <img src={soundGlow} alt="" />
          </motion.div>
          <div className="report-reveal__side-fade report-reveal__side-fade--left" />
          <div className="report-reveal__side-fade report-reveal__side-fade--right" />
          <div className="report-reveal__top-fade" />
          <div className="report-reveal__bottom-fade" />
          <div className="report-reveal__statement" aria-live="polite">
            <AnimatePresence>
              {phase >= FINAL_PHASE && (
                <motion.div key="you" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={t(1.2)}>
                  <p className="report-reveal__statement-code">FINAL REPORT · {reportId ?? 'RPT-······'}</p>
                  <h1 className="report-reveal__statement-line">보고서의 주인은 당신입니다.</h1>
                  <p className="report-reveal__statement-note">LIGHT · SOUND · MEMORY · SENTENCE 로 채워진 형체</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      ) : null}

      {/* ── R5B-1: the four rooms' records gather on the screen ─────────── */}
      {showGather ? (
        <div className="report-reveal__room">
          <img className="report-reveal__render" src={screenRender} alt="" aria-hidden="true" />
          <div className="report-reveal__room-top-fade" aria-hidden="true" />
          <div className="report-reveal__room-bottom-fade" aria-hidden="true" />
          <div className="report-reveal__screen" aria-label="네 방의 기록">
            <img className="report-reveal__screen-glow" src={screenFigureGlow} alt="" aria-hidden="true" />
            <div className="report-reveal__records">
              {GATHER_ROOMS.map((room, i) => {
                const isArriving = i === arrived - 1 && !gatherDone;
                return (
                  <motion.div
                    key={room.latin}
                    className={`report-reveal__record${isArriving ? ' report-reveal__record--arriving' : ''}`}
                    initial={reduced ? false : { opacity: 0, y: -18 }}
                    animate={{ opacity: i < arrived ? 1 : 0, y: i < arrived ? 0 : -18 }}
                    transition={t(0.7)}
                  >
                    <div className={`report-reveal__visual report-reveal__visual--${room.latin.toLowerCase()}`}>
                      {room.latin === 'LIGHT' ? (
                        lightUrl ? <img src={lightUrl} alt="" /> : <span className="report-reveal__visual-fill" style={lightTraceStyle} />
                      ) : null}
                      {room.latin === 'SOUND' ? (
                        <>
                          <SilkWaveform className="report-reveal__wave" progress={1} playing={false} reduced={!!reduced} />
                          <p className="report-reveal__visual-caption">{soundLabel}</p>
                        </>
                      ) : null}
                      {room.latin === 'MEMORY' ? (
                        <>
                          <img src={memoryRoom} alt="" />
                          <span className="report-reveal__visual-dim" />
                          <p className="report-reveal__visual-caption report-reveal__visual-caption--primary">
                            {objectLabels.length ? objectLabels.join(' · ') : '기록 없음'}
                          </p>
                        </>
                      ) : null}
                      {room.latin === 'SENTENCE' ? (
                        <>
                          <p className="report-reveal__sentence">{sentenceText || '기록 없음'}</p>
                          {added ? <p className="report-reveal__sentence report-reveal__sentence--added">{added}</p> : null}
                          <span className="report-reveal__sentence-bar" />
                        </>
                      ) : null}
                    </div>
                    <div className="report-reveal__label">
                      <span className="report-reveal__label-no">{room.no}</span>
                      <span className="report-reveal__label-name">{room.korean}</span>
                      {isArriving ? <span className="report-reveal__label-state">맞추는 중</span> : null}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>

          <motion.div
            key={question?.ask}
            variants={fade}
            initial="initial"
            animate="animate"
            transition={enterTransition(reduced)}
          >
            {question ? <Question archive="FINAL REPORT" room={question.room} question={question.ask} note={question.note} /> : null}
          </motion.div>

          {choice === null && !(gathered > GATHER_ROOMS.length) ? (
            <div className="report-reveal__progress" aria-hidden="true">
              {GATHER_ROOMS.map((room, i) => (
                <span key={room.latin} className={i < arrived ? 'is-on' : ''} />
              ))}
              <em>
                {arrived} / {GATHER_ROOMS.length}
              </em>
            </div>
          ) : null}

          {/* Consent belongs immediately before the live mirror, never on Landing. */}
          {choice === null && gathered > GATHER_ROOMS.length ? (
            <CtaRow>
              <CtaButton variant="secondary" onClick={continueWithoutCamera}>카메라 없이 계속</CtaButton>
              <CtaButton onClick={() => { setChoice('camera'); setEnabled(true); }}>카메라로 보기</CtaButton>
            </CtaRow>
          ) : null}
          {choice !== null && !ready ? (
            <CtaRow>
              <CtaButton variant="secondary" onClick={continueWithoutCamera}>카메라 없이 계속하기</CtaButton>
            </CtaRow>
          ) : null}
        </div>
      ) : null}

      {record.light ? <canvas ref={light} width={1000} height={1000} className="report-reveal__light-source" aria-hidden="true" /> : null}
      {notice && ready ? <p className="report-reveal__notice" role="status">{notice}</p> : null}
      {enabled && ready ? (
        <button type="button" className="report-reveal__camera-off" onClick={() => setEnabled(false)}>카메라 끄기</button>
      ) : null}
      {ready && navReady ? (
        <CtaRow>
          <CtaButton onClick={() => { stopCamera.current(); setEnabled(false); onAdvance(); }} disabled={locked}>
            기록 읽기
          </CtaButton>
        </CtaRow>
      ) : null}

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
