import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Activity, ArrowRight, Braces, ChevronDown, ChevronRight, CircleCheck, FileText, GitFork, LayoutGrid, PanelLeftClose, Search, Settings2, Sparkles, FileOutput, History } from 'lucide-react'
import { Menu, X } from 'lucide'
import { SearchCloseIcon, StateIcon } from '../components/StateIcon'
import { Brand } from '../components/Brand'
import { Presentation } from 'lucide-react'
import { Masthead } from '../components/Masthead'
import { LightSwitch } from '../components/LightSwitch'
import { Documents, DocumentSelect, Extraction, ReviewEditor } from '../features/DocumentTools'
import { Pipeline } from '../features/Pipeline'
import type { PipelineRun } from '../features/Pipeline'
import { Playground, Settings } from '../features/Configuration'
import { sampleDocuments } from '../fixtures/samples'
import { Dialog } from '../components/Dialog'
import { Library } from '../features/Library'
import { DocumentFlow } from '../features/DocumentFlow'
import { useWorkspaceDepth } from '../hooks/useWorkspaceDepth'
import { useIntake } from '../hooks/Intake'
import type { InputSource } from '../hooks/Intake'
import type { Document, Fields, Review } from '../services/contracts'
import { demoMode, errorMessage, liveService, onlineMode, serviceFor, uploadService } from '../services/workspace'
import { useAccount } from '../services/account'
import { guestIdentity, guestMode } from '../services/guest'
import { CloudLibrary, WorkspaceAccount } from '../features/CloudLibrary'

const DocumentHistory = lazy(() => import('../features/DocumentHistory'))
const Transformation = lazy(() => import('../features/Transformation'))
const Evaluation = lazy(() => import('../features/Evaluation'))

const screens = [
  { path: '', label: 'Workspace', icon: LayoutGrid, description: 'Your files, saved documents and recent activity.' },
  { path: 'new', label: 'Document Extraction', icon: FileText, description: 'Check details against your original source.' },
  { path: 'documents', label: 'Documents', icon: FileText, description: 'Open your files and browse the example documents.' },
  { path: 'pipeline', label: 'Processing logs', icon: GitFork, description: 'Inspect processing progress and stage messages.' },
  { path: 'extraction', label: 'Extracted details', icon: Braces, description: 'Check the details against the original document.' },
  ...(!demoMode ? [{ path:'transform', label:'Transform', icon:FileOutput, description:'Turn a source into an editable document.' },
    { path:'history', label:'Document history', icon:History, description:'Find, manage and reopen your generated documents.' }] : []),
  { path: 'review', label: 'Human Review', icon: CircleCheck, description: 'Check invoice totals and correct any details.' },
  { path: 'evaluation', label: 'Evaluation', icon: Activity, description: 'Explore example metrics using a synthetic evaluation dataset.' },
  ...(!onlineMode ? [{ path: 'playground', label: 'AI Playground', icon: Sparkles, description: 'Try a prompt with the local model.' }] : []),
  { path: 'settings', label: 'Settings', icon: Settings2, description: 'Manage interface preferences and view integration status.' },
]

const groups = [
  { label:'Library', paths:['','documents','history'] },
  { label:'Create', paths:['new','transform'] },
  { label:'Check', paths:['extraction','review'] },
]
const primaryPaths = groups.flatMap(group=>group.paths)

const route = (path: string) => '/workspace' + (path ? '/' + path : '')
const idle: PipelineRun = { status: 'idle', events: [] }

export default function Workspace() {
  const { session, recovery, ready } = useAccount()
  const {pathname}=useLocation()
  const isCreation=/^\/workspace\/(new|transform)\/?$/.test(pathname)
  if(onlineMode && !ready)return <p className="route-loading" role="status">Opening archive…</p>
  if(onlineMode && recovery)return <Navigate to="/reset-password" replace/>
  if(onlineMode && (!session?.user.email_confirmed_at || session.user.is_anonymous) && !isCreation)
    return <Navigate to="/login" state={{privateWorkspace:true}} replace/>
  return <WorkspaceContents />
}

function orientPicker(event:React.SyntheticEvent) {
  if (!(event.target instanceof HTMLSelectElement)) return
  const select = event.target
  const box = select.getBoundingClientRect()
  const below = window.innerHeight-box.bottom
  select.dataset.above = String(below < Math.min(select.options.length*44+16,320) && box.top > below)
}

function WorkspaceContents() {
  const workspace = useWorkspaceDepth()
  const { source, setSource } = useIntake()
  const [documents, setDocuments] = useState(() => source?.kind === 'file' ? [source.document, ...sampleDocuments] : sampleDocuments)
  const [selected, select] = useState(() => source?.kind === 'file' ? source.document.id : sampleDocuments[0].id)
  const [advanced, setAdvanced] = useState<boolean>()
  const [pipelineChoice, setPipelineChoice] = useState('')
  const [sample, setSample] = useState(sampleDocuments[0].id)
  const [sidebar, setSidebar] = useState(false)
  const [mobileNav, setMobileNav] = useState(false)
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLElement>(null)
  useEffect(()=>{
    if (!mobileNav) return
    menu.current?.querySelector<HTMLAnchorElement>('nav a')?.focus()
    function escape(event:KeyboardEvent) {
      if (event.key !== 'Escape' || window.document.querySelector('dialog:modal')) return
      setMobileNav(false)
      menuTrigger.current?.focus()
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[mobileNav])
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const pointerSearch = useRef(false)
  const [search, setSearch] = useState(false)
  const [query, setQuery] = useState('')
  const [run, setRun] = useState<PipelineRun>(idle)
  const [libraryError, setLibraryError] = useState('')
  const [activity, setActivity] = useState(['Workspace opened.'])
  const controller = useRef<AbortController>(null)
  const location = useLocation()
  const current = screens.find((screen) => route(screen.path) === location.pathname.replace(/\/$/, ''))
  const document = documents.find((doc) => doc.id === selected) ?? documents[0]
  const sampleDocument = documents.find((doc) => doc.kind === 'sample' && doc.id === sample) ?? documents.find((doc) => doc.kind === 'sample')
  const searchResults = [...screens, { path:'slides', label:'Presentation Studio', icon:Presentation }].filter(({ label }) => label.toLowerCase().includes(query.toLowerCase()))

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.isComposing ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog:modal'))) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        pointerSearch.current = false
        setSearch((open) => !open)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => { window.removeEventListener('keydown', shortcut); controller.current?.abort() }
  }, [])

  useEffect(() => {
    if (demoMode || (guestMode() && !guestIdentity())) return
    const request = new AbortController()
    void liveService.list(request.signal).then(saved => {
      setDocuments(existing => mergeDocuments(existing, saved))
    }, error => { if (!request.signal.aborted) setLibraryError(errorMessage(error, 'Could not load documents.')) })
    return () => request.abort()
  }, [])

  const focused = current?.path === 'new' || current?.path === 'transform'
  const currentFile = source?.kind === 'file' ? documents.find(item => item.id === source.document.id) : undefined
  useEffect(() => {
    if (source?.kind === 'file' && currentFile && currentFile !== source.document) setSource({kind:'file',document:currentFile})
  }, [currentFile,source,setSource])

  const reviewId = current?.path === 'review' && document?.kind === 'local' && !demoMode ? document.id : undefined
  useEffect(() => {
    if (!reviewId) return
    const request = new AbortController()
    void liveService.document(reviewId, request.signal).then(details => {
      setDocuments(items => items.map(item => item.id === reviewId ? { ...item, reviews:details.reviews } : item))
    }, error => { if (!request.signal.aborted) setLibraryError(errorMessage(error, 'Could not load review history.')) })
    return () => request.abort()
  }, [reviewId])

  const advancedOpen = advanced ?? Boolean(current && !primaryPaths.includes(current.path))

  function record(message: string) { setActivity((history) => [message, ...history].slice(0, 8)) }

  function mergeDocuments(preferred: Document[], others: Document[]) {
    const unique = new Map(others.map(doc => [doc.id, doc]))
    for (const doc of preferred) unique.set(doc.id, doc)
    return [...unique.values()].sort((a, b) => b.added.localeCompare(a.added))
  }

  function updateIntake(next: InputSource | null) {
    if (next?.kind === 'file') {
      setDocuments((currentDocuments) => mergeDocuments([next.document], currentDocuments))
      select(next.document.id)
      record('Added ' + next.document.name + '.')
    }
    if (next?.kind === 'example' && !documents.some((item) => item.kind === 'sample')) {
      setDocuments((currentDocuments) => [...currentDocuments, sampleDocuments[0]])
    }
    setSource(next)
  }

  async function upload(files: File[]) {
    const results = await Promise.allSettled(files.map((file) => uploadService.upload(file)))
    const added = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
    if (added.length) {
      setDocuments((currentDocuments) => mergeDocuments(added, currentDocuments))
      select(added[0].id)
      record(added.length + (added.length === 1 ? ' file added.' : ' files added.'))
    }
    return results.flatMap((result, i) => result.status === 'rejected' ? [files[i].name + ' — ' + (result.reason instanceof Error ? result.reason.message : 'File could not be read.')] : [])
  }

  async function remove(id: string) {
    const removed = documents.find((doc) => doc.id === id)
    if (removed?.kind === 'local' && !demoMode) await liveService.remove(id)
    setDocuments((currentDocuments) => currentDocuments.filter((doc) => doc.id !== id))
    if (source?.kind === 'file' && source.document.id === id) setSource(null)
    if (removed) record('Removed ' + removed.name + ' from the workspace.')
  }

  function edit(id: string, fields: Fields) {
    setDocuments((items) => items.map((item) => item.id === id ? { ...item, fields, status: 'Pending review' } : item))
  }

  async function saveReview(doc: Document, review: Review) {
    await serviceFor(doc).review(doc, review)
    if (doc.kind === 'local' && !demoMode) {
      const saved = await liveService.document(doc.id)
      setDocuments(items => items.map(item => item.id === doc.id ? { ...item, ...saved } : item))
    } else {
      setDocuments(items => items.map(item => item.id === doc.id
        ? { ...item, status:review.decision, fields:review.fields, reviews:[review, ...item.reviews] } : item))
    }
    record(review.decision + ' ' + doc.name + '.')
  }

  async function start(doc: Document, fail: boolean) {
    if (controller.current) return
    const task = new AbortController()
    controller.current = task
    setRun({ status:'running', events:[], documentId:doc.id })
    try {
      const result = await serviceFor(doc).process(doc, {
        signal: task.signal, simulateFailure: fail,
        onProgress: (event) => setRun((previous) => ({ ...previous, events: [...previous.events, event] })),
      })
      if (task.signal.aborted) return
      if (result.mode === 'live') {
        const saved = await liveService.document(doc.id, task.signal)
        setDocuments(items => items.map(item => item.id === doc.id ? { ...item, ...saved, reportVersion:crypto.randomUUID() } : item))
      }
      setRun(previous => ({ ...previous, status:'complete' }))
      record((result.mode === 'live' ? 'Processed ' : 'Completed simulation for ') + doc.name + '.')
    } catch (error) {
      if (task.signal.aborted) return
      setRun((previous) => ({ ...previous, status: 'error', error: errorMessage(error, 'Processing failed.') }))
      record('Processing stopped for ' + doc.name + '.')
    } finally {
      if (controller.current === task) controller.current = null
    }
  }

  const command = <button ref={searchTrigger} type="button" className="button command-button" aria-label="Search workspace" aria-haspopup="dialog" onClick={event => { pointerSearch.current = event.detail > 0; setSearch(true) }}><Search size={16} /><span>Search</span> <kbd>Ctrl K</kbd></button>
  return <div ref={workspace} data-focus={focused} onPointerDownCapture={orientPicker} onKeyDownCapture={orientPicker} data-page-kind={current?.path} data-section={['new','extraction','transform','review'].includes(current?.path ?? '') ? 'extraction' : 'library'} className={'workspace' + (sidebar ? ' workspace-collapsed' : '')}>
    <a href="#workspace-content" className="skip-link">Skip to workspace content</a>
    {!focused && <aside ref={menu} id="workspace-navigation" className={'workspace-sidebar' + (mobileNav ? ' sidebar-open' : '')}>
      <div className="workspace-brand">
        <Link to="/" aria-label="Vertix home"><Brand variant={sidebar ? 'icon' : 'nav'} /></Link>
        <button type="button" className="icon-button sidebar-toggle" aria-expanded={!sidebar} aria-label={sidebar ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSidebar(!sidebar)}><PanelLeftClose size={17} /></button>
      </div>
      <nav aria-label="Workspace navigation">
        {groups.flatMap(group => [
          <span className="workspace-sidebar-label" key={group.label}>{group.label}</span>,
          ...screens.filter(screen=>group.paths.includes(screen.path)).map(({path,label,icon:Icon})=>
            <NavLink end={!path} key={path} to={route(path)} title={label} onClick={()=>{setMobileNav(false);setQuery('')}}>
              <Icon size={18}/><span>{label}</span>
            </NavLink>),

        ])}
        <button type="button" className="advanced-toggle" aria-expanded={advancedOpen} aria-label="Advanced tools" onClick={() => setAdvanced(!advancedOpen)}>
          <ChevronDown size={17} /><span>Advanced tools</span>
        </button>
        {advancedOpen && screens.filter(({ path }) => !primaryPaths.includes(path)).map(({ path, label, icon: Icon }) => <NavLink key={path} to={route(path)} title={label} onClick={() => { setMobileNav(false); setQuery('') }}><Icon size={18} /><span>{label}</span></NavLink>)}
      </nav>
      <WorkspaceAccount />
    </aside>}
    <div className="workspace-main">
      {focused ? <Masthead>{command}</Masthead> : <header className="workspace-header">
        <button ref={menuTrigger} type="button" className="icon-button workspace-menu" aria-controls="workspace-navigation" aria-label="Toggle workspace navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)}><StateIcon icon={mobileNav ? X : Menu} size={19} /></button>
        <Link aria-label="Home" className="workspace-mobile-brand" to="/"><Brand/></Link>
        <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to={route('')}>Workspace</Link><ChevronRight size={13} /><span>{current?.path === '' ? 'Library' : current?.label ?? 'Page unavailable'}</span></nav>
        <LightSwitch />
        {command}
      </header>}
      <main data-page={current?.path} className="workspace-content" id="workspace-content">
        {!focused && current?.path !== '' && <div className="workspace-title"><div><h1>{current?.label ?? 'Page unavailable'}</h1><p>{current?.description ?? 'Choose a workspace page from the navigation.'}</p></div></div>}
        <div className="workspace-stack" key={location.pathname}>
          {libraryError && <p className="small" role="status">{libraryError}</p>}
          <Routes>
            <Route index element={<Library documents={documents} pick={select} activity={activity} />} />
            <Route path="new" element={<DocumentFlow documents={documents} edit={edit} save={saveReview} source={source?.kind === 'file' ? { ...source, document:currentFile ?? source.document } : source}
              update={updateIntake} review={select} run={run} start={(doc,fail) => { void start(doc,fail) }} example={documents.find(doc=>doc.kind==='sample')}/>}/>
            <Route path="documents" element={<><Documents documents={documents} selected={document} select={select} upload={upload} remove={remove} />{!demoMode && !onlineMode && <CloudLibrary selected={document} />}</>} />
            <Route path="pipeline" element={<Pipeline documents={documents} selected={demoMode ? sampleDocument : documents.find(doc => doc.id === (pipelineChoice || run.documentId)) ?? document} select={demoMode ? setSample : setPipelineChoice} run={run} start={(doc, fail) => { void start(doc, fail) }} />} />
            {!demoMode && <Route path="transform" element={<Suspense fallback={<p role="status">Opening transformation tools…</p>}>
              <Transformation documents={documents} selected={document} select={select} add={updateIntake} />
            </Suspense>} />}
            {!demoMode && <Route path="history" element={<Suspense fallback={<p role="status">Opening document history…</p>}>
              <DocumentHistory />
            </Suspense>} />}
            <Route path="extraction" element={<><DocumentSelect documents={documents} selected={document} select={select} />{document ? <Extraction key={document.id} document={document} run={run} start={() => { void start(document, false) }} edit={(fields) => edit(document.id, fields)} /> : <p className="empty-state">Add a document to inspect its details.</p>}</>} />
            <Route path="review" element={<><DocumentSelect documents={documents} selected={document} select={select} />{document ? <ReviewEditor key={document.id} document={document} save={(review) => saveReview(document, review)} /> : <p className="empty-state">Choose a synthetic document to review.</p>}</>} />
            <Route path="evaluation" element={<Suspense fallback={<p role="status">Opening evaluation…</p>}><Evaluation /></Suspense>} />
            {!onlineMode && <Route path="playground" element={<Playground />} />}
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Link className="text-link" to={route('')}>Return to overview</Link>} />
          </Routes>
        </div>
      </main>
    </div>
    {search && <Dialog trigger={searchTrigger} title="Go to a workspace page" closeIcon={<SearchCloseIcon animate={pointerSearch.current} />} onClose={() => { setSearch(false); setQuery('') }}>
      <label className="field-icon"><Search size={16} /><input type="search" aria-label="Search workspace pages" placeholder="Type a page name" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <ul className="command-results">{searchResults.map(({ path, label, icon: Icon }) => <li key={path}><Link to={path === 'slides' ? '/presentations' : route(path)} state={path==='slides'?{cinematic:'breakaway'}:undefined} onClick={() => { setSearch(false); setQuery('') }}><Icon size={17} /> {label}<ArrowRight size={14} /></Link></li>)}</ul>
      {!searchResults.length && <p className="empty-state">No matching workspace pages.</p>}
    </Dialog>}
  </div>
}
