import type { ReactNode } from 'react';
import arrowRight from '../../assets/icons/arrow-right.svg';
import './stage-ui.css';

/**
 * Every call to action in the exhibition is this box, and it always sits in the
 * same seat: right edge at x1800, row centre at y929.5 (see `.stage-cta-row`).
 *
 * Two variants, from Figma:
 *   primary   — accent border, accent at 14%, arrow on the right (1340:239)
 *   secondary — translucent face, neutral border, no arrow
 * and a disabled state that drops to `border/default` with tertiary text
 * (1386:178), which is how a room reads before the visitor has chosen enough.
 *
 * Where both appear, the order is [secondary][primary]: the quieter way out
 * first, the way on last and closest to the corner.
 */
export function CtaButton({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      className={`stage-cta stage-cta--${variant}`}
      onClick={onClick}
      disabled={disabled}
      data-node-id="1340:239"
    >
      <span className="stage-cta__label">{children}</span>
      {variant === 'primary' ? (
        <img
          className="stage-cta__arrow"
          src={arrowRight}
          width={16}
          height={16}
          alt=""
          aria-hidden="true"
        />
      ) : null}
    </button>
  );
}

/** The fixed corner seat. Pass the buttons in reading order. */
export function CtaRow({ children }: { children: ReactNode }) {
  return <div className="stage-cta-row">{children}</div>;
}

/**
 * The left-hand counterpart of the CTA row — `1 / 8 들어 본 소리`, the
 * `남겨둔 흔적` chip, `3 / 5 고른 카드`. Same vertical centre line as the CTA,
 * so the two read as one row across the bottom of the screen.
 */
export function StageStatus({ children }: { children: ReactNode }) {
  return <div className="stage-status">{children}</div>;
}
