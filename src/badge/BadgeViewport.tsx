import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import { BadgeRig } from './BadgeRig'
import { CAMERA, GRAVITY, TIMESTEP } from './config'

// Dev-only renderer statistics for the local Playwright suite (`?inspect`).
function PerfProbe() {
  useFrame(({ gl }) => {
    window.__perf = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, frame: gl.info.render.frame }
  })
  return null
}
declare global { interface Window { __perf?: { calls: number, triangles: number, geometries: number, textures: number, frame: number } } }

type Status = 'loading' | 'ready' | 'static'
interface Props { debug: boolean, quiet: boolean, onStatus: (status: Status) => void }

function webglAvailable() {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch { return false }
}

// Static fallback: the original front artwork, shown when WebGL is unavailable or motion is reduced.
function Poster() {
  return <div className="poster"><img src={`${import.meta.env.BASE_URL}art/front.svg`} alt="Original prototype access badge, front face" /></div>
}

export function BadgeViewport({ debug, quiet, onStatus }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const target = useRef<HTMLButtonElement>(null)
  const [supported] = useState(webglAvailable)
  const [lost, setLost] = useState(false)
  const [visible, setVisible] = useState(true)
  const fallback = quiet || !supported || lost
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

  useEffect(() => { if (!quiet && (!supported || lost)) onStatus('static') }, [quiet, supported, lost, onStatus])

  // Pause rendering and physics while the viewport is offscreen or the tab is hidden.
  useEffect(() => {
    const el = host.current
    if (!el || fallback) return
    let onScreen = true
    const apply = () => setVisible(onScreen && !document.hidden)
    const io = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; apply() }, { threshold: 0 })
    io.observe(el)
    document.addEventListener('visibilitychange', apply)
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', apply) }
  }, [fallback])

  const ready = useCallback(() => onStatus('ready'), [onStatus])

  return (
    <div className="viewport" ref={host}>
      {fallback ? <Poster /> : <>
        <Canvas
          shadows="soft"
          dpr={coarse ? [1, 1.5] : [1, 2]}
          frameloop={visible ? 'always' : 'never'}
          camera={{ position: [0, 0, CAMERA.z], fov: CAMERA.fov, near: 0.1, far: 60 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); setLost(true) }, { once: true })
          }}
        >
          <color attach="background" args={['#232525']} />
          <ambientLight intensity={0.35} />
          <directionalLight position={[2.5, 4, 6]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
            shadow-camera-left={-4} shadow-camera-right={4} shadow-camera-top={6} shadow-camera-bottom={-4}
            shadow-camera-near={1} shadow-camera-far={20} shadow-bias={-0.0004} shadow-radius={4} />
          {import.meta.env.DEV && new URLSearchParams(location.search).has('inspect') && <PerfProbe />}
          <Suspense fallback={null}>
            <Physics gravity={GRAVITY} timeStep={TIMESTEP} interpolate debug={debug && import.meta.env.DEV}>
              <BadgeRig target={target} ready={ready} debug={debug && import.meta.env.DEV} />
            </Physics>
          </Suspense>
          {/* Receives the card's soft shadow only. */}
          <mesh position={[0, 0, -0.9]} receiveShadow>
            <planeGeometry args={[40, 40]} />
            <shadowMaterial opacity={0.2} />
          </mesh>
          <Environment resolution={256} frames={1} environmentIntensity={0.9}>
            <color attach="background" args={['#15171a']} />
            <Lightformer form="rect" intensity={4} position={[-4, 3, 6]} rotation={[0, Math.PI / 5, 0]} scale={[5, 6, 1]} color="#fff3e6" />
            <Lightformer form="rect" intensity={3} position={[5, 0, 5]} rotation={[0, -Math.PI / 3, 0]} scale={[2.5, 8, 1]} color="#dfe9ff" />
            <Lightformer form="rect" intensity={2.4} position={[0, 7, 2]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 3, 1]} color="#ffffff" />
            <Lightformer form="ring" intensity={2} position={[0, -2, -6]} scale={6} color="#ff9a6b" />
          </Environment>
        </Canvas>
        <button ref={target} type="button" className="badge-target"
          aria-label="Interactive 3D badge. Drag to swing and rotate it; press Enter or Space to flip it." />
      </>}
    </div>
  )
}
