import { useEffect, useState } from 'react'
import Farm3D from './Farm3D.jsx'
import Panel from './Panel.jsx'
import { loadFarm } from './data.js'

export default function App() {
  const [model, setModel] = useState(null)
  const [error, setError] = useState(null)
  const [selection, setSelection] = useState(null)
  const [colorBy, setColorBy] = useState('yield')

  useEffect(() => { loadFarm().then(setModel, setError) }, [])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setSelection(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (error) return <div className="loading">Could not load data. Run <code>npm run generate</code> first.</div>
  if (!model) return <div className="loading">Loading farm…</div>

  return (
    <div className="app">
      <div className="scene">
        <Farm3D model={model} selection={selection} onSelect={setSelection} colorBy={colorBy} />
        <div className="title">
          <h1>Dairy 3D</h1>
          <p>{model.herd.active} cows · 8 pens · 90 days of fake data</p>
        </div>
        <div className="controls">
          <label>
            Pen floor:
            <select value={colorBy} onChange={(e) => setColorBy(e.target.value)}>
              <option value="yield">Milk per cow</option>
              <option value="none">Plain</option>
            </select>
          </label>
          {colorBy === 'yield' && (
            <div className="legend">
              <span>low</span><i style={{ background: 'linear-gradient(90deg,#d6e6fa,#a9cbf3,#6fa6ea,#3f86e3,#1f62b8)' }} /><span>high</span>
              <i className="dry" /><span>dry</span>
            </div>
          )}
          <p className="hint">Drag to orbit · scroll to zoom · click a pen or cow · Esc to reset · <span className="alert-dot">◆</span> health alert</p>
        </div>
      </div>
      <Panel model={model} selection={selection} onSelect={setSelection} />
    </div>
  )
}
