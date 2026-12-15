import strand01 from '../../assets/sound/strand-01.svg';
import strand02 from '../../assets/sound/strand-02.svg';
import strand03 from '../../assets/sound/strand-03.svg';
import strand04 from '../../assets/sound/strand-04.svg';
import strand05 from '../../assets/sound/strand-05.svg';
import strand06 from '../../assets/sound/strand-06.svg';
import strand07 from '../../assets/sound/strand-07.svg';
import strand08 from '../../assets/sound/strand-08.svg';
import strand09 from '../../assets/sound/strand-09.svg';
import strand10 from '../../assets/sound/strand-10.svg';
import strand11 from '../../assets/sound/strand-11.svg';
import strand12 from '../../assets/sound/strand-12.svg';
import strand13 from '../../assets/sound/strand-13.svg';
import strand14 from '../../assets/sound/strand-14.svg';
import strand15 from '../../assets/sound/strand-15.svg';
import strand16 from '../../assets/sound/strand-16.svg';
import strand17 from '../../assets/sound/strand-17.svg';
import strand18 from '../../assets/sound/strand-18.svg';
import waveGlow from '../../assets/sound/wave-glow.svg';
import playhead from '../../assets/sound/playhead.svg';
import './SilkWaveform.css';

/*
  Figma "waveform — 실크 리본" (1413:191): eighteen strands laid over one
  another in a 640×180 box, each seated at its own top and height, each SVG
  overhanging its box vertically by the stroke (`inset`, as a % of height).
*/
const STRANDS: Array<{ src: string; top: number; height: number; inset: number }> = [
  { src: strand01, top: 77.84, height: 22.3, inset: 2.69 },
  { src: strand02, top: 76.07, height: 26.2, inset: 1.53 },
  { src: strand03, top: 77.04, height: 31.5, inset: 1.27 },
  { src: strand04, top: 75.75, height: 37.2, inset: 1.08 },
  { src: strand05, top: 68.75, height: 45.4, inset: 1.32 },
  { src: strand06, top: 65.24, height: 46.5, inset: 0.86 },
  { src: strand07, top: 63.33, height: 49.2, inset: 0.81 },
  { src: strand08, top: 59.58, height: 66.7, inset: 0.6 },
  { src: strand09, top: 59.16, height: 79.2, inset: 0.76 },
  { src: strand10, top: 63.08, height: 81.8, inset: 0.49 },
  { src: strand11, top: 64.6, height: 78.8, inset: 0.51 },
  { src: strand12, top: 63.33, height: 71.2, inset: 0.56 },
  { src: strand13, top: 65.82, height: 55.4, inset: 1.08 },
  { src: strand14, top: 70.84, height: 36.7, inset: 1.09 },
  { src: strand15, top: 74.76, height: 28.9, inset: 1.38 },
  { src: strand16, top: 78.43, height: 25.7, inset: 1.56 },
  { src: strand17, top: 80, height: 22.3, inset: 2.69 },
  { src: strand18, top: 78.55, height: 20.1, inset: 1.99 },
];

const WIDTH = 640;

function Strands() {
  return (
    <>
      {STRANDS.map((strand) => (
        <div
          key={strand.src}
          className="silk-wave__strand"
          style={{ top: strand.top, height: strand.height }}
        >
          <div style={{ position: 'absolute', inset: `-${strand.inset}% 0` }}>
            <img src={strand.src} alt="" />
          </div>
        </div>
      ))}
    </>
  );
}

/**
 * The thin waveform under the SOUND shelf and the listening field.
 *
 * Bright for as much of the clip as has been heard, quiet for the rest — the
 * strands are drawn twice, the lit copy clipped to the playhead. While the
 * sound is running the ribbon breathes; nothing moves when it is not.
 */
export function SilkWaveform({
  progress,
  playing,
  reduced,
  className,
}: {
  progress: number;
  playing: boolean;
  reduced: boolean;
  className?: string;
}) {
  const p = Math.min(1, Math.max(0, progress));
  return (
    <div
      className={`silk-wave${playing && !reduced ? ' is-playing' : ''}${className ? ` ${className}` : ''}`}
      aria-hidden="true"
    >
      <img className="silk-wave__glow" src={waveGlow} alt="" />
      <div className="silk-wave__baseline" />
      <div className="silk-wave__ribbon">
        <div className="silk-wave__layer silk-wave__layer--rest">
          <Strands />
        </div>
        <div className="silk-wave__layer silk-wave__layer--heard" style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>
          <Strands />
        </div>
      </div>
      {/* Only while there is a place in the clip to mark — at the very end the
          ribbon has tapered to nothing and a lone dot would float off it. */}
      {playing || (p > 0 && p < 1) ? (
        <div className="silk-wave__playhead" style={{ left: p * WIDTH - 2.67 }}>
          <img src={playhead} alt="" />
        </div>
      ) : null}
    </div>
  );
}
