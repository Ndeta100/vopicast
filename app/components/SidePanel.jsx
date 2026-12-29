import { MessageSquare, SlidersVertical, Sparkles } from 'lucide-react'

const tabs = {
  controls: ['Controls', SlidersVertical],
  chat: ['Chat', MessageSquare],
  assistant: ['Assistant', Sparkles],
}
// Every tab stays loaded, so switching never loses a message or a half-typed question.
export function SidePanel({ tab, setTab, unread, children }) {
  return (
    <aside>
      <div className="tabs" role="tablist">
        {Object.entries(tabs).map(([id, [name, Icon]]) => (
          <button
            key={id}
            id={'tab-' + id}
            role="tab"
            aria-selected={tab === id}
            aria-controls={'panel-' + id}
            onClick={() => setTab(id)}
          >
            <Icon />
            {name}
            {id === 'chat' && unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}
          </button>
        ))}
      </div>
      {Object.keys(tabs).map((id) => (
        <div
          key={id}
          className="tab"
          id={'panel-' + id}
          role="tabpanel"
          aria-labelledby={'tab-' + id}
          hidden={tab !== id}
        >
          {children[id]}
        </div>
      ))}
    </aside>
  )
}
