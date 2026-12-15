import { useChoiceReplay } from '../hooks/useChoiceReplay';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { MEMORY_MIN_OBJECT_SELECTION, MEMORY_ROOM_OBJECTS, SKETCH_COLORS } from '../data/content';
import { useExperienceStore } from '../store/experienceStore';
import { computeEmptyAreaRatio, drawStrokes } from '../lib/memorySketch';
import { logSceneTracking, useSceneTracking } from '../hooks/useSceneTracking';
import { detectMemoryPatterns } from '../lib/memoryPatterns';
import { playClueRecordedSignature } from '../lib/postElevatorAudio';
import {
  MEMORY_TRACKING_GROUPS,
  OBJECT_GROUP,
  SKETCH_GROUP,
  selectRoomVariant,
  summarizeMemory,
} from '../lib/memoryTracking';
import { MEMORY_THRESHOLDS } from '../lib/memoryThresholds';
import { motion, useReducedMotion } from 'framer-motion';
import { BOARD_META, roomTitle } from '../lib/board';
import {
  Stage,
  StageHud,
  TopBar,
  Question,
  CtaButton,
  CtaRow,
  StageStatus,
  enter,
  enterTransition,
} from '../components/stage';
import { MemoryRoom } from '../components/MemoryRoom';
import { ROOM_WIDTH, ROOM_HEIGHT, ROOM_OBJECT_GEOMETRY } from '../data/memoryRoomGeometry';
import roomIllustrationUrl from '../assets/memory/room-final.webp';
import type { SceneBehaviorRecord, Stroke, StrokePoint } from '../types';
import './MemorySketchScene.css';

const CANVAS_WIDTH = ROOM_WIDTH;
const CANVAS_HEIGHT = ROOM_HEIGHT;
const BRUSH_WIDTHS = [{ label: '가늘게', width: 2 }, { label: '보통', width: 4 }, { label: '굵게', width: 7 }];
/** Figma 1408:243: the three thickness marks are 1.5, 3 and 5px tall. */
const WIDTH_BARS = [1.5, 3, 5];

const META = BOARD_META.memory;
const ROOM_LABEL = roomTitle('memory');

/**
 * Figma seats the window's marker lower than the geometry's default
 * (1417:176, centre 648.8,218.2 on the stage), clear of the top bar. In room
 * units, at 1672 → 1920.
 */
const MARKER_SEATS: Partial<Record<string, [number, number]>> = { window: [565, 190] };
/** The room is drawn at 1672 wide and shown at 1920. */
const ROOM_TO_STAGE = 1920 / ROOM_WIDTH;

/** The only implement the Zone offers. Named so the record has something to
 *  say when a second one is added, rather than a field that means nothing. */
const TOOL = 'brush';

type Phase = 'room' | 'drawingChoice' | 'drawing';

/**
 * How the Zone reads its own record back, in development.
 *
 * Named values rather than raw events, for the same reason as SOUND's: what is
 * worth checking is a figure against something that just happened — on the
 * canvas, or in the Room. The strokes, the object selections and the events
 * are still underneath, as the thing every figure above them can be checked
 * against.
 */
function readMemoryTracking(record: SceneBehaviorRecord) {
  const summary = summarizeMemory(record);
  return {
    events: record.events,
    strokes: summary.strokes,
    survivingStrokes: summary.survivingStrokes,

    // Object exploration
    hasObjectViewData: summary.hasObjectViewData,
    objectViewPath: summary.objectViewPath,
    dwellByObject: summary.dwellByObject,
    viewCountByObject: summary.viewCountByObject,
    revisitCountByObject: summary.revisitCountByObject,
    firstViewedObject: summary.firstViewedObject,
    mostViewedObject: summary.mostViewedObject,

    // Object selection
    firstSelectedObject: summary.firstSelectedObject,
    finalSelectedObjects: summary.finalSelectedObjects,
    objectSelectionPath: summary.objectSelectionPath,
    objectSelectionChangeCount: summary.objectSelectionChangeCount,
    deselectionCount: summary.deselectionCount,
    objectReturns: summary.objectReturns,
    firstValidObjectSet: summary.firstValidObjectSet,

    // Drawing status + timing
    drawingEntered: summary.drawingEntered,
    drawingUsed: summary.drawingUsed,
    msToFirstStroke: summary.msToFirstStroke,
    msToFirstCanvasTouch: summary.msToFirstCanvasTouch,
    totalDrawingMs: summary.totalDrawingMs,
    activeDrawingMs: summary.activeDrawingMs,
    pauses: summary.pauses,
    totalPauseMs: summary.totalPauseMs,
    longestPauseMs: summary.longestPauseMs,
    msFromLastStrokeToCommit: summary.msFromLastStrokeToCommit,
    postDrawingMs: summary.postDrawingMs,

    strokeCount: summary.strokeCount,
    survivingStrokeCount: summary.survivingStrokeCount,
    discardedStrokeCount: summary.discardedStrokeCount,
    trivialStrokeCount: summary.trivialStrokeCount,
    totalPointCount: summary.totalPointCount,
    totalRawPointCount: summary.totalRawPointCount,
    totalStrokeLength: summary.totalStrokeLength,
    undoCount: summary.undoCount,
    clearCount: summary.clearCount,
    eraseCount: summary.eraseCount,
    toolChangeCount: summary.toolChangeCount,
    colorChangeCount: summary.colorChangeCount,

    boundingBox: summary.boundingBox,
    canvasCoverageRatio: summary.canvasCoverageRatio,
    boundingBoxAreaRatio: summary.boundingBoxAreaRatio,
    centerOfDrawing: summary.centerOfDrawing,
    quadrantDistribution: summary.quadrantDistribution,
    edgeVsCenterDistribution: summary.edgeVsCenterDistribution,

    removedStrokeCount: summary.removedStrokeCount,
    eraseReturns: summary.eraseReturns,
    eraseReturnCount: summary.eraseReturnCount,
    redrawnAreaCount: summary.redrawnAreaCount,
    strokesAfterClearCount: summary.strokesAfterClearCount,

    patterns: detectMemoryPatterns(summary),
    thresholds: MEMORY_THRESHOLDS,
    summary,
  };
}

export function MemorySketchScene() {
  const storedMemorySketch = useExperienceStore((s) => s.memorySketch);
  const setMemorySketch = useExperienceStore((s) => s.setMemorySketch);
  const completeScene = useExperienceStore((s) => s.completeScene);
  const returnToBoard = useExperienceStore((s) => s.returnToBoard);
  const reportId = useExperienceStore((s) => s.investigator?.reportId ?? null);
  const reduced = useReducedMotion();
  const tracking = useSceneTracking('memorySketch', MEMORY_TRACKING_GROUPS, {
    debugView: readMemoryTracking,
  });

  const [phase, setPhase] = useState<Phase>('room');
  const finishReplay = useChoiceReplay('memorySketch', phase, phase === 'room' || phase === 'drawingChoice', '.memory-sketch-scene');
  // Seeded from any answer this visit already saved — finishMemory() below
  // always writes whatever these hold, so without this, Back navigation
  // followed by skipping (or finishing without redrawing) would silently
  // overwrite a real earlier answer with an empty one. A first-ever visit has
  // no prior `memorySketch`, so these fall back to empty exactly as before.
  const [selectedObjects, setSelectedObjects] = useState<string[]>(() => storedMemorySketch.selectedObjects);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>(() => storedMemorySketch.strokes);
  const [activeColor, setActiveColor] = useState(SKETCH_COLORS[0]);
  const [activeWidth, setActiveWidth] = useState(2);
  const [showEmptyConfirm, setShowEmptyConfirm] = useState(false);
  const drawingRef = useRef<Stroke | null>(null);
  const lastInputRef = useRef(Date.now());
  // Marks are numbered in the order they were begun. Sequential rather than
  // random because these ids are read by a person, in a console, next to a
  // canvas they have just drawn on.
  const strokeSeqRef = useRef(storedMemorySketch.strokes.reduce((max, stroke) => Math.max(max, Number(stroke.id?.replace('STROKE_', '')) || 0), 0));

  function redraw(currentStroke?: Stroke | null) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const strokesToDraw = currentStroke ? [...strokes, currentStroke] : strokes;
    // Smooth only this preview. Stored coordinates and tracking timestamps stay raw.
    drawStrokes(context, [], canvas.width, canvas.height);
    for (const stroke of strokesToDraw) {
      if (stroke.points.length < 2) continue;
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.width * CANVAS_WIDTH / 1200;
      context.beginPath();
      context.moveTo(stroke.points[0].x * canvas.width, stroke.points[0].y * canvas.height);
      for (let i = 1; i < stroke.points.length - 1; i += 1) {
        const point = stroke.points[i];
        const next = stroke.points[i + 1];
        context.quadraticCurveTo(point.x * canvas.width, point.y * canvas.height,
          (point.x + next.x) / 2 * canvas.width, (point.y + next.y) / 2 * canvas.height);
      }
      const end = stroke.points[stroke.points.length - 1];
      context.lineTo(end.x * canvas.width, end.y * canvas.height);
      context.stroke();
    }
  }

  useEffect(() => {
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, phase]);

  /*
    Marks the Room's own question as in front of the visitor. Idempotent —
    openGroup ignores a repeat call — so re-running under StrictMode is safe.
  */
  useEffect(() => {
    if (phase !== 'room') return;
    tracking.openGroup(OBJECT_GROUP);
  }, [phase, tracking]);

  /*
    Submitting the optional Drawing step is possible the instant its canvas
    appears — there is no minimum mark, just as v1 never required one — so
    the group opens and the Zone's proceed control is marked ready in the
    same beat. Both calls are recorded once however often this runs, which
    is what makes it safe under StrictMode's double-invoked effects.
  */
  useEffect(() => {
    if (phase !== 'drawing') return;
    tracking.openGroup(SKETCH_GROUP);
    tracking.advanceReady();
  }, [phase, tracking]);

  useEffect(() => {
    setMemorySketch({ ...useExperienceStore.getState().memorySketch, selectedObjects, strokes,
      drawingUsed: strokes.length > 0, selectedColors: [...new Set(strokes.map((stroke) => stroke.color))],
      emptyAreaRatio: computeEmptyAreaRatio(strokes), lastInputAt: lastInputRef.current });
  }, [selectedObjects, strokes, setMemorySketch]);

  function selectWidth(width: number) {
    if (width === activeWidth) return;
    setActiveWidth(width);
    tracking.toolChange(SKETCH_GROUP, { tool: `${TOOL}:${width}`, color: activeColor });
  }

  function toggleObject(id: string) {
    /*
      Computed from the rendered value rather than inside a functional
      updater. The result is the same — the object goes in or out — but
      React invokes updaters twice under StrictMode, and the tracker has to
      be told which happened, which cannot be worked out from inside a call
      that may run again. Exactly LightArchiveScene's toggleKeyword.
    */
    const isSelected = selectedObjects.includes(id);
    if (isSelected) {
      setSelectedObjects(selectedObjects.filter((objectId) => objectId !== id));
      tracking.deselect(OBJECT_GROUP, id);
    } else {
      setSelectedObjects([...selectedObjects, id]);
      tracking.select(OBJECT_GROUP, id);
    }
  }

  function proceedFromRoom() {
    finishReplay();
    tracking.commit(OBJECT_GROUP);
    setPhase('drawingChoice');
  }

  function pointFromEvent(event: PointerEvent<HTMLCanvasElement>): StrokePoint {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;
    return { x: x / canvas.width, y: y / canvas.height };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
    strokeSeqRef.current += 1;
    const id = `STROKE_${String(strokeSeqRef.current).padStart(2, '0')}`;
    drawingRef.current = { id, points: [point], color: activeColor, width: activeWidth };
    lastInputRef.current = Date.now();
    tracking.strokeStart(SKETCH_GROUP, id, point, {
      tool: `${TOOL}:${activeWidth}`,
      color: activeColor,
      // Carried through so a record made with a finger is never compared with
      // one made with a mouse as though the two reported movement alike.
      pointerType: event.pointerType,
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const current = drawingRef.current;
    if (!current) return;
    const point = pointFromEvent(event);
    current.points.push(point);
    lastInputRef.current = Date.now();
    tracking.strokePoint(SKETCH_GROUP, point);
    redraw(current);
  }

  function handlePointerUp() {
    const current = drawingRef.current;
    drawingRef.current = null;
    if (!current) return;
    // The canvas's own rule, unchanged: a press that never moved is not a mark.
    // It is still recorded — reaching for the canvas and pulling back is a
    // thing that happened — but as a stroke that never landed.
    const discarded = current.points.length < 2;
    tracking.strokeEnd(SKETCH_GROUP, { discarded, reason: 'pointerUp' });
    if (discarded) return;
    setStrokes((prev) => [...prev, current]);
  }

  function handleUndo() {
    /*
      Computed from the rendered value rather than inside a functional updater.
      The result is the same — the last mark goes — but React invokes updaters
      twice under StrictMode, and the tracker has to be told which mark was
      removed, which cannot be worked out from inside a call that may run again.
    */
    const removed = strokes[strokes.length - 1];
    if (!removed) return;
    setStrokes(strokes.slice(0, -1));
    lastInputRef.current = Date.now();
    if (removed.id) tracking.removeStrokes(SKETCH_GROUP, [removed.id], 'undo');
  }

  function handleClear() {
    const ids = strokes.map((stroke) => stroke.id).filter((id): id is string => Boolean(id));
    setStrokes([]);
    lastInputRef.current = Date.now();
    tracking.removeStrokes(SKETCH_GROUP, ids, 'clear');
  }

  function selectColor(color: string) {
    // Pressing the colour already held is not a change, and recording it as one
    // would turn a visitor confirming their choice into one switching about.
    if (color === activeColor) return;
    setActiveColor(color);
    tracking.toolChange(SKETCH_GROUP, { tool: `${TOOL}:${activeWidth}`, color });
  }

  /**
   * Closes a mark still being drawn.
   *
   * Held in a ref so the unmount cleanup reaches the current one rather than
   * the closure it was created in. The mark never reaches the canvas — the
   * pointer never came up, so nothing was added to `strokes` — but it did
   * happen, and the record says so rather than losing the last thing the
   * visitor was doing when they left.
   */
  const finalizeRef = useRef<() => void>(() => {});
  finalizeRef.current = () => {
    if (!drawingRef.current) return;
    drawingRef.current = null;
    tracking.strokeEnd(SKETCH_GROUP, { discarded: true, reason: 'sceneExit' });
  };

  useEffect(
    () => () => {
      finalizeRef.current();
      tracking.save();
    },
    [tracking],
  );

  /**
   * The Zone's one finishing move, reached from either branch of STEP 3.
   *
   * Skipping Drawing never opens the 'sketch' group at all — `commit` is
   * still called on it, so the record always has a committedAt for the
   * question, but with no `openedAt` the summary reads this visit as never
   * having entered Drawing at all, distinct from having entered it and drawn
   * nothing. That distinction is `drawingEntered` in memoryTracking.ts.
   */
  function finishMemory() {
    finishReplay();
    finalizeRef.current();
    setMemorySketch({
      strokes,
      emptyAreaRatio: computeEmptyAreaRatio(strokes),
      lastInputAt: lastInputRef.current,
      roomVariant: selectRoomVariant(),
      selectedObjects,
      drawingUsed: strokes.length > 0,
      selectedColors: [...new Set(strokes.map((stroke) => stroke.color))],
    });
    tracking.commit(SKETCH_GROUP);
    logSceneTracking('memorySketch', tracking, readMemoryTracking);
    playClueRecordedSignature();
    completeScene('memorySketch');
  }

  function handleSkipDrawing() {
    lastInputRef.current = Date.now();
    finishMemory();
  }

  function handleConfirm() {
    if (strokes.length === 0) {
      setShowEmptyConfirm(true);
      return;
    }
    finishMemory();
  }


  const isRoom = phase === 'room';
  const isDrawing = phase === 'drawing';
  const fade = enter(reduced);

  return (
    <Stage
      className={`memory-sketch-scene memory-sketch-scene--${phase}`}
      backdrop={roomIllustrationUrl}
    >
      {/* ── room sketch (1417:163) ────────────────────────────────────────────
          The room fills the stage; the stroke canvas is laid over the same box
          so the two rects stay identical by construction. Stroke points stay
          normalized to 0–1, so the record is unchanged by the larger room. */}
      <div className="memory-sketch-scene__surface">
        <MemoryRoom
          showAvailableObjects
          selectedIds={selectedObjects}
          interactive={isRoom}
          onSelectToggle={toggleObject}
          onViewStart={(id) => tracking.viewStart(OBJECT_GROUP, id)}
          onViewEnd={(id) => tracking.viewEnd(OBJECT_GROUP, id)}
        />
        {/* Figma 1417:174 "ink (screen · 선이 채움 위로)": the same drawing
            screened over the fills, which lifts the pencil lines through the
            colour and brightens the room to the design's grey. */}
        <img className="memory-sketch-scene__ink" src={roomIllustrationUrl} alt="" aria-hidden="true" />
        {/* Markers (1417:175) sit above the screened ink, so they are drawn
            here on the stage rather than inside the room's SVG. */}
        {selectedObjects.map((id, index) => {
          const object = ROOM_OBJECT_GEOMETRY.find((item) => item.id === id);
          if (!object) return null;
          const [x, y] = MARKER_SEATS[id] ?? object.marker;
          return (
            <span
              key={id}
              className="memory-sketch-scene__marker"
              style={{ left: x * ROOM_TO_STAGE, top: y * ROOM_TO_STAGE }}
              aria-hidden="true"
            >
              {String(index + 1).padStart(2, '0')}
            </span>
          );
        })}
        {isDrawing || strokes.length > 0 ? (
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className={`memory-sketch-scene__canvas${isDrawing ? '' : ' memory-sketch-scene__canvas--preview'}`}
            aria-label="방 위에 흔적 덧그리기"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        ) : null}
      </div>

      <div className="memory-sketch-scene__top-fade" aria-hidden="true" />
      <div className="memory-sketch-scene__bottom-fade" aria-hidden="true" />

      <motion.div
        key={isDrawing ? 'draw' : 'room'}
        variants={fade}
        initial="initial"
        animate="animate"
        transition={enterTransition(reduced)}
      >
        <Question
          archive={META.archive}
          room={META.korean}
          question={isDrawing ? '방 위에 마음껏 덧그려 주세요.' : '그 사람은 무엇을 두고 갔을까요?'}
          note={
            isDrawing
              ? '남기고 싶은 곳에 선 하나를 그려 주세요. 그냥 넘어가도 됩니다.'
              : `물건을 ${MEMORY_MIN_OBJECT_SELECTION}개 이상 눌러 주세요.`
          }
        />
      </motion.div>

      {isDrawing ? (
        <>
          {/* 1408:236 — the floating tool bar. */}
          <div className="memory-sketch-scene__tools" role="group" aria-label="드로잉 도구">
            <div className="memory-sketch-scene__colors" role="group" aria-label="선 색상">
              {SKETCH_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`memory-sketch-scene__color${activeColor === color ? ' is-active' : ''}`}
                  style={{ background: color }}
                  onClick={() => selectColor(color)}
                  aria-label={color}
                  aria-pressed={activeColor === color}
                />
              ))}
            </div>
            <span className="memory-sketch-scene__divider" aria-hidden="true" />
            <div className="memory-sketch-scene__widths" role="group" aria-label="선 굵기">
              {BRUSH_WIDTHS.map(({ label, width }, index) => (
                <button
                  key={width}
                  type="button"
                  className={`memory-sketch-scene__width${activeWidth === width ? ' is-active' : ''}`}
                  aria-pressed={activeWidth === width}
                  aria-label={label}
                  onClick={() => selectWidth(width)}
                >
                  <span style={{ height: WIDTH_BARS[index] }} />
                </button>
              ))}
            </div>
            <span className="memory-sketch-scene__divider" aria-hidden="true" />
            <button type="button" className="memory-sketch-scene__tool-text" onClick={handleUndo} disabled={!strokes.length}>
              되돌리기
            </button>
            <button type="button" className="memory-sketch-scene__tool-text" onClick={handleClear} disabled={!strokes.length}>
              전체 지우기
            </button>
          </div>
          <CtaRow>
            <CtaButton variant="secondary" onClick={handleSkipDrawing}>
              그리지 않고 남기기
            </CtaButton>
            <CtaButton onClick={handleConfirm}>이 흔적으로 남기기</CtaButton>
          </CtaRow>
        </>
      ) : (
        <>
          {/* 1408:199 — what has been left so far. In the room a chip can be
              pressed to put the object back. */}
          <StageStatus>
            <p className="memory-sketch-scene__collected-label">남겨둔 흔적</p>
            {selectedObjects.length ? (
              <ol className="memory-sketch-scene__chips">
                {selectedObjects.map((id, index) => {
                  const label = MEMORY_ROOM_OBJECTS.find((item) => item.id === id)?.label ?? id;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        className="memory-sketch-scene__chip"
                        onClick={() => toggleObject(id)}
                        disabled={!isRoom}
                        aria-label={`${label} 선택 해제`}
                      >
                        <span className="memory-sketch-scene__chip-no">{String(index + 1).padStart(2, '0')}</span>
                        <span>{label}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="memory-sketch-scene__chips-empty">고른 물건이 여기에 놓입니다.</p>
            )}
          </StageStatus>
          <CtaRow>
            <CtaButton
              disabled={selectedObjects.length < MEMORY_MIN_OBJECT_SELECTION}
              onClick={() => {
                // The room's question is answered here, then the visitor goes
                // straight on to the drawing — the step the design gives
                // "흔적 덧그리기" in place of the old in-between choice.
                proceedFromRoom();
                setPhase('drawing');
              }}
            >
              흔적 덧그리기
            </CtaButton>
          </CtaRow>
        </>
      )}

      {showEmptyConfirm ? (
        <div className="memory-sketch-scene__modal-veil">
          <div className="memory-sketch-scene__modal" role="dialog" aria-modal="true">
            <p className="memory-sketch-scene__modal-text">그리지 않고 넘어갈까요?</p>
            <div className="memory-sketch-scene__modal-actions">
              <CtaButton variant="secondary" onClick={() => setShowEmptyConfirm(false)}>
                돌아가기
              </CtaButton>
              <CtaButton onClick={finishMemory}>계속하기</CtaButton>
            </div>
          </div>
        </div>
      ) : null}

      <TopBar room={ROOM_LABEL} onBoard={returnToBoard} />
      <StageHud recordId={reportId} />
    </Stage>
  );
}
