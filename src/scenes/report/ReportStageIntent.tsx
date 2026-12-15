import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import { selectRecordLayerDerived, useExperienceStore } from '../../store/experienceStore';
import { MEMORY_ROOM_OBJECTS, SOUND_CLUES } from '../../data/content';
import { CtaButton, CtaRow } from '../../components/stage';
import { ReportReading } from './ReportReading';
import intentShade from '../../assets/report/intent-shade.svg';
import './ReportStageIntent.css';

interface Props {
  index: number;
  total: number;
  locked: boolean;
  onAdvance: () => void;
}

/**
 * ARTIST NOTE — the wall text at the exit, after the closing and before the
 * record is issued.
 *
 * Why it exists: user testing asked for it in as many words ("마지막 최종
 * 보고서에 작가의 의도에 대한 충분한 설명이 필요함"), and the same visit
 * explained why — a visitor who read the whole thing as a guessing game
 * reaches the end without ever being told that guessing was never the point
 * ("추리를 하고 있었는데 누구인지는 안 나오고"). The premise was only ever
 * written down outside the work, in the catalogue.
 *
 * So the copy here is the catalogue's, not new writing: PARAGRAPHS 1–3 are
 * src/catalog/content.js's `intro` and the "일반적인 자기이해 서비스와의
 * 차이" table in src/catalog/archive.js, broken into reading beats. It
 * explains the premise and declines to name the subject; it never explains
 * this particular visit, which is what the Findings before it are for.
 *
 * Figma R5R-4 sets the first two lines as the question, writes and strikes
 * out answers built from the visitor's own clues on the left, and lights
 * the remaining lines one pair at a time on the right.
 */
const PARAGRAPHS = [
  '“너는 어떤 사람이야?”라는 질문 앞에서\n우리는 종종 머뭇거립니다.\n좋아하는 것을 고를 수는 있어도,\n왜 좋아하는지 설명하기는 쉽지 않습니다.',
  '이 조사는 그 머뭇거림을 빈칸으로 두지 않습니다.\n고른 것과 함께 망설인 것, 취소한 것,\n끝내 비워 둔 것을 같은 무게로 적었습니다.',
  '그래서 이 보고서는 답을 주지 않습니다.\n당신을 어떤 유형으로 분류하지도 않습니다.\n분류하지 않은 관찰 기록을,\n답하지 못한 지점을 단서로 되돌려줍니다.',
];

/* Used by the print beat that follows (R5B-3). */
export const CLOSING_TITLE = '당신이 찾던 사람의 이름은\n끝까지 적히지 않았습니다.';
export const CLOSING_BODY =
  '이름을 맞히는 일은 이 조사의 목적이 아니었습니다.\n누구를 떠올렸든, 그 사람을 해석하는 동안\n남은 것은 당신의 방식이었습니다.';
export const SIGNATURE = '미응답 UNANSWERED · 이서연';

const ASK = '“너는 어떤 사람이야?”';
const ASK_NOTE = '이 질문 앞에서 우리는 종종 머뭇거립니다.';

/** The catalogue lines after the question, two at a time, as R5R-4 sets them. */
const BEATS: string[][] = [
  PARAGRAPHS[0].split('\n').slice(2),
  ['이 조사는 그 머뭇거림을', '빈칸으로 두지 않습니다.'],
  PARAGRAPHS[1].split('\n').slice(1),
  PARAGRAPHS[2].split('\n').slice(0, 2),
  PARAGRAPHS[2].split('\n').slice(2),
];

/** 을/를, 이/가 by the last syllable's final consonant. */
function josa(word: string, withFinal: string, without: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return without;
  return code % 28 ? withFinal : without;
}

export function ReportStageIntent({ index, total, locked, onAdvance }: Props) {
  const reduced = useReducedMotion();
  const [beat, setBeat] = useState(0);
  const record = useExperienceStore(useShallow(selectRecordLayerDerived));
  const last = BEATS.length - 1;

  /* Answers written with the visitor's own clues, then struck out. */
  const drafts = useMemo(() => {
    const out: { clue: string; rest: string }[] = [];
    const sound = SOUND_CLUES.find((clue) => clue.id === record.soundClues.selectedSoundId)?.label;
    if (sound) out.push({ clue: sound, rest: `${josa(sound, '을', '를')} 좋아하는 사람—` });
    const objectId = record.memorySketch.selectedObjects?.[0];
    const object = MEMORY_ROOM_OBJECTS.find((item) => item.id === objectId)?.label;
    if (object) out.push({ clue: object, rest: ' 가까이 오래 머무는 사람—' });
    const word = (record.light?.rules as unknown as { emotionKeywords?: string[] } | undefined)?.emotionKeywords?.[0];
    if (word) out.push({ clue: word, rest: `${josa(word, '이', '가')} 있는 사람—` });
    return out;
  }, [record]);

  function advanceReading() {
    if (locked) return;
    if (beat >= last) onAdvance();
    else setBeat((current) => current + 1);
  }

  return (
    <ReportReading
      className="report-intent"
      room="조사를 만든 이유"
      ask={ASK}
      note={ASK_NOTE}
      readIndex={index}
      readTotal={total}
      cta={
        <CtaRow>
          <CtaButton onClick={advanceReading} disabled={locked}>
            {beat < last ? '계속 읽기' : '보고서 받기'}
          </CtaButton>
        </CtaRow>
      }
    >
      <div className="report-intent__drafts">
        <p className="report-intent__drafts-label">ANSWER DRAFTS · 쓰다 지운 답</p>
        {drafts.map((draft, i) => (
          <motion.p
            key={draft.clue}
            className="report-intent__draft"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0.28, 0.4, 0.55][i] }}
            transition={{ duration: reduced ? 0.1 : 0.8, delay: reduced ? 0 : 0.3 + i * 0.5 }}
          >
            <s>나는 </s>
            <span>{draft.clue}</span>
            <s>{draft.rest}</s>
          </motion.p>
        ))}
        <div className="report-intent__now">
          <p>나는</p>
          <span className="report-intent__cursor" aria-hidden="true" />
        </div>
        <div className="report-intent__answer-line" />
        {drafts.length ? <p className="report-intent__legend">보라색은 당신이 이 조사에서 고른 단서입니다.</p> : null}
      </div>

      <img className="report-intent__shade" src={intentShade} alt="" />

      <div className="report-intent__lines" aria-live="polite">
        {BEATS.map((lines, i) => {
          const offset = i - beat;
          if (offset < -1 || offset > 2) return null;
          const state = offset < 0 ? 'read' : offset === 0 ? 'now' : offset === 1 ? 'next' : 'next2';
          return (
            <motion.div
              layout={!reduced}
              key={i}
              className={`report-intent__line report-intent__line--${state}`}
              transition={{ duration: reduced ? 0.1 : 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="report-intent__marker" aria-hidden="true" />
              <p>
                {(state === 'next2' ? lines.slice(0, 1) : lines).map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </p>
            </motion.div>
          );
        })}
      </div>
    </ReportReading>
  );
}
