import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, ContactShadows } from '@react-three/drei'
import * as THREE from 'three'

// ---------- layout: 2 rows x 4 pens along a central feed alley ----------
const PEN_W = 9, PEN_D = 9, ALLEY = 4
export function penLayout(penId) {
  const i = penId - 1
  const row = i < 4 ? -1 : 1
  const col = i % 4
  return { x: (col - 1.5) * PEN_W, z: row * (ALLEY / 2 + PEN_D / 2), row }
}

// sequential blue ramp for "colour pens by milk yield"
const RAMP = ['#d6e6fa', '#a9cbf3', '#6fa6ea', '#3f86e3', '#1f62b8']
function yieldColor(v, min, max) {
  if (v == null) return '#d9d4c7'
  const t = Math.min(0.999, Math.max(0, (v - min) / (max - min || 1)))
  return RAMP[Math.floor(t * RAMP.length)]
}

// ---------- procedural coat textures ----------
const texCache = new Map()
function coatTexture(breed, seed) {
  const key = breed + seed
  if (texCache.has(key)) return texCache.get(key)
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  let s = seed
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  if (breed === 'Holstein') {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 64, 64)
    g.fillStyle = '#1d1d1f'
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.ellipse(r() * 64, r() * 64, 6 + r() * 12, 5 + r() * 9, r() * 3, 0, Math.PI * 2)
      g.fill()
    }
  } else {
    g.fillStyle = breed === 'Jersey' ? '#b07a4a' : '#8a7867'
    g.fillRect(0, 0, 64, 64)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  texCache.set(key, t)
  return t
}

// ---------- a cow ----------
function Cow({ cow, stats, pen, selected, onSelect, onHover, cowPos }) {
  const ref = useRef()
  const headRef = useRef()
  const [hover, setHover] = useState(false)
  const { x: px, z: pz, row } = penLayout(pen)
  const sim = useMemo(() => {
    const rx = () => px + (Math.random() - 0.5) * (PEN_W - 1.6)
    const rz = () => pz + (Math.random() - 0.5) * (PEN_D - 1.6)
    const bunkZ = pz - row * (PEN_D / 2 - 0.9) // edge next to the feed alley
    return { pos: new THREE.Vector3(rx(), 0, rz()), target: new THREE.Vector3(), wait: Math.random() * 4, rx, rz, bunkZ, eating: false }
  }, [px, pz, row])
  useEffect(() => { cowPos.set(cow.animal_id, sim.pos) }, [cowPos, cow.animal_id, sim])
  const tex = coatTexture(cow.breed, cow.animal_id)
  const coatColor = hover || selected ? '#fff3c4' : '#ffffff'
  const sick = stats.sickNow

  useFrame((_, dt) => {
    const g = ref.current
    if (!g) return
    dt = Math.min(dt, 0.1)
    if (!selected) {
      if (sim.wait > 0) {
        sim.wait -= dt
        if (sim.wait <= 0) {
          sim.eating = Math.random() < 0.35
          sim.target.set(sim.rx(), 0, sim.eating ? sim.bunkZ : sim.rz())
        }
      } else {
        const d = sim.target.clone().sub(sim.pos)
        d.y = 0
        if (d.length() < 0.05) sim.wait = 3 + Math.random() * 8
        else {
          const step = d.normalize().multiplyScalar(Math.min(0.35 * dt, d.length()))
          sim.pos.add(step)
          const want = Math.atan2(-d.z, d.x)
          g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 3)
        }
      }
      // eating at the bunk: face the alley
      if (sim.eating && sim.wait > 0) {
        const want = row < 0 ? -Math.PI / 2 : Math.PI / 2
        g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 2)
      }
    }
    g.position.copy(sim.pos)
    if (headRef.current) headRef.current.rotation.z = sim.eating && sim.wait > 0 ? -0.5 + Math.sin(performance.now() / 300) * 0.08 : 0
  })

  return (
    <group
      ref={ref}
      onClick={(e) => { e.stopPropagation(); onSelect({ type: 'cow', id: cow.animal_id }) }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); onHover(cow.animal_id); document.body.style.cursor = 'pointer' }}
      onPointerOut={() => { setHover(false); onHover(null); document.body.style.cursor = '' }}
    >
      <mesh position={[0, 0.85, 0]} castShadow>
        <boxGeometry args={[1.3, 0.62, 0.55]} />
        <meshStandardMaterial map={tex} color={coatColor} roughness={0.8} />
      </mesh>
      <mesh position={[-0.35, 0.52, 0]}>
        <sphereGeometry args={[0.13, 10, 8]} />
        <meshStandardMaterial color="#e9a7a7" />
      </mesh>
      <group position={[0.65, 1.0, 0]} ref={headRef}>
        <mesh position={[0.18, 0, 0]} castShadow>
          <boxGeometry args={[0.38, 0.34, 0.3]} />
          <meshStandardMaterial map={tex} color={coatColor} />
        </mesh>
        <mesh position={[0.4, -0.06, 0]}>
          <boxGeometry args={[0.1, 0.2, 0.26]} />
          <meshStandardMaterial color="#d99b94" />
        </mesh>
        <mesh position={[0.12, 0.14, 0.2]}><boxGeometry args={[0.06, 0.06, 0.16]} /><meshStandardMaterial color="#2a2a2a" /></mesh>
        <mesh position={[0.12, 0.14, -0.2]}><boxGeometry args={[0.06, 0.06, 0.16]} /><meshStandardMaterial color="#2a2a2a" /></mesh>
      </group>
      {[[0.48, 0.18], [0.48, -0.18], [-0.48, 0.18], [-0.48, -0.18]].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.28, lz]} castShadow>
          <cylinderGeometry args={[0.07, 0.06, 0.56, 6]} />
          <meshStandardMaterial color={cow.breed === 'Holstein' ? '#efece4' : '#6b4f36'} />
        </mesh>
      ))}
      <mesh position={[-0.68, 0.75, 0]} rotation={[0, 0, 0.25]}>
        <cylinderGeometry args={[0.025, 0.025, 0.55, 4]} />
        <meshStandardMaterial color="#222" />
      </mesh>
      {sick && (
        <mesh position={[0.2, 1.65, 0]}>
          <octahedronGeometry args={[0.14]} />
          <meshStandardMaterial color="#e03a3a" emissive="#a01010" />
        </mesh>
      )}
      {selected && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
            <ringGeometry args={[0.9, 1.05, 40]} />
            <meshBasicMaterial color="#f2a600" />
          </mesh>
        </>
      )}
    </group>
  )
}

// ---------- a pen ----------
function Pen({ pen, stats, selected, colorBy, range, onSelect }) {
  const { x, z, row } = penLayout(pen.pen_id)
  const [hover, setHover] = useState(false)
  const floor = colorBy === 'yield' ? yieldColor(stats.milk7, range[0], range[1]) : '#d9c58f'
  const rail = selected ? '#f2a600' : hover ? '#ffd56a' : '#8b6b4a'
  const fence = []
  const hx = PEN_W / 2 - 0.1, hz = PEN_D / 2 - 0.1
  // side and back fences (the alley side has the feed rail)
  for (const [sx, sz, w, d] of [[x - hx, z, 0.08, PEN_D], [x + hx, z, 0.08, PEN_D], [x, z + row * hz, PEN_W, 0.08]])
    for (const h of [0.55, 1.05]) fence.push(<mesh key={`${sx}${sz}${h}`} position={[sx, h, sz]}><boxGeometry args={[w, 0.08, d]} /><meshStandardMaterial color={rail} /></mesh>)
  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.02, z]} receiveShadow
        onClick={(e) => { e.stopPropagation(); onSelect({ type: 'pen', id: pen.pen_id }) }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = '' }}
      >
        <planeGeometry args={[PEN_W - 0.2, PEN_D - 0.2]} />
        <meshStandardMaterial color={floor} roughness={1} />
      </mesh>
      {fence}
      {/* headlock rail on the alley side */}
      <mesh position={[x, 1.0, z - row * hz]}><boxGeometry args={[PEN_W, 0.1, 0.1]} /><meshStandardMaterial color={rail} /></mesh>
      {/* feed in the bunk */}
      <mesh position={[x, 0.08, z - row * (hz + 0.55)]}><boxGeometry args={[PEN_W - 0.4, 0.16, 0.7]} /><meshStandardMaterial color="#9c8a4d" roughness={1} /></mesh>
    </group>
  )
}

// ---------- the barn shell ----------
function Barn() {
  const W = PEN_W * 4 + 2, D = PEN_D * 2 + ALLEY + 2
  const posts = []
  for (let i = 0; i <= 4; i++)
    for (const s of [-1, 1]) posts.push([(i - 2) * PEN_W, s * (D / 2)])
  const rafters = [-2, -1, 0, 1, 2].map((i) => i * PEN_W)
  const ridgeH = 7.5, eaveH = 4.6
  const slope = Math.atan2(ridgeH - eaveH, D / 2)
  const slopeLen = Math.hypot(D / 2, ridgeH - eaveH)
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#b9b6ae" />
      </mesh>
      {/* feed alley */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <planeGeometry args={[W, ALLEY - 1.2]} />
        <meshStandardMaterial color="#a6a39b" />
      </mesh>
      {posts.map(([x, z], i) => (
        <mesh key={i} position={[x, eaveH / 2, z]} castShadow><boxGeometry args={[0.3, eaveH, 0.3]} /><meshStandardMaterial color="#7b5a3c" /></mesh>
      ))}
      {rafters.map((x) => (
        <group key={x}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[x, (ridgeH + eaveH) / 2, (s * D) / 4]} rotation={[s * slope, 0, 0]}>
              <boxGeometry args={[0.22, 0.25, slopeLen]} />
              <meshStandardMaterial color="#7b5a3c" />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, ridgeH, 0]}><boxGeometry args={[W, 0.3, 0.3]} /><meshStandardMaterial color="#6a4b30" /></mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, eaveH, s * (D / 2)]}><boxGeometry args={[W, 0.25, 0.25]} /><meshStandardMaterial color="#6a4b30" /></mesh>
      ))}
      {/* translucent roof panels, so you can see inside */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, (ridgeH + eaveH) / 2 + 0.2, (s * D) / 4]} rotation={[s * slope, 0, 0]}>
          <boxGeometry args={[W + 0.6, 0.05, slopeLen + 0.4]} />
          <meshStandardMaterial color="#9fb3c2" transparent opacity={0.12} depthWrite={false} />
        </mesh>
      ))}
      {/* gable end walls, low */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (W / 2), 0.6, 0]}><boxGeometry args={[0.2, 1.2, D]} /><meshStandardMaterial color="#c8b79a" /></mesh>
      ))}
    </group>
  )
}

function Surroundings() {
  const trees = useMemo(() => {
    const out = []
    let s = 7
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
    for (let i = 0; i < 40; i++) {
      const a = r() * Math.PI * 2, d = 38 + r() * 30
      out.push([Math.cos(a) * d, Math.sin(a) * d, 0.8 + r() * 0.8])
    }
    return out
  }, [])
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[120, 48]} />
        <meshStandardMaterial color="#8fae6b" />
      </mesh>
      {[[-26, -6], [-26, 2]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 5, 0]} castShadow><cylinderGeometry args={[2, 2, 10, 24]} /><meshStandardMaterial color="#c9ccd1" metalness={0.4} roughness={0.4} /></mesh>
          <mesh position={[0, 10.8, 0]}><coneGeometry args={[2.1, 1.6, 24]} /><meshStandardMaterial color="#9aa0a8" metalness={0.4} /></mesh>
        </group>
      ))}
      {trees.map(([x, z, s], i) => (
        <group key={i} position={[x, 0, z]} scale={s}>
          <mesh position={[0, 1, 0]}><cylinderGeometry args={[0.2, 0.25, 2, 6]} /><meshStandardMaterial color="#6b4a2e" /></mesh>
          <mesh position={[0, 3, 0]} castShadow><coneGeometry args={[1.4, 3.2, 8]} /><meshStandardMaterial color="#4f7a3a" /></mesh>
        </group>
      ))}
    </group>
  )
}

// ---------- camera: glide to the selected pen/cow, then hand control back ----------
function CameraRig({ focus }) {
  const { camera, controls } = useThree()
  const goal = useRef(null)
  useEffect(() => {
    if (!focus) goal.current = { pos: new THREE.Vector3(0, 34, 38), target: new THREE.Vector3(0, 0, 0), t: 0 }
    else {
      const { x, z, dist } = focus
      goal.current = { pos: new THREE.Vector3(x, dist * 0.9, z + dist), target: new THREE.Vector3(x, 0.5, z), t: 0 }
    }
  }, [focus])
  useFrame((_, dt) => {
    const g = goal.current
    if (!g || !controls) return
    g.t += dt
    const k = 1 - Math.pow(0.02, dt)
    camera.position.lerp(g.pos, k)
    controls.target.lerp(g.target, k)
    controls.update()
    if (g.t > 1.6) goal.current = null
  })
  return null
}

// projects 3D anchor points to screen and moves the DOM labels (no nested React roots)
function Projector({ anchors, els }) {
  const { camera, size } = useThree()
  const v = new THREE.Vector3()
  useFrame(() => {
    for (const [key, el] of Object.entries(els.current)) {
      const get = anchors.current[key]
      if (!el || !get) continue
      const p = get()
      if (!p) { el.style.display = 'none'; continue }
      v.copy(p).project(camera)
      const hidden = v.z > 1
      el.style.display = hidden ? 'none' : ''
      el.style.transform = `translate(-50%,-50%) translate(${((v.x + 1) / 2) * size.width}px,${((1 - v.y) / 2) * size.height}px)`
    }
  })
  return null
}

export default function Farm3D({ model, selection, onSelect, colorBy }) {
  const range = useMemo(() => {
    const v = model.pens.map((p) => model.penStats.get(p.pen_id).milk7).filter((x) => x != null)
    return [Math.min(...v), Math.max(...v)]
  }, [model])

  // where to point the camera
  const cowPos = useMemo(() => new Map(), [])
  const [hoverCow, setHoverCow] = useState(null)
  const focus = useMemo(() => {
    if (!selection) return null
    if (selection.type === 'pen') return { ...penLayout(selection.id), dist: 14 }
    const p = cowPos.get(selection.id)
    return p ? { x: p.x, z: p.z, dist: 7 } : null
  }, [selection, cowPos])

  // label anchors: pens are fixed, cow tags follow the moving cow
  const anchors = useRef({})
  const els = useRef({})
  const up = (p, h) => (p ? p.clone().setY(h) : null)
  for (const p of model.pens) {
    const { x, z, row } = penLayout(p.pen_id)
    const at = new THREE.Vector3(x, 3.3, z + row * 1.5)
    anchors.current['pen' + p.pen_id] = () => at
  }
  anchors.current.sel = () => (selection?.type === 'cow' ? up(cowPos.get(selection.id), 2.1) : null)
  anchors.current.hover = () => (hoverCow && hoverCow !== selection?.id ? up(cowPos.get(hoverCow), 1.9) : null)

  const selPen = selection?.type === 'pen' ? selection.id : null
  const selCow = selection?.type === 'cow' ? selection.id : null

  return (
    <div className="farm">
    <Canvas shadows="percentage" camera={{ position: [0, 34, 38], fov: 45 }} onPointerMissed={() => onSelect(null)}>
      <color attach="background" args={['#cfe0ea']} />
      <fog attach="fog" args={['#cfe0ea', 70, 160]} />
      <hemisphereLight args={['#ffffff', '#7a8a5a', 0.9]} />
      <directionalLight position={[25, 40, 18]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={40} shadow-camera-bottom={-40} />
      <Surroundings />
      <Barn />
      {model.pens.map((p) => (
        <Pen key={p.pen_id} pen={p} stats={model.penStats.get(p.pen_id)} selected={selPen === p.pen_id}
          colorBy={colorBy} range={range} onSelect={onSelect} />
      ))}
      {model.animals.filter((a) => a.status === 'active').map((a) => (
        <Cow key={a.animal_id} cow={a} pen={a.pen_id} stats={model.cowStats.get(a.animal_id)}
          selected={selCow === a.animal_id} onSelect={onSelect} onHover={setHoverCow} cowPos={cowPos} />
      ))}
      <ContactShadows position={[0, 0.03, 0]} scale={60} opacity={0.25} blur={2} far={4} />
      <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.15} minDistance={4} maxDistance={90} />
      <CameraRig focus={focus} />
      <Projector anchors={anchors} els={els} />
    </Canvas>
    <div className="overlay">
      {model.pens.map((p) => {
        const st = model.penStats.get(p.pen_id)
        return (
          <button key={p.pen_id} ref={(el) => (els.current['pen' + p.pen_id] = el)}
            className={`pen-label ${selPen === p.pen_id ? 'on' : ''}`} onClick={() => onSelect({ type: 'pen', id: p.pen_id })}>
            <b>{p.name}</b>
            <span>{st.cows.length} cows{st.milk7 != null ? ` · ${st.milk7.toFixed(1)} L` : ' · dry'}</span>
            {st.sickNow > 0 && <i>{st.sickNow} alert</i>}
          </button>
        )
      })}
      <div ref={(el) => (els.current.sel = el)} className="cow-tag">{selCow ? model.cowById.get(selCow).tag : ''}</div>
      <div ref={(el) => (els.current.hover = el)} className="cow-tag hover">{hoverCow ? model.cowById.get(hoverCow)?.tag : ''}</div>
    </div>
    </div>
  )
}
