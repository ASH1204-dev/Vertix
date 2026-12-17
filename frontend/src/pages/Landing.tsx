import { lazy, Suspense, useRef, useState } from 'react'
import { ExperiencePicker } from '../components/ExperiencePicker'
import { loadLandscape, useExperience } from '../hooks/experience'
import { Link, useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { demoMode } from '../services/workspace'
import { Framework } from '../components/Framework'
import { useIntakeActions } from '../components/IntakeActions'
import { ArchiveTabs, categories, useRegistration } from '../components/ArchiveTabs'
import { SampleDesk } from '../features/SampleDesk'
import { paperEdge } from '../features/geometry'
import { useIntake } from '../hooks/Intake'
import { useMedia } from '../hooks/useMedia'
import { useStudioMotion } from '../hooks/useStudioMotion'
import { FileDrop } from '../components/FileDrop'

const Landscape = lazy(loadLandscape)
const MarginBranch = lazy(async () => ({ default:(await loadLandscape()).MarginBranch }))

export default function Landing() {
  const { setSource } = useIntake()
  const navigate = useNavigate()
  const compact = useMedia('(max-width: 767px)')
  const sakura = useExperience() === 'sakura'
  const root = useRef<HTMLDivElement>(null)
  const [category, setCategory] = useState(0)
  const [stage, setStage] = useState(1)
  const intake = useIntakeActions(source => {
    setSource(source)
    void navigate('/workspace')
  })
  const jump = useStudioMotion(root, compact)
  const choose = useRegistration(root, category, setCategory)

  return <div className="studio" ref={root}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="masthead frame">
      <Link to="/" aria-label="Vertix home" className="brand-link"><Brand /></Link>
      <nav aria-label="Main">
        <a href="#example" onClick={jump}>How it works</a>
        <Link to="/workspace">Workspace</Link>
        <ExperiencePicker />
      </nav>
    </header>
    <main id="main">
      <section aria-labelledby="hero-title" className="site-hero">
        {sakura && <div className="horizon" aria-hidden="true">
          <Suspense fallback={null}><Landscape compact={compact} /></Suspense>
        </div>}
        <div className="grain" aria-hidden="true" />
        <div className="frame hero-inner">
          <Framework compact={compact} />
          <h1 id="hero-title">
            <span className="line-mask"><span>Make sense of{sakura && ' any'}</span></span>{' '}
            <span className="line-mask"><span>{!sakura && 'any '}<em>document<span className="period">.</span></em></span></span>
          </h1>
          <p className="hero-copy">Upload a file or paste your text.{' '}<span>{sakura ? 'Turn it into a clear, editable document.' : 'Turn messy information into something meaningful.'}</span></p>
          <div className="intake-actions">{intake.actions}</div>
          {intake.message}
          <ArchiveTabs selected={category} choose={choose} />
        </div>
      </section>
      <svg className="paper-edge" viewBox="0 0 1440 112" preserveAspectRatio="none" aria-hidden="true">
        <path fill="var(--stone)" d={paperEdge(0, sakura)} />
      </svg>
      <section id="example" aria-labelledby="example-title" tabIndex={-1}>
        {sakura && <div className="margin-print" aria-hidden="true" lang="ja">書類の整理<span>書庫</span></div>}
        {sakura && <Suspense fallback={null}><MarginBranch /></Suspense>}
        <div className="frame">
          <h2 id="example-title">See it in <em>action.</em></h2>
          {categories.map(({ label, message }, index) =>
            <div role="tabpanel" id={'archive-' + index} aria-labelledby={'index-' + index} hidden={category !== index} key={label}>
              {index === 0
                ? <SampleDesk stage={stage} setStage={setStage} onExample={() => {
                  setSource({ kind:'example' })
                  void navigate('/workspace')
                }} />
                : category === index && <div className="planned panel">
                  <span className={'mark mark-' + index} data-destination aria-hidden="true" />
                  <h3>{message}</h3>
                  <p>{demoMode ? 'You can preview a file locally or explore the sample invoice.' : 'Use a file or paste your notes to start an editable draft.'}</p>
                  <div className="actions">
                    {demoMode ? <button type="button" className="button button-primary" onClick={() => {
                      choose(0)
                      document.getElementById('index-0')?.focus()
                    }}>View sample invoice</button> :
                      <Link className="button button-primary" to={'/workspace/transform?type=' + label.toLowerCase()}>Open {label.toLowerCase()} builder</Link>}
                    <button type="button" className="button" onClick={intake.choose}>Upload document</button>
                  </div>
                </div>}
            </div>)}
        </div>
      </section>
    </main>
    <footer><div className="frame">
      <Link to="/" aria-label="Vertix home" className="brand-link"><Brand variant="mono" /></Link>
      <nav aria-label="Footer"><Link to="/workspace">Workspace</Link><a href="https://github.com/ASH1204-dev/Vertix">GitHub</a></nav>
    </div></footer>
    {intake.picker}
    {intake.dialog}
    <FileDrop onFiles={intake.drop} />
  </div>
}
