import { lazy, memo, Suspense, useRef, useState } from 'react'
import { usePreferences } from '../hooks/Preferences'
import { ExperiencePicker } from '../components/ExperiencePicker'
import { loadLandscape, useExperience } from '../hooks/experience'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { demoMode } from '../services/workspace'
import { transformationTargets } from '../services/contracts'
import { Brand } from '../components/Brand'
import { Framework } from '../components/Framework'
import { useIntakeActions } from '../components/IntakeActions'
import { ArchiveTabs, categories, useRegistration } from '../components/ArchiveTabs'
import { SampleDesk } from '../features/SampleDesk'
import { paperEdge } from '../features/geometry'
import { useIntake } from '../hooks/Intake'
import { useMedia } from '../hooks/useMedia'
import { useStudioMotion } from '../hooks/useStudioMotion'
import { FileDrop } from '../components/FileDrop'
import { PresentationExample } from '../features/PresentationExample'

const Landscape = memo(lazy(loadLandscape))
const MarginBranch = memo(lazy(async () => ({ default:(await loadLandscape()).MarginBranch })))
const Entrance = lazy(() => import('../features/sakura/Entrance').catch(() => ({
  // An unavailable effect must never prevent access to the document tools.
  default: () => null,
})))

function HomeEntrance({ active }: { active: boolean }) {
  // Changing the theme in place should never interrupt a visitor's work.
  const [activeOnArrival] = useState(active)
  return activeOnArrival ? <Entrance active={active} /> : null
}

export default function Landing() {
  const { hash, key } = useLocation()
  const sakura = useExperience() === 'sakura'
  const { preferences, reduced } = usePreferences()
  const active = sakura && !reduced && preferences.motion === 'system'
  return <Suspense fallback={<div aria-hidden="true" style={{
    height:'100svh', background:'var(--twilight) url(/art/sakura/fuji.webp) 83.5% center / cover',
  }} />}>
    <div>
      <Studio sakura={sakura} />
      {/* Replay on Home navigation without remounting the document or landscape. */}
      {window.location.pathname === '/' && !hash && <HomeEntrance key={key} active={active} />}
    </div>
  </Suspense>
}

function Studio({ sakura }: { sakura:boolean }) {
  const { setSource } = useIntake()
  const navigate = useNavigate()
  const compact = useMedia('(max-width: 767px)')
  const root = useRef<HTMLDivElement>(null)
  const [category, setCategory] = useState(0)
  const intake = useIntakeActions((source, target, draft) => {
    setSource(source)
    void navigate(draft ? '/workspace/transform?draft=' + encodeURIComponent(draft) :
      target && !demoMode ? '/workspace/transform?type=' + target : '/workspace')
  }, true)
  const jump = useStudioMotion(root, compact)
  const choose = useRegistration(root, category, setCategory)

  return <div className="studio" ref={root}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="masthead frame">
      <Link to="/" aria-label="Vertix home" className="brand-link"><Brand /></Link>
      <nav aria-label="Main">
        <a href="#example" onClick={jump}>How it works</a>
        {!compact&&<Link to="/presentations">Create Presentation</Link>}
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
          {!intake.uploadTarget && intake.message}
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
          <div role="tabpanel" id={'archive-' + category} aria-labelledby={'index-' + category}>
            <SampleDesk category={category} onUpload={() => intake.choose(transformationTargets[category])}
              uploadButton={intake.button(transformationTargets[category])} busy={intake.busy} transferring={!!intake.transfer && intake.uploadTarget === transformationTargets[category]}
              uploadError={intake.uploadTarget === transformationTargets[category] && intake.message} onExample={() => {
                setSource({ kind:'example' })
                void navigate('/workspace')
              }} />
          </div>
          {categories.map((item,i) => i !== category &&
            <div key={item.label} hidden role="tabpanel" id={'archive-' + i} aria-labelledby={'index-' + i} />)}
          <PresentationExample/>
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
