import '@fontsource-variable/archivo'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/newsreader/standard-italic.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import 'lenis/dist/lenis.css'
import './styles/base.css'
import './styles/landing.css'
import './styles/workspace.css'
import './styles/experience.css'
import './styles/motion.css'
import './styles/desks.css'
import './styles/atlas.css'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { App } from './App'

const router = createBrowserRouter([{ path:'*', element:<App /> }])
createRoot(document.getElementById('root')!).render(<RouterProvider router={router}/>)
