import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FinalReportPresentation } from '../../lib/finalReportPresentation';
import type { PersonalFinding } from '../../lib/personalFindingInterpretation';
import type { RecordLayerDerived } from '../../types';
import { useExperienceStore } from '../../store/experienceStore';
import { buildActionEvidence, PROCESS_GUIDE, RECORD_MEANING } from '../../lib/reportActionEvidence';
import { renderLightGraphic } from '../../lib/lightRenderer.js';
import { MEMORY_ROOM_OBJECTS, SENTENCE_RECONSTRUCTION_FRAGMENTS, SOUND_CLUES } from '../../data/content';
import { MemoryRoom } from '../../components/MemoryRoom';
import { drawStrokes } from '../../lib/memorySketch';
import { ROOM_WIDTH, ROOM_HEIGHT } from '../../data/memoryRoomGeometry';
import { shareReport } from '../../lib/shareReport';
import { SpecimenGlyph } from '../../components/SoundSpecimenGlyph';
import { SilkWaveform } from '../../components/sound/SilkWaveform';
import { soundPositionMeaning } from '../../lib/soundPositionMeaning';
import { ROOM_ORDER, ROOM_SCENE, deriveRoomLog, firstAnswerExtremes, stayMs, type RoomKey, type RoomLog } from '../../lib/roomRecord';
import { roomSummary } from '../../lib/roomSummary';
import { catalogHref } from '../../lib/venueMode';
import { FindingRecordGraphic } from './FindingRecordGraphic';
import { ReportQr } from './ReportQr';
import type { ReportStorageAction } from './ReportStorageOptIn';
import { ExhibitionFeedback } from '../../components/ExhibitionFeedback';
import { CLOSING_BODY, CLOSING_TITLE, PARAGRAPHS, SIGNATURE } from './reportClosingCopy';
import memoryRoomFinal from '../../assets/memory/room-final.webp';
import arrowRight from '../../assets/icons/arrow-right.svg';
import './FinalReportDetail.css';

interface Props {
  record: RecordLayerDerived;
  presentation: FinalReportPresentation;
  findings: readonly PersonalFinding[];
  reportUrl: string;
  venue: boolean;
  onIssueFullReport: () => void;
  onRestart: () => void;
  storage?: ReportStorageAction;
}

const REFRAME_TITLE = '선택의 순간에는\n당신이 있었습니다.';
const REFRAME_BODY = '누구를 떠올렸든, 무엇을 골랐는지와 함께 어떻게 골랐는지도 적었습니다.';
const ROOM_SHORT: Record<RoomKey, string> = { light: '빛', sound: '소리', memory: '기억', sentence: '문장' };
const EMPTY_ROOM = '비워 둔 방';

const seconds = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)}초`;
function clock(ms: number) {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
const oneLine = (text: string) => text.replace(/\n/g, ' ');

/** R5B-4's left rail: a large number, its Latin name, its Korean name. */
function Section({ no, latin, title, children, className }: { no: string; latin: string; title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`report-detail__section${className ? ` ${className}` : ''}`}>
      <div className="report-detail__rule" />
      <div className="report-detail__grid">
        <div className="report-detail__aside">
          <p className="report-detail__aside-no">{no}</p>
          <p className="report-detail__aside-latin">{latin}</p>
          <p className="report-detail__aside-title">{title}</p>
        </div>
        <div className="report-detail__main">{children}</div>
      </div>
    </section>
  );
}

/**
 * R5B-4 — the report unfolded: a dark document on the stage, eight numbered
 * sections in two columns (number rail, then the record). Everything in it
 * is read from this visit; the copy is the report's existing copy plus the
 * Figma frame's own labels.
 */
export function FinalReportDetail({ record, presentation, findings, reportUrl, venue, onIssueFullReport, onRestart, storage }: Props) {
  const light = useRef<HTMLCanvasElement>(null);
  const sketch = useRef<HTMLCanvasElement>(null);
  const behavior = useExperienceStore(s => s.behavior);
  const evidence = buildActionEvidence(record, behavior);
  const [copied, setCopied] = useState(false);
  const { color, sound, sentence } = presentation;
  const chosenSound = SOUND_CLUES.find(item => item.id === record.soundClues.selectedSoundId);
  const positionMeaning = soundPositionMeaning(record.soundClues.memoryPosition);
  useEffect(() => {
    if (record.light && light.current) renderLightGraphic(light.current, record.light.rules, record.light.variation);
    const ctx = sketch.current?.getContext('2d');
    if (ctx && sketch.current) {
      ctx.clearRect(0, 0, ROOM_WIDTH, ROOM_HEIGHT);
      drawStrokes(ctx, record.memorySketch.strokes, ROOM_WIDTH, ROOM_HEIGHT, ROOM_WIDTH / 1200);
    }
  }, [record.light, record.memorySketch]);
  async function copyLink() {
    if (await shareReport(reportUrl) === 'copied') { setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
  }

  const rooms = useMemo(() => {
    const logs = Object.fromEntries(ROOM_ORDER.map((room) => [room, deriveRoomLog(behavior[ROOM_SCENE[room]])])) as Record<RoomKey, RoomLog>;
    const source = { lightArchive: record.light, soundClues: record.soundClues, memorySketch: record.memorySketch, sentenceClues: record.sentenceClues };
    const summaries = Object.fromEntries(ROOM_ORDER.map((room) => [room, roomSummary(room, source, logs[room])])) as Record<RoomKey, ReturnType<typeof roomSummary>>;
    const { longest, shortest } = firstAnswerExtremes(logs);
    const maxFirst = Math.max(1, ...ROOM_ORDER.map((room) => logs[room].firstAnswerMs));
    const emptyRooms = ROOM_ORDER.filter((room) => summaries[room].picked.length === 0).length;
    return {
      logs,
      summaries,
      longest,
      shortest,
      maxFirst,
      changes: ROOM_ORDER.reduce((sum, room) => sum + logs[room].changes, 0),
      stay: ROOM_ORDER.reduce((sum, room) => sum + stayMs(logs[room]), 0),
      empty: emptyRooms + (record.sentenceClues.responseSkipped ? 1 : 0),
    };
  }, [behavior, record]);

  const memoryLabels = record.memorySketch.selectedObjects.map(id => MEMORY_ROOM_OBJECTS.find(item => item.id === id)?.label).filter((label): label is string => Boolean(label));
  const cards = record.sentenceClues.selectedSentenceIds
    .map((id) => {
      const index = SENTENCE_RECONSTRUCTION_FRAGMENTS.findIndex((fragment) => fragment.id === id);
      return index < 0 ? null : { id, code: String(index + 1).padStart(2, '0'), text: SENTENCE_RECONSTRUCTION_FRAGMENTS[index].text };
    })
    .filter((card): card is { id: string; code: string; text: string } => Boolean(card));
  const fallbackCards = cards.length ? null : sentence.selectedSentences;
  const responseTarget = cards.find((card) => card.id === record.sentenceClues.questionTargetFragmentId) ?? null;
  const response = sentence.authoredResponse;
  const lead = findings[0];

  return <><article className="report-detail" aria-label="상세 최종보고서">
    <header className="report-detail__header">
      <p className="report-detail__masthead"><span>UNANSWERED ARCHIVE</span><span>INVESTIGATION RECORD · {presentation.reportId}</span></p>
      <div className="report-detail__masthead-rule" />
      <div className="report-detail__cover">
        <div className="report-detail__title">
          <p className="report-detail__eyebrow"><span>FINAL REPORT</span><span aria-hidden="true">|</span><span>최종보고서</span></p>
          <h1><span>FINAL</span><span>REPORT</span></h1>
          <p className="report-detail__subtitle">이름 없는 사람의 조사 보고서</p>
        </div>
        <dl className="report-detail__metadata">
          <div><dt>기록 번호</dt><dd>{presentation.reportId}</dd></div>
          <div><dt>발행 일시</dt><dd>{presentation.issuedAtLabel}</dd></div>
          <div><dt>흔적을 남긴 관객</dt><dd className="is-accent">{presentation.ownerLabel}</dd></div>
          <div><dt>상태</dt><dd className="is-accent">{presentation.recordStatus}</dd></div>
        </dl>
      </div>
      <div className="report-detail__intro">
        <p className="report-detail__intro-text">{RECORD_MEANING}</p>
        <div className="report-detail__traces" aria-label="네 방에서 남은 것">
          <div className="report-detail__trace">
            <div className="report-detail__trace-visual">{record.light?.imagePath ? <img src={record.light.imagePath} alt="" /> : null}</div>
            <p className="report-detail__trace-label"><span>01</span><span>LIGHT</span></p>
            <p className="report-detail__trace-value">{record.light ? color.temperatureLabel : EMPTY_ROOM}</p>
          </div>
          <div className="report-detail__trace">
            <div className="report-detail__trace-visual report-detail__trace-visual--dim">
              {sound.hasSound ? <SilkWaveform className="report-detail__trace-wave" progress={sound.progress} playing={false} reduced /> : null}
            </div>
            <p className="report-detail__trace-label"><span>02</span><span>SOUND</span></p>
            <p className="report-detail__trace-value">{sound.hasSound ? sound.label : EMPTY_ROOM}</p>
          </div>
          <div className="report-detail__trace">
            <div className="report-detail__trace-visual"><img src={memoryRoomFinal} alt="" /></div>
            <p className="report-detail__trace-label"><span>03</span><span>MEMORY</span></p>
            <p className="report-detail__trace-value">{memoryLabels.join(' · ') || EMPTY_ROOM}</p>
          </div>
          <div className="report-detail__trace">
            <div className="report-detail__trace-visual report-detail__trace-visual--dim">
              <p className="report-detail__trace-quote">{response ? `“${response}”` : cards[0]?.text ?? sentence.selectedSentences[0] ?? ''}</p>
            </div>
            <p className="report-detail__trace-label"><span>04</span><span>SENTENCE</span></p>
            <p className="report-detail__trace-value">{response ? '덧붙인 한 줄' : record.sentenceClues.responseSkipped ? '빈칸으로 남겼습니다.' : cards.length ? cards.map((card) => card.code).join(' · ') : EMPTY_ROOM}</p>
          </div>
        </div>
      </div>
    </header>

    <Section no="01" latin="INTERPRETATION" title="이번 기록의 해석">
      <div className="report-detail__head">
        <div className="report-detail__head-text">
          <h2>{REFRAME_TITLE}</h2>
          <p className="report-detail__lede">{REFRAME_BODY} {PROCESS_GUIDE}</p>
        </div>
        {lead ? <div className="report-detail__head-art"><FindingRecordGraphic finding={lead} /></div> : null}
      </div>
      <div className="report-detail__stats">
        <div><p>바꾼 선택</p><strong>{rooms.changes}</strong><span>고른 뒤 다시 바꾼 횟수</span></div>
        <div><p>머문 시간</p><strong>{clock(rooms.stay)}</strong><span>네 방에 머문 시간</span></div>
        <div><p>비워 둔 자리</p><strong>{rooms.empty}</strong><span>끝내 고르지 않은 질문</span></div>
      </div>
      <div className="report-detail__box" aria-label={lead ? '이 해석의 근거' : '실제 행동 기록'}>
        <p className="report-detail__box-title">{lead ? '이 해석의 근거' : '실제 행동 기록'}</p>
        {lead ? <>
          <p className="report-detail__box-lede">{lead.pattern}</p>
          {lead.evidence.map((item, i) => (
            <div key={`${item.zone}-${i}`} className="report-detail__row">
              <p className="report-detail__row-key">{item.scene}</p>
              <div className="report-detail__row-value">
                <p className={item.zone === rooms.longest?.toUpperCase() || item.zone === rooms.shortest?.toUpperCase() ? 'is-accent' : undefined}>{item.description}</p>
                {item.metrics.length ? <span>{item.metrics.join(' · ')}</span> : null}
              </div>
            </div>
          ))}
        </> : evidence.length ? evidence.map((item) => <p key={item.text} className="report-detail__row report-detail__row--plain">{item.text}</p>) : <p className="report-detail__row report-detail__row--plain">확인할 수 있는 선택 기록이 없습니다.</p>}
        <p className="report-detail__note">머문 시간에는 읽기와 조작 시간이 포함되며, 그 이유까지 알 수는 없습니다.</p>
      </div>
    </Section>

    <Section no="02" latin="FINDINGS" title="발견">
      {findings.length ? findings.map((finding, index) => (
        <div key={finding.id} className="report-detail__finding">
          {findings.length > 1 ? <p className="report-detail__finding-no">발견 {index + 1} / {findings.length}</p> : null}
          <h2>{finding.headline}</h2>
          <p className="report-detail__lede">{oneLine(finding.interpretation)}</p>
          {finding.id === 'no-convergence' && <p className="report-detail__note">이번 방문의 움직임은 하나의 반복된 방식으로 묶이지 않았습니다.</p>}
          {index > 0 && finding.evidence.length ? (
            <div className="report-detail__box">
              <p className="report-detail__box-title">이 해석의 근거</p>
              {finding.evidence.map((item, i) => (
                <div key={`${item.zone}-${i}`} className="report-detail__row">
                  <p className="report-detail__row-key">{item.scene}</p>
                  <div className="report-detail__row-value"><p>{item.description}</p>{item.metrics.length ? <span>{item.metrics.join(' · ')}</span> : null}</div>
                </div>
              ))}
            </div>
          ) : null}
          {index === 0 ? (
            <div className="report-detail__box report-detail__chart" aria-label="첫 답까지 걸린 시간">
              <p className="report-detail__box-title">첫 답까지 걸린 시간</p>
              {ROOM_ORDER.map((room) => {
                const ms = rooms.logs[room].firstAnswerMs;
                const lit = room === rooms.longest || room === rooms.shortest;
                return (
                  <div key={room} className={`report-detail__bar${lit ? ' is-lit' : ''}`}>
                    <p>{ROOM_SHORT[room]}</p>
                    <div className="report-detail__bar-track"><span style={{ width: `${(ms / rooms.maxFirst) * 100}%` }} /></div>
                    <em>{ms > 0 ? seconds(ms) : '—'}</em>
                  </div>
                );
              })}
            </div>
          ) : null}
          <p className="report-detail__question">{oneLine(finding.reflection)}</p>
        </div>
      )) : <p className="report-detail__lede">고른 답은 적었지만, 답 사이의 관계를 말할 만큼 근거가 충분하지 않았습니다.</p>}
    </Section>

    <Section no="03" latin="LIGHT" title="빛의 흔적">
      <h2>단서가 남긴 빛</h2>
      <p className="report-detail__lede">{color.description}</p>
      {color.dominantHex && <p className="report-detail__note">{color.dominantHex.toUpperCase()} · {color.temperatureLabel}</p>}
      <div className="report-detail__light">
        <section className="report-detail__photo" aria-label="사진과 색 기록">
          <p className="report-detail__box-title">사진과 색 기록</p>
          <div className="report-detail__photo-content">
            {record.light?.imagePath && <img className="report-detail__source" src={record.light.imagePath} alt="선택한 원본 사진" />}
            <ul className="report-detail__palette">{color.paletteSwatches.map((hex, i) => <li key={`${hex}-${i}`}><span style={{ background: hex }} />{hex.toUpperCase()}</li>)}</ul>
          </div>
          <p className="report-detail__photo-hex">중심 빛 {color.centerLightHex?.toUpperCase() ?? '기록 없음'} · 배경 잔상 {color.residueHex?.toUpperCase() ?? '기록 없음'}</p>
        </section>
        <figure className="report-detail__light-art">
          {record.light ? <canvas ref={light} width={1000} height={1000} aria-label="고른 사진에서 이어진 빛 그래픽" role="img" /> : <p>기록된 빛의 흔적이 없습니다.</p>}
          <figcaption>FIG. 01 · 고른 사진에서 이어진 빛</figcaption>
        </figure>
      </div>
    </Section>

    <section className="report-detail__section">
      <div className="report-detail__rule" />
      <div className="report-detail__two-col">
        <section className="report-detail__col">
          <div className="report-detail__col-head"><p>04</p><div><span>SOUND</span><span>소리의 흔적</span></div></div>
          <h2>{sound.hasSound ? sound.label : '기록된 소리가 없습니다'}</h2>
          {chosenSound && <div className="report-detail__sound-object" aria-hidden="true"><div className="report-detail__sound-shell"><SpecimenGlyph clue={chosenSound} /></div><span /></div>}
          {sound.hasSound ? <div className="report-detail__sound-wave"><SilkWaveform className="report-detail__sound-wave-inner" progress={sound.progress} playing={false} reduced /></div> : null}
          <p className="report-detail__col-text">{sound.sensation}</p>
          {positionMeaning && <><p className="report-detail__col-text is-accent">{positionMeaning}</p><p className="report-detail__note">같은 소리라도 누군가에게는 가까이, 누군가에게는 멀리 남을 수 있습니다. 이 위치는 당신이 떠올린 기억의 모습입니다.</p></>}
          {sound.dwellSeconds !== null && <p className="report-detail__mono">머문 시간 {sound.dwellSeconds}초</p>}
        </section>
        <div className="report-detail__divider" />
        <section className="report-detail__col">
          <div className="report-detail__col-head"><p>05</p><div><span>MEMORY</span><span>기억의 흔적</span></div></div>
          <h2>기억 속에서 고른 물건</h2>
          <div className="report-detail__memory">
            <MemoryRoom selectedIds={record.memorySketch.selectedObjects} onSelectToggle={() => {}} onViewStart={() => {}} onViewEnd={() => {}} interactive={false} />
            <canvas ref={sketch} width={ROOM_WIDTH} height={ROOM_HEIGHT} aria-hidden="true" />
          </div>
          {memoryLabels.length ? <div className="report-detail__chips">{memoryLabels.map((label, i) => <p key={label}><span>{String(i + 1).padStart(2, '0')}</span>{label}</p>)}</div> : <p className="report-detail__col-text">선택한 물건이 없습니다.</p>}
          {record.memorySketch.strokes.length === 0 && <p className="report-detail__note">그림은 남기지 않았습니다.</p>}
        </section>
      </div>
    </section>

    <Section no="06" latin="SENTENCE" title="문장의 흔적">
      <h2>그날, 이 방에서 있었던 일</h2>
      <div className="report-detail__cards">
        {fallbackCards ? (fallbackCards.length ? fallbackCards.map((line, i) => (
          <div key={i} className="report-detail__card"><div className="report-detail__card-head"><span>{String(i + 1).padStart(2, '0')}</span></div><p>{line}</p></div>
        )) : <p className="report-detail__lede">기록된 문장이 없습니다.</p>) : cards.map((card, i) => (
          <FragmentCard key={card.id} code={card.code} order={i + 1} text={card.text} response={card === responseTarget && response ? response : null} />
        ))}
      </div>
      <div className="report-detail__response">
        <p className="report-detail__box-title">덧붙인 기록{responseTarget ? ` · 빈칸 ${responseTarget.code}` : ''}</p>
        <p>{response ? `“${response}”` : record.sentenceClues.responseSkipped ? '빈칸으로 남겼습니다.' : '덧붙인 문장이 없습니다.'}</p>
      </div>
    </Section>

    <Section no="07" latin="UNCHOSEN" title="고르지 않은 것">
      <h2>{'답하지 못한 것도\n당신의 기록입니다.'}</h2>
      <p className="report-detail__lede">고른 답만 남은 것이 아닙니다. 멈춘 시간과 바꾼 선택, 끝내 고르지 않은 것도 적혀 있습니다.</p>
      <div className="report-detail__unchosen">
        {ROOM_ORDER.map((room) => {
          const summary = rooms.summaries[room];
          return (
            <div key={room}>
              <p className="report-detail__unchosen-room">{ROOM_SHORT[room]}</p>
              <p className="report-detail__unchosen-picked">{room === 'sentence' && cards.length ? cards.map((card) => card.code).join(' · ') : summary.picked.join(' · ') || '고른 것 없음'}</p>
              {summary.unpicked.length ? <><i /><p className="report-detail__unchosen-left">+ {summary.unpicked.join(' · ')}</p></> : null}
            </div>
          );
        })}
      </div>
    </Section>

    <Section no="08" latin="WHY" title="조사를 만든 이유">
      <h2>“너는 어떤 사람이야?”</h2>
      <div className="report-detail__why">
        {PARAGRAPHS.map((paragraph, i) => <p key={i}>{oneLine(i === 0 ? paragraph.replace('“너는 어떤 사람이야?”라는 질문 앞에서\n우리는', '이 질문 앞에서 우리는') : paragraph)}</p>)}
      </div>
      <div className="report-detail__closing">
        <h3>{CLOSING_TITLE}</h3>
        <p>{oneLine(CLOSING_BODY)}</p>
        <p className="report-detail__signature">{SIGNATURE}</p>
      </div>
    </Section>

    <footer className="report-detail__footer">
      <div className="report-detail__rule" />
      {!venue && <div className="report-detail__take">
        <div>
          <p className="report-detail__aside-latin">TAKE THIS RECORD</p>
          <h2>이 기록을 가져가세요</h2>
          <p className="report-detail__note">{storage ? 'QR 보고서의 근거에서 당시 선택 화면과 움직임을 함께 볼 수 있습니다.' : 'QR을 찍으면 휴대폰에서 보고서를 확인할 수 있습니다.'}</p>
          {storage && <p className="report-detail__note">이 주소를 가진 사람은 해당 기록을 볼 수 있습니다. 카메라 영상과 마이크는 포함되지 않습니다.</p>}
          {storage?.notice && <p className="report-detail__note" role="status">{storage.notice}</p>}
          {storage && !storage.pending && !storage.ready && storage.notice && <button type="button" className="report-detail__button" onClick={storage.onPrepare}>QR 연결 다시 시도</button>}
        </div>
        {storage && !storage.ready && (!storage.notice || storage.pending) ? <div className="report-detail__qr-wait" role="status">보고서를 연결하고 있습니다.</div> : <a className="report-detail__qr-link" href={reportUrl} target="_blank" rel="noopener noreferrer" aria-label="휴대폰 보고서 열기"><ReportQr url={reportUrl} size={178} /></a>}
      </div>}
      <ExhibitionFeedback key={presentation.reportId} reportLink={storage?.ready ? reportUrl : undefined} />
    </footer>
  </article>

    <div className="report-detail__end">
      {!venue && <button type="button" className="report-detail__button" onClick={copyLink}>{copied ? '복사했습니다' : '공유하기'}</button>}
      {!venue && <button type="button" className="report-detail__button" onClick={onIssueFullReport}>전체 조사 기록 발급하기</button>}
      {/* The booth shows 전시 소개 too; `?venue=1` rides along so the way back returns to venue mode. */}
      <a className="report-detail__button" href={catalogHref(venue)}>전시 소개</a>
      <button type="button" className="report-detail__cta" onClick={onRestart}>처음으로 돌아가기<img src={arrowRight} width={16} height={16} alt="" aria-hidden="true" /></button>
    </div>
  </>;
}

function FragmentCard({ code, order, text, response }: { code: string; order: number; text: string; response: string | null }) {
  return <>
    <div className="report-detail__card">
      <span className="report-detail__card-holder" aria-hidden="true" />
      <div className="report-detail__card-head"><span>{code}</span><b>{order}</b></div>
      <p>{text}</p>
    </div>
    {response ? <div className="report-detail__card report-detail__card--added"><div className="report-detail__card-head"><span>{code} +</span></div><p>{response}</p></div> : null}
  </>;
}
