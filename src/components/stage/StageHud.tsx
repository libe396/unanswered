import logo from '../../assets/logo-wordmark.svg';
import './stage-ui.css';

/**
 * Figma `HUD` — the bar every screen carries at x120 y1012, 1680 wide, 24 tall.
 * Five fixed seats, measured from the bar's own left edge: the logo at 0, the
 * fiction notice at 180, SOUND at 1240 with its state at 1306, RECORD at 1440
 * with the record number at 1530.
 *
 * Clicking the logo opens the logo menu (M3-M); the rest is a readout.
 */
const FICTION_NOTICE = '이 전시는 픽션입니다. 고른 것과 고르지 못한 것이 함께 기록됩니다.';

export function StageHud({
  soundOn = true,
  recordId,
  onLogoClick,
}: {
  soundOn?: boolean;
  /** The visitor's record number, e.g. `RPT-IWEQT`. Dotted before one is issued. */
  recordId?: string | null;
  onLogoClick?: () => void;
}) {
  return (
    <div className="stage-hud" data-node-id="1386:187">
      <button
        type="button"
        className="stage-hud__logo"
        onClick={onLogoClick}
        disabled={!onLogoClick}
        aria-label="UNANSWERED"
      >
        <img src={logo} width={63.356} height={16} alt="" aria-hidden="true" />
      </button>
      <p className="stage-hud__notice">{FICTION_NOTICE}</p>
      <p className="stage-hud__key stage-hud__key--sound">SOUND</p>
      <p className="stage-hud__value stage-hud__value--sound">{soundOn ? 'ON' : 'OFF'}</p>
      <p className="stage-hud__key stage-hud__key--record">RECORD</p>
      <p className="stage-hud__value stage-hud__value--record">{recordId ?? 'RPT-·····'}</p>
    </div>
  );
}
