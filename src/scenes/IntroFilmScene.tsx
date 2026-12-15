import { useCallback, useEffect, useRef, useState } from 'react';
import { Stage, StageHud } from '../components/stage';
import { useExperienceStore } from '../store/experienceStore';
import { setFilmMuted } from '../hooks/useFilmSound';
import floorDown from '../assets/elevator/floor-down.svg';
import './IntroFilmScene.css';

/**
 * The five bars are B1–B5, ARCHIVE being B5. The car only gets as far as B3
 * during the film (Figma E1): the elevator before this left it at B1, and the
 * last two floors stay unlit.
 */
const FLOORS = ['B1', 'B2', 'B3', 'B4', 'B5'];
const FILM_LAST_FLOOR = 2;

/**
 * Fade-to-black on the film's last frame, then a short held silence before
 * the next Scene is allowed to mount — see finishFilm. The black-to-frame
 * fade-in on the way in is CSS-driven (IntroFilmScene.css, 800ms).
 */
const FADE_TO_BLACK_MS = 800;
const POST_BLACK_HOLD_MS = 500;

const VIDEO_SRC = `${import.meta.env.BASE_URL}video/intro-film.mp4?v=d53cf6c2d5b4`;

/**
 * The descent (Figma E1, 1344:161), with the film left uncovered.
 *
 * Figma plays the film behind two translucent elevator doors. Built that way
 * it laid a 68% dim over the whole picture and a seam of light down its
 * middle, and the user found the film too dark to watch and the elevator
 * awkward (2026-11-20); the pre-rebuild elevator now comes before this
 * instead. What stays from E1 is the floor counter running B1→B5 and the HUD,
 * each sitting on a soft gradient at its own edge rather than a dim over all
 * of it. The video logic below is untouched — the film still ends on its own
 * `ended` event, never on a timer, and there is still no skip and no
 * sound-off.
 *
 * The bridge between the elevator and the first investigation Scene. It is
 * deliberately not a "video player" — advancing past it is still driven by
 * the video's own `ended` event (never a timer guessing at duration), so a
 * slow network or a paused tab can never leave the visitor stranded on the
 * wrong side of the departure sequence, and it can never advance a beat
 * early either.
 *
 * The film must finish before advancing. Only progress and an explicit
 * audible-play fallback remain; no skip or sound-off control is offered.
 */
export function IntroFilmScene() {
  const completeScene = useExperienceStore((s) => s.completeScene);
  const investigator = useExperienceStore((s) => s.investigator);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [frameReady, setFrameReady] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [ended, setEnded] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const advancedRef = useRef(false);
  const finishTimersRef = useRef<number[]>([]);

  const advance = useCallback(() => {
    if (advancedRef.current) return;
    advancedRef.current = true;
    completeScene('introFilm');
  }, [completeScene]);

  /** Fade and hold after the video ends, then enter the letter. */
  const finishFilm = useCallback(() => {
    if (advancedRef.current || finishTimersRef.current.length > 0) return;
    setEnded(true);
    videoRef.current?.pause();
    finishTimersRef.current.push(
      window.setTimeout(() => {
        finishTimersRef.current.push(window.setTimeout(advance, POST_BLACK_HOLD_MS));
      }, FADE_TO_BLACK_MS),
    );
  }, [advance]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    setFilmMuted(false);
    video.muted = false;

    function attemptPlay() {
      if (!video) return;
      video.play().catch(() => {
        if (cancelled) return;
        setNeedsGesture(true);
      });
    }

    function handleLoadedData() {
      if (cancelled) return;
      attemptPlay();
    }

    function handlePlaying() {
      if (cancelled) return;
      setPlaybackFailed(false);
      setFrameReady(true);
      setNeedsGesture(false);
    }

    function handleTimeUpdate() {
      if (cancelled || !video) return;
      const { currentTime, duration } = video;
      if (!Number.isFinite(duration) || duration <= 0) return;
      setProgress(Math.min(1, currentTime / duration));
    }

    function handleEnded() {
      if (cancelled) return;
      setProgress(1);
      finishFilm();
    }

    function handleError() {
      if (cancelled) return;
      setPlaybackFailed(true);
      setNeedsGesture(true);
    }

    function handlePause() {
      if (!cancelled && video && !video.ended && finishTimersRef.current.length === 0) setNeedsGesture(true);
    }

    video.addEventListener('pause', handlePause);
    video.addEventListener('loadeddata', handleLoadedData);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleError);
    if (video.readyState >= 2) attemptPlay();

    return () => {
      cancelled = true;
      finishTimersRef.current.forEach((id) => window.clearTimeout(id));
      finishTimersRef.current = [];
      video.pause();
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('loadeddata', handleLoadedData);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleError);
    };
  }, [advance, finishFilm]);

  const sceneClass = [
    'intro-film-scene',
    frameReady ? 'intro-film-scene--ready' : '',
    ended ? 'intro-film-scene--ended' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // The car descends across the film: B1 at the top, B3 as it ends.
  const floorIndex = Math.min(FILM_LAST_FLOOR, Math.floor(progress * (FILM_LAST_FLOOR + 1)));

  return (
    <Stage className={sceneClass}>
    <div className="intro-film-scene__car" onContextMenu={(event) => event.preventDefault()}>
      <video
        ref={videoRef}
        className="intro-film-scene__video"
        src={VIDEO_SRC}
        preload="auto"
        muted={false}
        playsInline
        controls={false}
        disablePictureInPicture
        controlsList="nodownload noremoteplayback nofullscreen"
      />
      {needsGesture && !ended ? (
        <div className="intro-film-scene__gesture-catcher">
          <button className="cta cta--secondary" onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            setFilmMuted(false);
            if (playbackFailed) video.load();
            video.muted = false;
            void video.play().catch(() => setNeedsGesture(true));
          }}>
            {playbackFailed ? '영상 다시 재생' : '소리 켜고 재생'}
          </button>
        </div>
      ) : null}

      {/* No time readout by design: how far in you are is a shape, not a
          number to be counted down. */}
      <div className="intro-film-scene__progress" aria-hidden="true">
        <div
          className="intro-film-scene__progress-fill"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      {/* Only the edges are shaded — enough for the floor counter above and the
          HUD below to read — and the film itself is left at full brightness. */}
      <div className="intro-film-scene__shade intro-film-scene__shade--top" aria-hidden="true" />
      <div className="intro-film-scene__shade intro-film-scene__shade--bottom" aria-hidden="true" />

      <div className="intro-film-scene__floor" data-node-id="1344:166">
        <div className="intro-film-scene__floor-row">
          <img className="intro-film-scene__floor-down" src={floorDown} width={14} height={14} alt="" aria-hidden="true" />
          <p className="intro-film-scene__floor-no">{FLOORS[floorIndex]}</p>
        </div>
        <p className="intro-film-scene__floor-caption">ARCHIVE까지</p>
        <div className="intro-film-scene__floor-bars" aria-hidden="true">
          {FLOORS.map((floor, index) => (
            <span
              key={floor}
              className={[
                'intro-film-scene__floor-bar',
                index <= floorIndex ? 'is-passed' : '',
                index === floorIndex ? 'is-current' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            />
          ))}
        </div>
      </div>

      <div className="intro-film-scene__curtain" aria-hidden="true" />
    </div>
    <StageHud recordId={investigator?.reportId ?? null} />
    </Stage>
  );
}
