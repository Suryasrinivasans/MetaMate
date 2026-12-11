import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/common/styles/global.css'
import { Gallery } from '@/dev/Gallery'

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><Gallery /></StrictMode>)
