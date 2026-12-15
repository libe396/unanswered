  const keywords = rules.emotionKeywords ?? [];
  const swatchCount = 5;
  /* R1B-3: the swatches come out of the photo one by one while it bleeds into light. */
  const extracted = done ? swatchCount : reducedMotion ? (step >= 1 ? swatchCount : 0) : Math.floor(progress(time, 1500, 4700) * swatchCount + (step >= 1 ? 1 : 0));
  const skip = () => { stopped.current = true; setTime(8400); setStep(4); setRun(n => n + 1); };
  return <section className={`light-transformation${reducedMotion ? ' light-transformation--static' : ''}`} data-step={step} aria-label="사진에서 빛으로 이어지는 과정">
    <div className="light-transformation__stage" data-node-id="1556:1459">
      {[0,1,2,3].map(index=><canvas key={index} ref={node=>{layers.current[index]=node;}} className="light-transformation__layer" style={{opacity: done ? 0 : reducedMotion ? (step===3 && index===3 ? 1 : 0) : progress(time,...([[2600,4650],[3900,4700],[6350,7350],[7500,8400]][index] as [number,number]))}} aria-hidden="true" />)}
      <div className="light-transformation__photo" style={{width:`${Math.min(1,ratio)*100}%`,height:`${Math.min(1,1/ratio)*100}%`,opacity:step===3?0:photoOpacity}}>
        <img src={src} alt="선택한 원본 사진" onLoad={e=>setRatio(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight)} />
        {!done && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="사진에서 찾은 빛">
          <defs><marker id={arrowId} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7" fill="#eee5ff" /></marker></defs>
          <g className="light-transformation__regions" opacity={step===0?1:0}>{rules.brightRegions.map((r,i)=>r.contour?<path key={i} d={r.contour} fill="#fff6c412" stroke="#fff4ce" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />:<ellipse key={i} cx={r.x*1000} cy={r.y*1000} rx={r.size*500*Math.max(1,1/ratio)} ry={r.size*500*Math.max(1,ratio)} fill="none" stroke="#fff4ce" strokeWidth="4" />)}</g>
          {reducedMotion && step===1 && rules.paletteSources?.map((p,i)=><rect key={i} x={p.x*1000-33} y={p.y*1000-33} width="66" height="66" fill={rules.palette[i]} stroke="white" strokeWidth="3" />)}
        </svg>}
      </div>
      <canvas ref={transition} width={1000} height={1000} className="light-transformation__morph" aria-hidden="true" />
      {step===2 && <svg className="light-transformation__structure" viewBox="0 0 1000 1000" aria-label="빛이 이어지는 방향">
        <g transform={`translate(${(1-Math.min(1,ratio))*500} ${(1-Math.min(1,1/ratio))*500}) scale(${Math.min(1,ratio)} ${Math.min(1,1/ratio)})`}>
          {rules.structureAnchors.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="9" fill={p.color} stroke="#fff" strokeWidth="3" />)}
          <line className="light-transformation__direction" x1={origin.x*1000} y1={origin.y*1000} x2={(origin.x+Math.cos(angle)*.18)*1000} y2={(origin.y+Math.sin(angle)*.18)*1000} stroke="#eee5ff" strokeWidth="5" markerEnd={`url(#${arrowId})`} />
        </g>
      </svg>}
      <svg className="light-transformation__result-lines" viewBox="0 0 1000 1000" style={{opacity:done?0:reducedMotion?(step===2?1:0):progress(time,5100,5700)*(1-progress(time,6400,7300))}} aria-hidden="true">{field.current.lines.map((line,i)=><path key={i} d={`M${line.start.x},${line.start.y}Q${line.control.x},${line.control.y} ${line.end.x},${line.end.y}`} stroke={line.color} fill="none" strokeWidth="3" pathLength="1" strokeDasharray="1" strokeDashoffset={reducedMotion?0:1-progress(time,5200,6350)} />)}</svg>
      <canvas ref={canvas} width={1000} height={1000} className="light-transformation__result" style={{opacity:done&&!compare?1:0}} aria-label="선택한 사진의 분석으로 생성한 빛 그래픽" />
    </div>
    <div className="light-transformation__edge" aria-hidden="true" />
    {done ? <>
      {/* R1B-4 result (1381:255) */}
      <div className="light-transformation__result-text" data-node-id="1381:255">
        <p className="light-transformation__meta">{[rules.palette[0]?.toLowerCase(), ...keywords].filter(Boolean).join(' · ')}</p>
        <p className="light-transformation__caption" aria-live="polite">{captions[4]}</p>
      </div>
      <CtaRow>
        <CtaButton variant="secondary" onClick={()=>setCompare(!compare)}>{compare?'빛 그래픽으로 돌아가기':'원본과 비교'}</CtaButton>
        <CtaButton variant="secondary" onClick={replay}>변환 과정 다시 보기</CtaButton>
        <CtaButton disabled={saved} onClick={onConfirm}>{saved?'남겼습니다':'이 빛으로 남기기'}</CtaButton>
      </CtaRow>
    </> : <>
      {/* R1B-3 palette extraction (1386:270) */}
      <div className="light-transformation__palette" data-node-id="1386:270">
        <p className="light-transformation__caption light-transformation__caption--small" aria-live="polite">{captions[step]}</p>
        <div className="light-transformation__swatches">
          {Array.from({ length: swatchCount }, (_, i) => {
            const color = i < extracted ? rules.palette[i] : undefined;
            return <div key={i} className={`light-transformation__swatch${color ? ' is-extracted' : ''}`}>
              <span className="light-transformation__chip" style={color ? { background: color } : undefined} />
              <span className="light-transformation__hex">{color ? color.toUpperCase() : '— —'}</span>
            </div>;
          })}
        </div>
      </div>
      <CtaRow>
        <CtaButton variant="secondary" onClick={skip}>결과 바로 보기</CtaButton>
      </CtaRow>
    </>}
  </section>;
}
