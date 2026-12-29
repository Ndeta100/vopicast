// The conversation lives outside React, so a reply that is being written only redraws its own line
// and never the studio around it.
const MOST_LINES = 80
const empty = { lines: [], busy: false, question: null, welcome: false }

export function createConversation() {
  let state = { provider: '', prefill: null, ...empty }
  let count = 0
  let writing = 0
  const listeners = new Set()
  const set = (patch) => {
    state = { ...state, ...patch }
    listeners.forEach((fn) => fn())
  }
  const change = (key, patch) =>
    set({ lines: state.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) })
  function add(line) {
    const key = ++count
    set({ lines: [...state.lines, { ...line, key }].slice(-MOST_LINES) })
    return key
  }
  return {
    subscribe: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    read: () => state,
    set,
    add,
    change,
    begin: (provider) => set({ provider, ...empty }),
    // Text arrives as everything written so far. Each new part is kept apart, so it can fade in.
    write(text) {
      const line = writing && state.lines.find(({ key }) => key === writing)
      if (!line) {
        if (text.trim()) writing = add({ from: 'assistant', text, parts: [text] })
      } else if (!text.startsWith(line.text)) change(writing, { text, parts: [text] })
      else if (text.length > line.text.length)
        change(writing, { text, parts: [...line.parts, text.slice(line.text.length)] })
    },
    // What comes next starts on a line of its own.
    settle() {
      if (writing) change(writing, { parts: null })
      writing = 0
    },
    finish(text) {
      if (writing) change(writing, { text, parts: null })
      else add({ from: 'assistant', text })
      writing = 0
    },
  }
}
