import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Panel, StatusPill } from './DocumentTools'
import type { Evaluation as FieldEvaluation } from '../services/contracts'
import { demoMode, liveService } from '../services/workspace'
import { demoService } from '../services/demo'

const latency = [{ band: '<1 s', count: 8 }, { band: '1–2 s', count: 22 }, { band: '2–3 s', count: 14 }, { band: '>3 s', count: 6 }]
const comparisons = [{ model: 'Demo model A', precision: '94%', recall: '91%' }, { model: 'Demo model B', precision: '90%', recall: '88%' }]

export default function Evaluation() {
  const [live, setLive] = useState<FieldEvaluation[]>()
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    if (demoMode) return
    let active = true
    void liveService.evaluate().then(rows => { if (active) setLive(rows) }, () => { if (active) setUnavailable(true) })
    return () => { active = false }
  }, [])
  const [fields, setFields] = useState<FieldEvaluation[]>([])
  useEffect(() => { void demoService.evaluate().then(setFields) }, [])

  return <>
    {!demoMode && <Panel title="Local evaluations">
      {live?.length ? <dl className="detail-list">{live.map(row => <div key={row.field}><dt>{row.field}</dt>
        <dd>Accuracy {row.accuracy}% · Precision {row.precision}% · Recall {row.recall}%</dd></div>)}</dl>
        : <p className="muted small">{unavailable ? 'The local evaluation service is unavailable.' : live ? 'No live evaluation runs have been recorded.' : 'Checking local evaluation runs…'}</p>}
    </Panel>}
    <p className="notice"><StatusPill>Synthetic dataset</StatusPill> Example values for layout and workflow evaluation.</p>
    <Panel title="Field-level accuracy, precision and recall">
      <div className="chart" role="img" aria-label="Example accuracy ranges from 84 percent for tax to 98 percent for invoice ID.">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={fields}><CartesianGrid stroke="var(--line)" vertical={false} /><XAxis dataKey="field" stroke="var(--muted)" tick={{ fontSize: 10 }} /><YAxis domain={[0, 100]} stroke="var(--muted)" tick={{ fontSize: 10 }} /><Tooltip contentStyle={{ background: 'var(--surface)', borderColor: 'var(--line)' }} /><Legend /><Bar dataKey="accuracy" fill="var(--accent)" isAnimationActive={false} /><Bar dataKey="precision" fill="var(--cobalt)" isAnimationActive={false} /><Bar dataKey="recall" fill="#946611" isAnimationActive={false} /></BarChart></ResponsiveContainer>
      </div>
      <div className="table-scroll"><table><thead><tr><th>Field</th><th>Accuracy</th><th>Precision</th><th>Recall</th></tr></thead><tbody>{fields.map((field) => <tr key={field.field}><td>{field.field}</td><td>{field.accuracy}%</td><td>{field.precision}%</td><td>{field.recall}%</td></tr>)}</tbody></table></div>
    </Panel>
    <div className="workspace-columns">
      <Panel title="Latency distribution"><div className="chart chart-small" role="img" aria-label="22 of 50 sample runs fall in the 1 to 2 second band."><ResponsiveContainer width="100%" height="100%"><BarChart data={latency}><XAxis dataKey="band" stroke="var(--muted)" tick={{ fontSize: 10 }} /><YAxis stroke="var(--muted)" tick={{ fontSize: 10 }} /><Tooltip contentStyle={{ background: 'var(--surface)', borderColor: 'var(--line)' }} /><Bar dataKey="count" fill="var(--accent)" isAnimationActive={false} /></BarChart></ResponsiveContainer></div></Panel>
      <Panel title="Failure breakdown"><dl className="detail-list"><div><dt>Missing tax</dt><dd>8</dd></div><div><dt>Ambiguous vendor</dt><dd>4</dd></div><div><dt>Unreadable source</dt><dd>2</dd></div></dl></Panel>
      <Panel title="Model comparison"><div className="table-scroll"><table><thead><tr><th>Example model</th><th>Precision</th><th>Recall</th></tr></thead><tbody>{comparisons.map((model) => <tr key={model.model}><td>{model.model}</td><td>{model.precision}</td><td>{model.recall}</td></tr>)}</tbody></table></div></Panel>
      <Panel title="Evaluation history"><ul className="timeline-list"><li><strong>Invoice fields v2</strong><small>Dec 12 · 50 synthetic cases</small></li><li><strong>Invoice fields v1</strong><small>Dec 10 · 30 synthetic cases</small></li></ul></Panel>
    </div>
  </>
}
