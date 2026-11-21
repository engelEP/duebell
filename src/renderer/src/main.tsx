import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from '@/components/toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { App } from './App'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing root element.')

createRoot(root).render(
  <StrictMode>
    <TooltipProvider delayDuration={400}>
      <App />
      <Toaster />
    </TooltipProvider>
  </StrictMode>
)
