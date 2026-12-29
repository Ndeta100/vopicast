import { useEffect, useRef } from 'react'
import { describe, perform } from './actions.mjs'
import { cardFor, reason } from './cards.mjs'
import { createConversation } from './conversation.mjs'

const failed = { ok: false, note: 'Could not connect. Try again.' }

// Talks to the desktop process, which keeps the key and the connection to Claude or OpenAI.
// `latest` always holds the studio as it is now, so this object never has to change.
function createAssistant(latest) {
  const talk = createConversation()
  const { read, set, begin } = talk
  const service = () => latest.current.desktop.assistant
  const say = (text) => latest.current.say(text)
  let waiting = null

  // Resolves when the person presses a button.
  const confirm = (text) =>
    new Promise((resolve) => {
      waiting?.(false)
      const answer = (value) => {
        if (waiting === answer) waiting = null
        set({ question: null })
        resolve(value)
      }
      waiting = answer
      set({ question: { text, answer } })
      // The person may be in another tab, a game or the Claude app.
      latest.current.reveal()
      service().attention()
      setTimeout(() => waiting === answer && answer(false), 115000)
    })
  async function act({ id, name, input }) {
    if (name === 'get_studio')
      return service().result({
        id,
        ok: true,
        note: JSON.stringify(describe(latest.current.studio)),
      })
    talk.settle()
    const card = cardFor(name, input, latest.current.studio)
    const key = card && talk.add({ from: 'action', state: 'doing', card })
    const result = await perform(name, input, { ...latest.current.studio, confirm }).catch(() => ({
      ok: false,
      note: 'That did not work.',
    }))
    if (key) talk.change(key, { state: result.ok ? 'done' : 'failed', note: reason(result.note) })
    service().result({ id, ...result })
  }
  async function connect(attempt, id) {
    const result = await attempt().catch(() => failed)
    if (result.ok) begin(id)
    return result
  }

  return {
    ...talk,
    studio: () => latest.current.studio,
    listen() {
      service()
        .status()
        .then((provider) => set({ provider }))
        .catch(() => {})
      const stops = [service().onRun(act), service().onText(talk.write)]
      return () => stops.forEach((stop) => stop())
    },
    async ask(text) {
      if (read().busy) return
      talk.add({ from: 'me', text })
      set({ welcome: false, busy: true })
      const state = JSON.stringify(describe(latest.current.studio))
      const reply = await service()
        .ask(`${text}\n\n<studio_state>${state}</studio_state>`)
        .catch(() => ({ ok: false, note: 'The assistant did not answer. Try again.' }))
      waiting?.(false)
      if (reply.ok) talk.finish(reply.note)
      else {
        talk.settle()
        const stopped = reply.note === 'Stopped.'
        talk.add(
          stopped
            ? { from: 'note', text: reply.note }
            : { from: 'problem', text: reply.note, retry: text },
        )
      }
      set({ busy: false })
    },
    // Opens the conversation with the start of a sentence, ready to be finished.
    suggest(text) {
      latest.current.reveal()
      set({ prefill: { text } })
    },
    stop: () => service().stop(),
    dismissWelcome: () => set({ welcome: false }),
    openPage: (id) => service().page(id),
    cancelSignIn: () => service().cancelSignIn(),
    async signIn() {
      const result = await connect(() => service().signIn(), 'chatgpt')
      if (result.ok) set({ welcome: true })
      return result
    },
    async useClaudeApp() {
      const known = read().provider
      const result = await connect(() => service().claudeApp(), 'claude-app')
      if (!result.ok && known) say(result.note)
      return result
    },
    connect: (id, key) => connect(() => service().connect({ provider: id, key }), id),
    async restart() {
      waiting?.(false)
      await service()
        .clear()
        .catch(() => {})
      set({ lines: [], question: null, welcome: false })
    },
    async disconnect() {
      const { provider } = read()
      waiting?.(false)
      const ended = await service()
        .forget()
        .catch(() => false)
      begin('')
      if (provider === 'chatgpt' && !ended)
        say('Signed out here. To be sure, also remove Vopicast in ChatGPT settings.')
    },
  }
}

export function useAssistant(props) {
  const latest = useRef(props)
  latest.current = props
  const assistant = useRef(null)
  assistant.current ??= createAssistant(latest)
  const service = props.desktop?.assistant
  useEffect(() => (service ? assistant.current.listen() : undefined), [service])
  return assistant.current
}
