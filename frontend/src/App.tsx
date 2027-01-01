import { lazy, Suspense, useLayoutEffect, useEffect, useSyncExternalStore } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { PreferencesProvider } from './hooks/Preferences'
import { IntakeProvider } from './hooks/Intake'
import { Toasts } from './components/Motion'
import { onlineGeneration, onlineMode, subscribeOnline } from './services/onlineSession'

import { readLight, setLight } from './components/LightSwitch'

import { GuestNotice } from './components/GuestNotice'
import './styles/productIdentity.css'
import './styles/handheld.css'
import { Signature } from './flagship/Signature'
const Crossing = lazy(()=>import('./flagship/Crossing'))
const Home = lazy(() => import('./pages/Home'))
const Landing = lazy(() => import('./pages/Landing'))
const Gateway = lazy(() => import('./features/gateway/Gateway'))
const Workspace = lazy(() => import('./pages/Workspace'))
const Auth = lazy(() => import('./pages/Auth'))
const PresentationStudio = lazy(() => import('./features/presentations/PresentationStudio'))

function RouteScroll() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const anchor = document.getElementById(window.location.hash.slice(1))
    if (anchor) anchor.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname,hash])
  return null
}

function AppRoutes() {
  const { pathname, hash } = useLocation()
  const archiveAnchor = hash === '#example' || hash === '#main'
  const archived = pathname.startsWith('/archive') || (pathname === '/' && archiveAnchor)
  useLayoutEffect(() => {
    if (!archived) return setLight(readLight())
    let theme = 'sakura'
    try { if (localStorage.getItem('vertix-experience') === 'bauhaus') theme = 'bauhaus' } catch { /* No storage */ }
    document.documentElement.dataset.experience = theme
    return () => setLight(readLight())
  }, [archived])
  return <><Signature/><Suspense fallback={<p className="route-loading" role="status">Opening Vertix…</p>}>
    <RouteScroll />
    <Routes>
      <Route path="/" element={archiveAnchor ? <Landing /> : <Crossing />}/>
      <Route path="/atlas" element={<Home />} />
      <Route path="/archive/entrance" element={<Gateway />} />
      <Route path="/archive" element={<Landing />} />
      <Route path="/workspace/*" element={<Workspace />} />
      <Route path="/presentations" element={<PresentationStudio />} />
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/signup" element={<Auth mode="signup" />} />
      <Route path="/reset-password" element={<Auth mode="reset" />} />
      <Route path="*" element={<div className="route-loading"><h1>Page unavailable</h1><Link to="/" className="text-link">Return to Vertix</Link></div>} />
    </Routes>
  </Suspense></>
}

export function App() {
  const identity = useSyncExternalStore(subscribeOnline, onlineGeneration)
  useEffect(() => {
    if (onlineMode) void import('./services/account')
  }, [])
  return <PreferencesProvider><IntakeProvider key={identity}><AppRoutes /><GuestNotice/><Toasts /></IntakeProvider></PreferencesProvider>
}