import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self-hosted, because the app has to work with no network. Plex Sans carries
// the prose, Plex Mono every figure — see docs/REDESIGN-PLAN.md.
import '@fontsource-variable/ibm-plex-sans'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
