import { useEffect, useState } from 'react'
import { BadgeViewport } from './badge/BadgeViewport'
import { Icon } from './Icons'

export function App() {
  const [debug, setDebug] = useState(false)
  const [reset, setReset] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'static'>('loading')
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [optIn, setOptIn] = useState(false)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => { setReduced(media.matches); setOptIn(false) }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  const quiet = reduced && !optIn
  const state = quiet ? 'static' : status
  return <>
    <header className="mast"><div className="mast-inner"><div className="wordmark"><img src="/mark.svg" width="30" height="30" alt="" />Formlab<span className="wordmark-dot">.</span></div><span className="mast-rule"/><span className="mast-label">Interaction studio</span><div className="build"><span className="build-light"/>Local build</div></div></header>
    <main>
      <div className="heading-row"><div><div className="eyebrow"><i/> MATERIAL STUDIES</div><h1>Lanyard study<span>.</span></h1></div><div className="study-id"><span>EXPERIMENT</span><b>001 <em>/</em> 3D</b></div></div>
      <section className="instrument" aria-label="Interactive lanyard test bench">
        <div className="panel-head"><span><Icon name="cube"/>Simulation viewport</span><span className="view-status"><i data-live={state === 'ready'}/>{state === 'ready' ? 'LIVE' : state === 'static' ? 'STATIC' : 'LOADING'}</span></div>
        <div className="stage">
          <BadgeViewport key={reset} debug={debug} quiet={quiet} onStatus={setStatus}/>
          <div className="frame-marks" aria-hidden="true"><i/><i/><i/><i/></div>
          <span className="projection">PERSPECTIVE</span>
          <div className="axes" aria-hidden="true"><svg viewBox="0 0 57 50"><g fill="none" strokeWidth="1.2"><path stroke="#a1afa2" d="M24 29V7"/><path stroke="#ea7952" d="m24 29 20 6"/><path stroke="#8b9eae" d="m24 29-13 10"/></g><circle cx="24" cy="29" r="2" fill="#b8bab9"/><g fontSize="8" fontFamily="monospace"><text x="21" y="6" fill="#a1afa2">Y</text><text x="46" y="38" fill="#ea7952">X</text><text x="4" y="44" fill="#8b9eae">Z</text></g></svg></div>
        </div>
        <div className="controlbar"><div className="hint"><span className="hint-icon"><Icon name="hand"/></span><div><strong>{quiet ? 'Reduced motion' : state === 'static' ? 'Static preview' : 'Grab the badge'}</strong><p>{quiet ? 'Motion is paused by preference.' : state === 'static' ? 'WebGL rendering is unavailable.' : 'Drag to swing and rotate.'}</p></div></div><div className="controls">
          {quiet ? <button className="reset" onClick={() => setOptIn(true)}>Enable simulation</button> : <button className="reset" onClick={() => {setStatus('loading'); setReset(n => n + 1)}}><Icon name="reset"/>Reset badge</button>}
          <span className="v-rule"/><button className="debug" role="switch" aria-checked={debug} disabled={state !== 'ready'} aria-label="Toggle physics debug" onClick={() => setDebug(!debug)}><span className="track" aria-hidden="true"><i/></span>Physics debug</button>
        </div></div>
      </section>
      <footer><span className="footer-mark" aria-hidden="true">▨</span> PHYSICS SANDBOX <span className="footer-right">REACT THREE FIBER <em>/</em> RAPIER</span></footer>
    </main>
  </>
}