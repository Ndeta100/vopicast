const Anthropic = require('@anthropic-ai/sdk').default
const OpenAI = require('openai').default
const { toResponseInputItems } = require('openai/lib/responses/ResponseInputItems')
const { tools, guide } = require('./tools.cjs')
const { signIn, createSession, SignInError, explainSignIn } = require('./chatgpt.cjs')

const STEPS = 24
const TURNS = 40
const connection = { timeout: 60000, maxRetries: 1 }

function claude(apiKey, options) {
  const model = 'claude-opus-5-6'
  const client = new Anthropic({
    ...connection,
    // Set here, so a stray environment variable can never send the key somewhere else.
    baseURL: 'https://api.anthropic.com',
    ...options,
    apiKey,
  })
  // After another model takes over mid-answer, its predecessor's unfinished steps are not sent back.
  function replay(content) {
    const last = content.findLastIndex((block) => block.type === 'fallback')
    return content.filter((block, i) => i >= last || ['text', 'fallback'].includes(block.type))
  }
  return {
    errors: Anthropic,
    check: () => client.models.retrieve(model),
    user: (text) => ({ role: 'user', content: text }),
    async step(history, signal) {
      const reply = await client.beta.messages.create(
        {
          model,
          max_tokens: 16000,
          // If a safety check declines a harmless request, a second model answers it.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low' },
          cache_control: { type: 'ephemeral' },
          system: guide,
          tools: tools.map(({ name, description, schema }) => ({
            name,
            description,
            strict: true,
            input_schema: schema,
          })),
          messages: history,
        },
        { signal },
      )
      if (!['end_turn', 'tool_use'].includes(reply.stop_reason)) return { stopped: true }
      const blocks = replay(reply.content)
      return {
        add: [{ role: 'assistant', content: blocks }],
        text: blocks
          .filter((block) => block.type === 'text')
          .map((block) => block.text)
          .join('')
          .trim(),
        calls:
          reply.stop_reason === 'tool_use'
            ? blocks.filter((block) => block.type === 'tool_use')
            : [],
      }
    },
    results: (done) => [
      {
        role: 'user',
        content: done.map(({ call, ok, note }) => ({
          type: 'tool_result',
          tool_use_id: call.id,
          content: note,
          is_error: !ok,
        })),
      },
    ],
  }
}

// Turns an OpenAI answer into what the conversation needs.
const read = (output) => ({
  add: toResponseInputItems(output),
  text: output
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content)
    .map((part) => part.text || '')
    .join('')
    .trim(),
  calls: output
    .filter((item) => item.type === 'function_call')
    .map((item) => ({ id: item.call_id, name: item.name, input: JSON.parse(item.arguments) })),
})

function openai(apiKey, options) {
  const model = 'gpt-6.2-sol'
  const client = new OpenAI({
    ...connection,
    baseURL: 'https://api.openai.com/v1',
    ...options,
    apiKey,
  })
  return {
    errors: OpenAI,
    check: () => client.models.retrieve(model),
    user: (text) => ({ role: 'user', content: text }),
    async step(history, signal) {
      const reply = await client.responses.create(
        {
          model,
          store: false,
          include: ['reasoning.encrypted_content'],
          reasoning: { effort: 'low' },
          instructions: guide,
          tools: tools.map(({ name, description, schema }) => ({
            type: 'function',
            name,
            description,
            strict: true,
            parameters: schema,
          })),
          input: history,
        },
        { signal },
      )
      if (reply.status !== 'completed') return { stopped: true }
      return read(reply.output)
    },
    results: (done) =>
      done.map(({ call, note }) => ({
        type: 'function_call_output',
        call_id: call.id,
        output: note,
      })),
  }
}

const PLAN_MODELS = ['gpt-6.2-sol', 'gpt-6.1-sol']

// The same service as OpenAI above, paid by the person's ChatGPT plan. That route only streams,
// keeps nothing, and wants functions grouped under a name.
function chatgpt(token, options) {
  const client = new OpenAI({
    ...connection,
    baseURL: 'https://api.openai.com/v1',
    ...options,
    apiKey: token,
  })
  let model
  async function choose() {
    const { models = [] } = await client.get('/models')
    const offered = models.filter((m) => m.visibility === 'list').map((m) => m.slug)
    model = PLAN_MODELS.find((name) => offered.includes(name)) || offered[0]
    if (!model) throw new SignInError('unavailable')
  }
  return {
    ...openai('unused', options),
    check: choose,
    async step(history, signal, write) {
      if (!model) await choose()
      const stream = await client.responses.create(
        {
          model,
          store: false,
          stream: true,
          include: ['reasoning.encrypted_content'],
          reasoning: { effort: 'low' },
          instructions: guide,
          tools: [
            {
              type: 'namespace',
              name: 'vopicast',
              description: 'Controls the streaming studio.',
              tools: tools.map(({ name, description, schema }) => ({
                type: 'function',
                name,
                description,
                strict: true,
                parameters: schema,
              })),
            },
          ],
          input: history,
        },
        { signal },
      )
      const output = []
      let finished = false,
        text = ''
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') write?.((text += event.delta))
        else if (event.type === 'response.output_item.done') output.push(event.item)
        else if (event.type === 'response.completed') finished = true
        else if (event.type === 'response.failed')
          throw Object.assign(Error('failed'), { code: event.response.error?.code })
      }
      return finished ? read(output) : { stopped: true }
    },
  }
}

const providers = {
  chatgpt: { name: 'ChatGPT', create: chatgpt, keys: 'https://chatgpt.com/settings/usage' },
  claude: { name: 'Claude', create: claude, keys: 'https://platform.claude.com/settings/keys' },
  openai: { name: 'OpenAI', create: openai, keys: 'https://platform.openai.com/api-keys' },
}

// Say what to do about a failure. Never repeat provider text, which can contain part of the key.
function explain(error, { errors }, name) {
  const cause = error instanceof SignInError ? error : error?.cause
  if (cause instanceof SignInError) return explainSignIn(cause)
  if (name === 'ChatGPT') {
    if (error?.code === 'subscription_sharing_usage_limit_exceeded')
      return 'You have reached your ChatGPT usage limit. Press Manage usage to see it.'
    if (error?.code === 'subscription_sharing_user_not_eligible')
      return 'This ChatGPT account cannot be used in other apps. Use an API key instead.'
    if (error instanceof errors.AuthenticationError)
      return 'ChatGPT did not accept your sign-in. Press Disconnect, then sign in again.'
    if (error instanceof errors.PermissionDeniedError)
      return 'ChatGPT does not allow this for your account or country.'
  }
  if (error instanceof errors.AuthenticationError)
    return `${name} did not accept this key. Copy it again and paste the whole key.`
  if (error instanceof errors.PermissionDeniedError || error instanceof errors.NotFoundError)
    return `This ${name} key is not allowed to use the assistant's model.`
  if (error instanceof errors.RateLimitError)
    return `${name} is busy or your account is out of credit. Check your credit, or wait a minute.`
  if (error instanceof errors.BadRequestError)
    return `${name} could not take that request. Check that your account has credit.`
  if (error instanceof errors.APIConnectionError)
    return `Could not reach ${name}. Check your internet connection.`
  return `${name} had a problem. Try again in a moment.`
}

// One conversation. History only ever grows, and a failed question leaves no trace in it.
function createConversation(id, key, options) {
  const { name, create } = providers[id]
  const provider = create(key, options)
  let history = [],
    turns = 0
  return {
    explain: (error) => explain(error, provider, name),
    async check() {
      try {
        await provider.check()
      } catch (error) {
        // Some keys may answer questions but not read model details.
        if (!(error instanceof provider.errors.PermissionDeniedError)) throw error
      }
    },
    async ask(text, run, signal, write) {
      // A fresh start now and then keeps long sessions quick and cheap.
      if (++turns > TURNS) {
        history = []
        turns = 1
      }
      const next = [...history, provider.user(text)]
      for (let i = 0; i < STEPS; i++) {
        const reply = await provider.step(next, signal, write)
        // A stopped stream can end as if it were only short.
        signal?.throwIfAborted()
        if (reply.stopped) return 'I could not finish that. Try asking in a different way.'
        next.push(...reply.add)
        if (!reply.calls.length) {
          history = next
          return reply.text || 'Done.'
        }
        const done = []
        // In order, so “turn on my camera and show it” works.
        for (const call of reply.calls) done.push({ call, ...(await run(call.name, call.input)) })
        next.push(...provider.results(done))
      }
      return 'That took too many steps. Try asking for one thing at a time.'
    },
  }
}

module.exports = { providers, createConversation, signIn, createSession, explainSignIn }
