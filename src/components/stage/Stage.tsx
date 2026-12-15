import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import './Stage.css';

/**
 * The Figma Main section is drawn at 1920×1080 and nothing in it is fluid, so
 * the rebuilt screens are laid out at those exact pixels and the whole stage is
 * then scaled to the viewport — aspect ratio kept, the short side deciding the
 * factor, `--bg-canvas` filling the letterbox. A 2240×1260 booth iMac (the
 * screen this exhibition is checked on) lands on 1.166×; a 1440×900 laptop on
 * 0.75×. Desktop only: there is no mobile layout, by design.
 *
 * When the window is not 16:9 the letterbox is filled rather than left bare
 * (2026-12-15): the stage's own edges fade out on the letterboxed axis, and a
 * scene drawn over a room render passes it as `backdrop`, laid behind the
 * stage blurred and dimmed so the room carries on into the margin. The layout
 * itself does not reflow; at exactly 16:9 (the booth iMac) neither is drawn.
 *
 * Mounted per screen rather than once around the whole app, because screens
 * that have not been rebuilt yet are still fluid and must not be trapped in a
 * fixed 1920 box. Once the last one is rebuilt this can be hoisted to
 * SceneController and the per-screen wrappers dropped.
 */
export const STAGE_W = 1920;
export const STAGE_H = 1080;

const StageScaleContext = createContext(1);

/**
 * The factor the stage is currently scaled by. Anything that has to turn a
 * viewport coordinate into a stage coordinate — cursor parallax, the spotlight
 * that follows the pointer, a drag on the memory room — divides by this.
 */
export function useStageScale() {
  return useContext(StageScaleContext);
}

export function Stage({
  children,
  className,
  backdrop,
}: {
  children: ReactNode;
  className?: string;
  /** A room render to carry on, blurred, into the letterbox. */
  backdrop?: string;
}) {
  const [viewport, setViewport] = useState(() =>
    typeof window === 'undefined'
      ? { w: STAGE_W, h: STAGE_H }
      : { w: window.innerWidth, h: window.innerHeight },
  );

  useEffect(() => {
    const measure = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const scale = Math.min(viewport.w / STAGE_W, viewport.h / STAGE_H);
  // Which axis has a letterbox, if any. Under 2 screen px of margin is a
  // rounding difference, not a letterbox.
  const marginX = viewport.w - STAGE_W * scale;
  const marginY = viewport.h - STAGE_H * scale;
  const letterbox = marginX >= 2 ? 'x' : marginY >= 2 ? 'y' : null;

  const style = useMemo(() => ({ '--stage-scale': scale }) as CSSProperties, [scale]);
  const stageClass = ['figma-stage', letterbox && `figma-stage--fade-${letterbox}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <StageScaleContext.Provider value={scale}>
      <div className="stage-viewport">
        {backdrop && letterbox ? (
          <div
            className="stage-viewport__backdrop"
            style={{ backgroundImage: `url("${backdrop}")` }}
            aria-hidden="true"
          />
        ) : null}
        <div className={stageClass} style={style}>
          {children}
        </div>
      </div>
    </StageScaleContext.Provider>
  );
}
