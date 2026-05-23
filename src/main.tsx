import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { closeOtherMytabPages } from './lib/chrome-tabs'

const rootElement = document.getElementById('root')!

closeOtherMytabPages()
  .finally(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
