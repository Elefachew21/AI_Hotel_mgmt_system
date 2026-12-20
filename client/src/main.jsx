
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'

const manropeStylesheet = document.getElementById('manrope-stylesheet')
if (manropeStylesheet) manropeStylesheet.rel = 'stylesheet'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
