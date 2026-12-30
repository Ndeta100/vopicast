// Builds the two files the desktop app runs: the window and the assistant's connection code.
import { rolldown } from 'rolldown'
import fs from 'node:fs'
import zlib from 'node:zlib'

const styles = [
  'theme',
  'base',
  'stage',
  'scenes',
  'panels',
  'camera',
  'assistant',
  'dialogs',
  'golive',
  'editor',
  'responsive',
]

async function bundle(input, options, output) {
  const build = await rolldown({
    input,
    onLog(level, log, handler) {
      if (log.code !== 'MODULE_LEVEL_DIRECTIVE') handler(level, log)
    },
    ...options,
  })
  try {
    return (await build.generate({ minify: true, ...output })).output[0].code
  } finally {
    await build.close()
  }
}

async function buildWindow() {
  const code = await bundle(
    'scripts/preview-entry.jsx',
    {
      platform: 'browser',
      transform: {
        jsx: { runtime: 'automatic' },
        define: { 'process.env.NODE_ENV': '"production"' },
      },
    },
    { format: 'iife' },
  )
  const noise = 'node_modules/@sapphi-red/web-noise-suppressor/dist/'
  const assets = JSON.stringify({
    processor: fs.readFileSync(noise + 'rnnoise/workletProcessor.js', 'utf8'),
    wasm: fs.readFileSync(noise + 'rnnoise.wasm', 'base64'),
  })
  const css = styles.map((name) => fs.readFileSync(`app/styles/${name}.css`, 'utf8')).join('\n')
  fs.writeFileSync(
    'Vopicast.html',
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Vopicast</title><style>' +
      css +
      '</style><div id="root"></div><script>' +
      ('window.vopicastNoise=' + assets + ';' + code).replaceAll(/<\/script/gi, '<\\/script') +
      '</script></html>',
  )
}

// Finds people in the camera picture. Loaded only when someone hides their background.
async function buildPerson() {
  const code = await bundle(
    'app/media/person-worker.mjs',
    { platform: 'browser' },
    { format: 'esm', codeSplitting: false },
  )
  fs.mkdirSync('build', { recursive: true })
  fs.writeFileSync('build/person.js', code)
  const runtime = 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
  fs.copyFileSync(runtime, 'build/person.wasm')
  fs.copyFileSync('assets/person.onnx', 'build/person.onnx')
}

// The Claude and OpenAI libraries are hundreds of small files, which takes seconds to load.
async function buildAssistant() {
  const code = await bundle(
    'desktop/assistant/providers.cjs',
    { platform: 'node' },
    { format: 'cjs', codeSplitting: false },
  )
  fs.mkdirSync('build', { recursive: true })
  fs.writeFileSync('build/assistant.cjs', code)
}

// A plain zip without compression, which is all the extension needs.
function zip(files) {
  const parts = [],
    index = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text)
    const label = Buffer.from(name)
    const facts = Buffer.alloc(26)
    facts.writeUInt16LE(20, 0)
    facts.writeUInt16LE(0x21, 8) // 1 January 1980
    facts.writeUInt32LE(zlib.crc32(data), 10)
    facts.writeUInt32LE(data.length, 14)
    facts.writeUInt32LE(data.length, 18)
    facts.writeUInt16LE(label.length, 22)
    parts.push(Buffer.from('PK\x03\x04'), facts, label, data)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    index.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), facts, tail, label)
    at += 30 + label.length + data.length
  }
  const list = Buffer.concat(index)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  const count = Object.keys(files).length
  end.writeUInt16LE(count, 8)
  end.writeUInt16LE(count, 10)
  end.writeUInt32LE(list.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, list, end])
}

// One file that the Claude app opens and installs. It includes everything it needs.
async function buildExtension() {
  const code = await bundle(
    'integrations/claude-app.mjs',
    { platform: 'node' },
    { format: 'cjs', codeSplitting: false },
  )
  const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  const manifest = {
    manifest_version: '0.3',
    name: 'vopicast',
    display_name: 'Vopicast',
    version,
    description: 'Control your stream and recording by asking. Vopicast must be open on this PC.',
    author: { name: 'Vopiqo' },
    server: {
      type: 'node',
      entry_point: 'server.cjs',
      mcp_config: { command: 'node', args: ['${__dirname}/server.cjs'] },
    },
    compatibility: { platforms: ['win32'] },
  }
  fs.mkdirSync('build', { recursive: true })
  fs.writeFileSync('build/claude-app.cjs', code)
  fs.writeFileSync(
    'build/Vopicast.mcpb',
    zip({ 'manifest.json': JSON.stringify(manifest, null, 2), 'server.cjs': code }),
  )
}

await Promise.all([buildWindow(), buildPerson(), buildAssistant(), buildExtension()])
