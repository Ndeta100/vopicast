// The Vopicast extension for the Claude app. Claude starts it, and it passes requests to the open studio.
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { readdir, readFile } from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import assistant from '../desktop/assistant/tools.cjs'

const CLOSED =
  'Vopicast is not connected. Ask the person to open Vopicast, choose the Assistant tab and connect the Claude app.'
const state = {
  name: 'get_studio',
  description:
    'See the current scene, sources, volumes, settings and whether a stream or recording is running. Use it before changing anything.',
  schema: { type: 'object', properties: {}, additionalProperties: false },
}

// Windows keeps the files of the Microsoft Store version in a folder of its own.
async function connection() {
  const read = async (...folder) =>
    JSON.parse(await readFile(path.join(...folder, 'vopicast', 'control.json'), 'utf8'))
  try {
    return await read(process.env.APPDATA)
  } catch (error) {
    const packages = path.join(process.env.LOCALAPPDATA || '', 'Packages')
    const names = await readdir(packages).catch(() => [])
    const store = names.find((name) => name.includes('Vopicast'))
    if (!store) throw error
    return read(packages, store, 'LocalCache', 'Roaming')
  }
}

async function ask(name, input) {
  const { pipe, token } = await connection()
  return new Promise((resolve, reject) => {
    const socket = net.connect(pipe)
    let text = ''
    // The studio itself waits two minutes for the person to answer a question.
    socket.setTimeout(130000, () => socket.destroy(Error('No answer')))
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(JSON.stringify({ token, name, input }) + '\n'))
    socket.on('data', (data) => (text += data))
    socket.on('error', reject)
    socket.on('close', () => {
      try {
        resolve(JSON.parse(text))
      } catch (error) {
        reject(error)
      }
    })
  })
}

const server = new Server(
  { name: 'vopicast', version: '1.0.0' },
  {
    capabilities: { tools: {} },
    instructions: `Controls Vopicast, a streaming and recording app that is open on this PC. Call get_studio first. While the person is live, Vopicast itself asks them before anything risky, so tell them to look at the Vopicast window.\n\n${assistant.facts}`,
  },
)
server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: [state, ...assistant.tools].map(({ name, description, schema }) => ({
    name,
    description,
    inputSchema: schema,
    annotations: {
      readOnlyHint: name === state.name,
      destructiveHint: name === 'control_output',
      openWorldHint: false,
    },
  })),
}))
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const known = params.name === state.name || assistant.tools.some((t) => t.name === params.name)
  const { ok, note } = known
    ? await ask(params.name, params.arguments).catch(() => ({ ok: false, note: CLOSED }))
    : { ok: false, note: 'Unknown action.' }
  return { content: [{ type: 'text', text: String(note) }], isError: !ok }
})
server.connect(new StdioServerTransport())
