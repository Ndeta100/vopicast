import './styles/theme.css'
import './styles/base.css'
import './styles/stage.css'
import './styles/scenes.css'
import './styles/panels.css'
import './styles/assistant.css'
import './styles/dialogs.css'
import './styles/golive.css'
import './styles/editor.css'
import './styles/responsive.css'
export const metadata = { title: 'Vopicast' }
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
