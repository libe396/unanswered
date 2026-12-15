import { useMemo, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Stage, StageHud, CtaButton } from '../components/stage';
import { Board, BOARD_ZOOM } from '../components/board/Board';
import { boardStates } from '../lib/board';
import { useExperienceStore } from '../store/experienceStore';
import headphones from '../assets/icons/headphones.svg';
import check from '../assets/icons/check.svg';
import './RegistrationScene.css';

/**
 * M0-R (Figma 1342:161) — the pass is issued.
 *
 * Not a screen of its own: the board behind it is M0's, untouched and at the
 * same zoom, with a scrim and this modal on top. That is why the record
 * number can appear in the HUD and in the modal at the same moment — nothing
 * has moved.
 *
 * The id is still issued by the store's `setInvestigator`, which is what has
 * always minted it; this screen only asks for the name.
 */
const ID_PLACEHOLDER = 'RPT-·····';

export function RegistrationScene() {
  const investigator = useExperienceStore((s) => s.investigator);
  const setInvestigator = useExperienceStore((s) => s.setInvestigator);
  const completeScene = useExperienceStore((s) => s.completeScene);
  const goToPreviousScene = useExperienceStore((s) => s.goToPreviousScene);
  const prefersReducedMotion = useReducedMotion();

  const [name, setName] = useState(investigator?.investigatorName ?? '');
  const [wearing, setWearing] = useState(false);
  const states = useMemo(() => boardStates([]), []);

  const ready = name.trim().length > 0 && wearing;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setInvestigator(name.trim());
    completeScene('registration');
  }

  return (
    <Stage className="registration-scene">
      {/* M0's background exactly, still as M0 is — see LandingScene. */}
      <div className="registration-scene__field">
        <Board
          zoom={BOARD_ZOOM.landing}
          states={states}
          parallax={{ x: 0, y: 0 }}
          interactive={false}
          bare
          reducedMotion={prefersReducedMotion}
        />
        <div className="registration-scene__spotlight" aria-hidden="true" />
      </div>

      <p className="registration-scene__case">NEW CASE · 0 / 5 ROOMS</p>
      <div className="registration-scene__scrim" aria-hidden="true" />

      <motion.form
        className="registration-scene__modal"
        onSubmit={handleSubmit}
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        transition={{ duration: prefersReducedMotion ? 0.2 : 0.3, ease: [0.22, 1, 0.36, 1] }}
        data-node-id="1342:216"
      >
        <div className="registration-scene__head">
          <p className="registration-scene__step">ID ISSUANCE · 01 / 02</p>
          <div className="registration-scene__ask">
            <p className="registration-scene__title">어떤 이름으로 기록할까요?</p>
            <p className="registration-scene__note">
              닉네임도 괜찮습니다. 이 이름은 조사원증에만 남습니다.
            </p>
          </div>
        </div>

        <label className="registration-scene__input" data-node-id="1342:222">
          <span className="sr-only">조사원 이름</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={20}
            autoComplete="off"
            autoFocus
            placeholder="이름"
          />
          <span className="registration-scene__id">{investigator?.reportId ?? ID_PLACEHOLDER}</span>
        </label>

        <span className="registration-scene__divider" />

        <div className="registration-scene__audio" data-node-id="1342:230">
          <div className="registration-scene__audio-label">
            <img src={headphones} width={22} height={22} alt="" aria-hidden="true" />
            <div className="registration-scene__audio-text">
              <p className="registration-scene__audio-step">AUDIO · 02 / 02</p>
              <p className="registration-scene__audio-copy">
                어떤 단서는 들어야 보입니다. 헤드폰을 착용해주세요.
              </p>
            </div>
          </div>
          <button
            type="button"
            className={`registration-scene__check${wearing ? ' is-checked' : ''}`}
            onClick={() => setWearing((on) => !on)}
            aria-pressed={wearing}
          >
            <img src={check} width={16} height={16} alt="" aria-hidden="true" />
            <span>착용했어요</span>
          </button>
        </div>

        <div className="registration-scene__actions">
          <button type="button" className="registration-scene__back" onClick={goToPreviousScene}>
            ← BACK
          </button>
          <CtaButton type="submit" disabled={!ready}>
            발급하고 입장
          </CtaButton>
        </div>
      </motion.form>

      <StageHud recordId={investigator?.reportId ?? null} />
    </Stage>
  );
}
