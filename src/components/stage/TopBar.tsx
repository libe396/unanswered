import arrowLeft from '../../assets/icons/arrow-left.svg';
import './stage-ui.css';

/**
 * Figma `top` (1436:24218). Full stage width, 88px of air above the row and
 * 20px below, 120px side margins. Left is the way back to the board; right
 * names the room. There is no top navigation beyond these two.
 *
 * On the board itself there is nowhere to go back to, so `onBoard` is omitted
 * and the left side renders empty — the row keeps its height either way.
 */
export function TopBar({ room, onBoard }: { room?: string; onBoard?: () => void }) {
  return (
    <div className="stage-top" data-node-id="1436:24218">
      {onBoard ? (
        <button type="button" className="stage-top__board" onClick={onBoard}>
          <img src={arrowLeft} width={16} height={16} alt="" aria-hidden="true" />
          <span>BOARD</span>
        </button>
      ) : (
        <span />
      )}
      {room ? <p className="stage-top__room">{room}</p> : <span />}
    </div>
  );
}
