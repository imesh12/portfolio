import { useEffect, useMemo, useState } from 'react'
import {
  CatmullRomCurve3, Path, Shape, ShapeGeometry, SRGBColorSpace,
  TextureLoader, Vector3, type Texture,
} from 'three'

const width = 1.94
const height = 2.84
const thickness = 0.055
const outline = new Shape()
const halfW = width / 2
const halfH = height / 2
const radius = 0.09

outline.moveTo(-halfW + radius, -halfH)
outline.lineTo(halfW - radius, -halfH)
outline.quadraticCurveTo(halfW, -halfH, halfW, -halfH + radius)
outline.lineTo(halfW, halfH - radius)
outline.quadraticCurveTo(halfW, halfH, halfW - radius, halfH)
outline.lineTo(-halfW + radius, halfH)
outline.quadraticCurveTo(-halfW, halfH, -halfW, halfH - radius)
outline.lineTo(-halfW, -halfH + radius)
outline.quadraticCurveTo(-halfW, -halfH, -halfW + radius, -halfH)

const slot = new Path()
const slotY = 1.268
const slotRadius = 0.024
slot.moveTo(-0.17, slotY + slotRadius)
slot.lineTo(0.17, slotY + slotRadius)
slot.absarc(0.17, slotY, slotRadius, Math.PI / 2, -Math.PI / 2, true)
slot.lineTo(-0.17, slotY - slotRadius)
slot.absarc(-0.17, slotY, slotRadius, -Math.PI / 2, -3 * Math.PI / 2, true)
outline.holes.push(slot)

const extrusion = {
  depth: thickness, bevelEnabled: true, bevelSegments: 2,
  bevelThickness: 0.006, bevelSize: 0.006, curveSegments: 10,
}

function makeFace() {
  const face = new ShapeGeometry(outline, 12)
  const { position, uv } = face.attributes
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / width + 0.5, position.getY(i) / height + 0.5)
  }
  return face
}

function usePrints() {
  const [prints, setPrints] = useState<Texture[] | null>(null)
  useEffect(() => {
    const loader = new TextureLoader()
    let active = true
    let loaded = 0
    const textures: Texture[] = []
    for (const face of ['front', 'back']) {
      const texture = loader.load(`${import.meta.env.BASE_URL}art/${face}.svg`, () => {
        loaded += 1
        if (active && loaded === 2) setPrints(textures)
      })
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = 4
      textures.push(texture)
    }
    return () => {
      active = false
      textures.forEach(texture => texture.dispose())
    }
  }, [])
  return prints
}

// A split ring passes through the slot in the YZ plane. The swivel above it
// presents its broad side to the viewer, with a separate sprung gate.
const ring = new CatmullRomCurve3(Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2
  return new Vector3(0.028 * Math.cos(angle), 1.402 + 0.134 * Math.sin(angle), 0.085 * Math.cos(angle))
}), true)
const hook = new CatmullRomCurve3([
  [-0.022, 1.762, 0.004], [-0.058, 1.72, 0.004], [-0.066, 1.625, 0.012],
  [-0.059, 1.556, 0.016], [-0.02, 1.514, 0.018], [0.027, 1.527, 0.02],
  [0.058, 1.582, 0.017], [0.065, 1.61, 0.016],
].map(([x, y, z]) => new Vector3(x, y, z)))
const LOOP_X = 1.32 // widened so the 0.27 strap fits through the loop's inner width
const loop = new CatmullRomCurve3([
  [-0.113, 1.879, 0], [-0.106, 1.897, 0], [0.105, 1.897, 0], [0.113, 1.879, 0],
  [0.103, 1.816, 0], [0.067, 1.8, 0], [-0.067, 1.8, 0], [-0.103, 1.815, 0],
].map(([x, y, z]) => [x * LOOP_X, y, z]).map(([x, y, z]) => new Vector3(x, y, z)), true, 'centripetal')
const chrome = { color: '#c4c6c1', metalness: 0.88, roughness: 0.24 }

export function BadgeModel() {
  const prints = usePrints()
  const geometry = useMemo(makeFace, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const faceZ = thickness / 2 + extrusion.bevelThickness + 0.0004

  return (
    <group>
      <mesh position-z={-thickness / 2} castShadow>
        <extrudeGeometry args={[outline, extrusion]} />
        <meshPhysicalMaterial color="#d6d6cb" roughness={0.34} clearcoat={0.44} />
      </mesh>
      {prints?.map((map, i) => (
        <mesh key={i} geometry={geometry} position-z={i ? -faceZ : faceZ} rotation-y={i ? Math.PI : 0}>
          <meshPhysicalMaterial map={map} metalness={0.015} roughness={0.63}
            clearcoat={0.36} clearcoatRoughness={0.29} />
        </mesh>
      ))}
      {[ring, hook, loop].map((path, i) => (
        <mesh key={i}>
          <tubeGeometry args={[path, 48, i === 1 ? 0.021 : 0.016, 8, path.closed]} />
          <meshStandardMaterial {...chrome} />
        </mesh>
      ))}
      <mesh position={[0.033, 1.663, 0.013]} rotation-z={0.4}>
        <cylinderGeometry args={[0.012, 0.014, 0.129, 10]} />
        <meshStandardMaterial {...chrome} />
      </mesh>
      <mesh position-y={1.772}>
        <cylinderGeometry args={[0.038, 0.034, 0.069, 16]} />
        <meshStandardMaterial {...chrome} roughness={0.32} />
      </mesh>
    </group>
  )
}
