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

export function Stage({ children, className }: { children: ReactNode; className?: string }) {
  const [scale, setScale] = useState(() =>
    typeof window === 'undefined'
      ? 1
      : Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H),
  );

  useEffect(() => {
    const measure = () =>
      setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const style = useMemo(() => ({ '--stage-scale': scale }) as CSSProperties, [scale]);

  return (
    <StageScaleContext.Provider value={scale}>
      <div className="stage-viewport">
        <div className={className ? `figma-stage ${className}` : 'figma-stage'} style={style}>
          {children}
        </div>
      </div>
    </StageScaleContext.Provider>
  );
}
