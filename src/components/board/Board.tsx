import { type CSSProperties } from 'react';
import {
  BOARD_META,
  BOARD_ORDER,
  lockHint,
  stateWord,
  type BoardKey,
  type BoardState,
} from '../../lib/board';
import arrowRight from '../../assets/icons/arrow-right.svg';
import lockIcon from '../../assets/icons/lock.svg';
import './Board.css';

/**
 * The investigation board (Figma 1336:162), drawn once and shown at three
 * zooms. It is the same board throughout — that is the whole point of the
 * entry sequence, where the camera pulls back from one card to the whole
 * wall without ever cutting.
 *
 * Everything below is in the board's own 2080×1240 coordinates, exactly as
 * Figma draws them at the hub. A zoom is a translate-then-scale of that one
 * plane, so a card never moves relative to its pin or its connection line.
 */
export interface BoardZoom {
  scale: number;
  x: number;
  y: number;
}

export const BOARD_ZOOM = {
  /** M0 — pulled in on the subject, who sits dead centre of the stage. */
  landing: { scale: 1.7399, x: -850, y: -352 },
  /** E2 — closer still, seen through the opening doors. */
  arrival: { scale: 2.2, x: -1328, y: -582 },
  /** M3-C — the whole board, with ±80px of slack for the parallax. */
  hub: { scale: 1, x: -80, y: -80 },
} satisfies Record<string, BoardZoom>;

/** Each card's seat on the board, straight out of Figma. */
interface CardSeat {
  /** The rotated card's bounding box — the flex wrapper Figma generates. */
  left: number;
  top: number;
  boxW: number;
  boxH: number;
  /** The card itself, before rotation. */
  w: number;
  h: number;
  rotate: number;
  /** The two label lines under the card. */
  labelX: number;
  labelY: number;
  /** The pin that holds the card to the board, and anchors its line. */
  pinX: number;
  pinY: number;
}

const SEATS: Record<BoardKey, CardSeat> = {
  light: { left: 268.22, top: 276, boxW: 411.227, boxH: 245.626, w: 400, h: 225, rotate: 3, labelX: 280, labelY: 517, pinX: 475, pinY: 279 },
  sound: { left: 1410, top: 252.74, boxW: 387.237, boxH: 227.131, w: 380, h: 214, rotate: -2, labelX: 1410, labelY: 496, pinX: 1595, pinY: 269 },
  memory: { left: 1363.82, top: 658, boxW: 426.034, boxH: 246.913, w: 420, h: 236, rotate: 1.5, labelX: 1370, labelY: 910, pinX: 1575, pinY: 661 },
  sentence: { left: 270, top: 668.05, boxW: 385.472, boxH: 223.874, w: 380, h: 214, rotate: -1.5, labelX: 270, labelY: 908, pinX: 455, pinY: 681 },
  report: { left: 910, top: 850, boxW: 260, boxH: 146, w: 260, h: 146, rotate: 0, labelX: 1190, labelY: 952, pinX: 1035, pinY: 845 },
};

/** The subject, and where the lines meet. */
const SUBJECT = { x: 890, y: 316, w: 300, h: 392 };
const CENTRE = { x: 1040, y: 316 };
/** Where REPORT's line leaves the subject block — below its two text lines. */
const CENTRE_BELOW = { x: 1040, y: 780 };

const ROOM_RENDER: Record<BoardKey, string> = {
  light: 'assets/rooms/light.webp',
  sound: 'assets/rooms/sound.webp',
  memory: 'assets/rooms/memory.webp',
  sentence: 'assets/rooms/sentence.webp',
  report: 'assets/rooms/report.webp',
};

/** Vite serves the exhibition under /unanswered/, so every public path is built from the base. */
function asset(path: string) {
  return `${import.meta.env.BASE_URL}${path}`;
}

function pinCentre(key: BoardKey) {
  return { x: SEATS[key].pinX + 5, y: SEATS[key].pinY + 5 };
}

export interface BoardProps {
  zoom: BoardZoom;
  states: Record<BoardKey, BoardState>;
  /**
   * A fixed parallax offset, in board pixels. Leave it out on the hub: there
   * the drift is written straight onto the parent as `--board-px/-py` by
   * useBoardPointer, and the board inherits it without re-rendering.
   */
  parallax?: { x: number; y: number };
  /** Which card the cursor is on, if any. */
  hovered?: BoardKey | null;
  onHover?: (key: BoardKey | null) => void;
  onEnter?: (key: BoardKey) => void;
  /**
   * The card currently being written to, during the A1–A3 collection beat.
   * Its line draws itself in and the render comes up to full brightness.
   */
  collecting?: BoardKey | null;
  collected?: readonly BoardKey[];
  /**
   * The one-line record under a card — A3's `new record caption`, and the
   * same line A5 shows when the cursor rests on a room already recorded.
   */
  caption?: { key: BoardKey; text: string } | null;
  /** False on M0 and E2, where the board is scenery rather than a control. */
  interactive?: boolean;
  /**
   * The board as M0, M0-R and E2 draw it: the subject and the room cards,
   * nothing else. Figma hides the connection lines, the pins, every label and
   * the subject's name on those three frames — they only appear once the
   * board is something to read rather than something being approached. They
   * fade in when this turns false, which E2 does as it pulls back.
   */
  bare?: boolean;
  /**
   * Ease between zooms over this many ms instead of cutting. E2 uses it for
   * the one move the whole entry sequence is built around: 2.2× back to 1×.
   */
  zoomMs?: number;
  reducedMotion?: boolean | null;
}

export function Board({
  zoom,
  states,
  parallax,
  hovered = null,
  onHover,
  onEnter,
  collecting = null,
  collected = [],
  caption = null,
  interactive = true,
  bare = false,
  zoomMs = 0,
  reducedMotion = false,
}: BoardProps) {
  const style = {
    '--board-scale': zoom.scale,
    '--board-x': `${zoom.x}px`,
    '--board-y': `${zoom.y}px`,
    ...(parallax ? { '--board-px': `${parallax.x}px`, '--board-py': `${parallax.y}px` } : {}),
    transition: zoomMs > 0 ? `transform ${zoomMs}ms cubic-bezier(0.65, 0, 0.35, 1)` : undefined,
  } as CSSProperties;

  const done = BOARD_ORDER.filter((key) => states[key] === 'recorded').length;

  return (
    <div className={`board${bare ? ' is-bare' : ''}`} style={style} data-node-id="1336:162">
      <div className="board__texture" style={{ backgroundImage: `url(${asset('assets/board/texture.webp')})` }} />

      <svg className="board__connections" viewBox="0 0 2080 1240" aria-hidden="true">
        {BOARD_ORDER.map((key) => {
          const from = key === 'report' ? CENTRE_BELOW : CENTRE;
          const to = pinCentre(key);
          const state = states[key];
          const drawing = collecting === key;
          return (
            <line
              key={key}
              className={`board__line board__line--${state}${drawing ? ' is-drawing' : ''}${reducedMotion ? ' is-still' : ''}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
            />
          );
        })}
      </svg>

      <div className="board__subject" style={{ left: SUBJECT.x, top: SUBJECT.y, width: SUBJECT.w, height: SUBJECT.h }}>
        <img src={asset('assets/board/subject.webp')} alt="" aria-hidden="true" />
      </div>
      <p className="board__subject-tag" style={{ left: SUBJECT.x, top: 724 }}>
        UNIDENTIFIED SUBJECT
      </p>
      <p className="board__subject-name" style={{ left: SUBJECT.x, top: 746 }}>
        이름 · 확인되지 않음
      </p>
      <span className="board__pin board__pin--centre" style={{ left: CENTRE.x - 6, top: CENTRE.y - 6 }} />

      {BOARD_ORDER.map((key) => {
        const seat = SEATS[key];
        const meta = BOARD_META[key];
        const state = states[key];
        const isCollected = collected.includes(key);
        const isCollecting = collecting === key;
        const open = state !== 'locked';
        return (
          <div key={key} className="board__slot">
            <div
              className={[
                'board__card-box',
                `is-${state}`,
                hovered === key ? 'is-hovered' : '',
                isCollecting ? 'is-collecting' : '',
                isCollected ? 'is-collected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ left: seat.left, top: seat.top, width: seat.boxW, height: seat.boxH }}
            >
              {interactive && open ? (
                <button
                  type="button"
                  className="board__card"
                  style={{ width: seat.w, height: seat.h, transform: `rotate(${seat.rotate}deg)` }}
                  onClick={() => onEnter?.(key)}
                  onMouseEnter={() => onHover?.(key)}
                  onMouseLeave={() => onHover?.(null)}
                  onFocus={() => onHover?.(key)}
                  onBlur={() => onHover?.(null)}
                  aria-label={`ROOM ${meta.no} · ${meta.latin} — ${meta.cardName}`}
                >
                  <CardFace seat={seat} keyName={key} state={state} />
                </button>
              ) : (
                <div
                  className="board__card board__card--static"
                  style={{ width: seat.w, height: seat.h, transform: `rotate(${seat.rotate}deg)` }}
                >
                  <CardFace seat={seat} keyName={key} state={state} />
                </div>
              )}
            </div>

            <p className={`board__card-label is-${state}`} style={{ left: seat.labelX, top: seat.labelY }}>
              {`ROOM ${meta.no} · ${meta.latin}`}
            </p>
            <p className={`board__card-sub is-${state}`} style={{ left: seat.labelX, top: seat.labelY + 20 }}>
              {`${meta.cardName} · ${stateWord(state)}`}
            </p>
            {caption && caption.key === key ? (
              <p className="board__card-caption" style={{ left: seat.labelX, top: seat.labelY + 42 }}>
                {caption.text}
              </p>
            ) : null}
            <span className={`board__pin is-${state}`} style={{ left: seat.pinX, top: seat.pinY }} />
          </div>
        );
      })}

      {interactive && hovered && states[hovered] !== 'locked' ? (
        <Tooltip keyName={hovered} done={done} total={BOARD_ORDER.length} />
      ) : null}
    </div>
  );
}

function CardFace({ seat, keyName, state }: { seat: CardSeat; keyName: BoardKey; state: BoardState }) {
  const meta = BOARD_META[keyName];
  return (
    <>
      <img className="board__render" src={asset(ROOM_RENDER[keyName])} alt="" aria-hidden="true" />
      {/* The render's own bottom fade, so the state word is readable without a box. */}
      <span className="board__fade" style={{ top: seat.h - 71 }} />
      {state === 'locked' ? (
        <>
          <span className="board__scrim" />
          <img className="board__lock" src={lockIcon} width={24} height={24} alt="" aria-hidden="true" />
          <p className="board__lock-hint">{lockHint(keyName)}</p>
        </>
      ) : null}
      <p className={`board__state is-${state}`}>
        {state === 'recorded' ? 'RECORDED' : state === 'next' ? 'ENTER' : 'LOCKED'}
      </p>
      <span className="sr-only">{meta.cardName}</span>
    </>
  );
}

function Tooltip({ keyName, done, total }: { keyName: BoardKey; done: number; total: number }) {
  const meta = BOARD_META[keyName];
  const seat = SEATS[keyName];
  return (
    <div
      className="board__tooltip"
      style={{ left: seat.left - 8, top: seat.top + 9 }}
      data-node-id="1336:250"
    >
      <div className="board__tooltip-head">
        <p>{`ROOM ${meta.no} · ${meta.archive}`}</p>
        <img src={arrowRight} width={16} height={16} alt="" aria-hidden="true" />
      </div>
      <div className="board__tooltip-body">
        <p>{meta.invitation[0]}</p>
        <p>{meta.invitation[1]}</p>
      </div>
      <div className="board__locator">
        {BOARD_ORDER.map((key) => (
          <span
            key={key}
            className={`board__locator-bar${key === keyName ? ' is-current' : ''}${
              BOARD_ORDER.indexOf(key) < BOARD_ORDER.indexOf(keyName) ? ' is-done' : ''
            }`}
          />
        ))}
        <p className="board__locator-count">{`${String(done + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`}</p>
      </div>
    </div>
  );
}
