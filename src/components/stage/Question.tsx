import './stage-ui.css';

/**
 * Figma `question` (1390:23425), seated at x120 y164 on every screen that asks
 * something — the eye finds the question in the same place in every room.
 *
 * Readability comes from the soft radial shade behind it (`.stage-question`'s
 * ::before) and the text shadow, never from a black box: §5 of the rebuild
 * spec rules those out.
 */
export function Question({
  archive,
  room,
  question,
  note,
}: {
  /** The room's Latin label, e.g. `SOUND ARCHIVE`. Set in Geist Mono. */
  archive: string;
  /** The room's Korean name, e.g. `소리의 흔적`. */
  room: string;
  question: string;
  /** The single line of guidance. There are no subtitles and no skip link. */
  note?: string;
}) {
  return (
    <div className="stage-question" data-node-id="1390:23425">
      <div className="stage-question__eyebrow">
        <span className="stage-question__archive">{archive}</span>
        <span className="stage-question__divider">|</span>
        <span className="stage-question__room">{room}</span>
      </div>
      <div className="stage-question__body">
        <p className="stage-question__ask">{question}</p>
        {note ? <p className="stage-question__note">{note}</p> : null}
      </div>
    </div>
  );
}
