import { useEffect, useRef } from 'react';
import arrowRight from '../../assets/icons/arrow-right.svg';
import arrowUpRight from '../../assets/icons/arrow-up-right.svg';
import rotateLeft from '../../assets/icons/rotate-left.svg';
import './LogoMenu.css';

/**
 * M3-M (Figma 1373:254) — what the HUD's logo opens.
 *
 * Anchored where Figma puts it: x120, bottom flush above the logo, sliding up
 * 240ms. Closes on Escape or on a click anywhere outside it.
 */
const BASE = import.meta.env.BASE_URL;

interface Item {
  ko: string;
  en: string;
  href?: string;
  external?: boolean;
  onSelect?: () => void;
  quiet?: boolean;
}

export function LogoMenu({ onClose, onReset }: { onClose: () => void; onReset: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    // Deferred to the next frame: the click that opened the menu is still
    // travelling, and would otherwise close it again immediately.
    const timer = window.setTimeout(() => window.addEventListener('pointerdown', onPointer), 0);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
      window.clearTimeout(timer);
    };
  }, [onClose]);

  const items: Item[] = [
    { ko: '전시 소개', en: 'ABOUT', href: `${BASE}catalog/#intro` },
    { ko: '웹도록', en: 'CATALOG', href: `${BASE}catalog/`, external: true },
    { ko: '만든 사람', en: 'CREDITS', href: `${BASE}catalog/#process` },
    { ko: '처음부터 다시', en: 'RESET', onSelect: onReset, quiet: true },
  ];

  return (
    <div className="logo-menu" ref={ref} role="menu" data-node-id="1373:254">
      <div className="logo-menu__head">
        <p>UNANSWERED ARCHIVE</p>
      </div>
      <span className="logo-menu__divider" />
      {items.map((item, index) => (
        <div key={item.en}>
          {item.quiet && index > 0 ? <span className="logo-menu__divider" /> : null}
          {item.href ? (
            <a
              className={`logo-menu__item${item.quiet ? ' is-quiet' : ''}`}
              href={item.href}
              target={item.external ? '_blank' : undefined}
              rel={item.external ? 'noreferrer' : undefined}
              role="menuitem"
            >
              <span className="logo-menu__label">
                <span className="logo-menu__ko">{item.ko}</span>
                <span className="logo-menu__en">{item.en}</span>
              </span>
              <img src={item.external ? arrowUpRight : arrowRight} width={16} height={16} alt="" aria-hidden="true" />
            </a>
          ) : (
            <button
              type="button"
              className={`logo-menu__item${item.quiet ? ' is-quiet' : ''}`}
              onClick={item.onSelect}
              role="menuitem"
            >
              <span className="logo-menu__label">
                <span className="logo-menu__ko">{item.ko}</span>
                <span className="logo-menu__en">{item.en}</span>
              </span>
              <img src={rotateLeft} width={16} height={16} alt="" aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      <div className="logo-menu__footer">
        <p>© 2027 LIGHTBEYOND</p>
        <p>ESC</p>
      </div>
    </div>
  );
}
