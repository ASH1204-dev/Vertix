import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { PreferencesProvider } from './hooks/Preferences'
import { IntakeProvider } from './hooks/Intake'
import { Toasts } from './components/Motion'
import { onlineGeneration, onlineMode, subscribeOnline } from './services/onlineSession'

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
  const { hash } = useLocation()
  return <Suspense fallback={<p className="route-loading" role="status">Opening Vertix…</p>}>
    <RouteScroll />
    <Routes>
      <Route path="/" element={hash ? <Landing /> : <Suspense fallback={<div style={{background:'black',height:'100svh'}}/>}><Gateway/></Suspense>} />
      <Route path="/archive" element={<Landing />} />
      <Route path="/workspace/*" element={<Workspace />} />
      <Route path="/presentations" element={<PresentationStudio />} />
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/signup" element={<Auth mode="signup" />} />
      <Route path="/reset-password" element={<Auth mode="reset" />} />
      <Route path="*" element={<div className="route-loading"><h1>Page unavailable</h1><Link to="/" className="text-link">Return to Vertix</Link></div>} />
    </Routes>
  </Suspense>
}

export function App() {
  const identity = useSyncExternalStore(subscribeOnline, onlineGeneration)
  useEffect(() => {
    if (onlineMode) void import('./services/account')
  }, [])
  return <PreferencesProvider><IntakeProvider key={identity}><AppRoutes /><Toasts /></IntakeProvider></PreferencesProvider>
}
