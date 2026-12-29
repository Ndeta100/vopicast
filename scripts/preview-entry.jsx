import { createRoot } from 'react-dom/client'
import Studio from '../app/page'
// Faults that do not stop the window still belong in the problem log.
const note = (error) => window.studio?.problem(String(error?.stack || error))
window.addEventListener('error', ({ error, message }) => note(error || message))
window.addEventListener('unhandledrejection', ({ reason }) => note(reason))

createRoot(document.getElementById('root')).render(<Studio />)
