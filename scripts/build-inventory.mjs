// Builds the C++ helpers with Microsoft's compiler, or with MinGW through VOPICAST_MINGW.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

process.chdir(path.resolve(import.meta.dirname, '..'))
const small = ['dxgi', 'ole32', 'uuid', 'avrt', 'shell32']
const programs = {
  inventory: ['desktop/capture/inventory.cpp', small],
  wasapi: ['desktop/capture/wasapi.cpp', small],
  // Takes over a live stream when the window fails, see docs/broadcasting.
  broadcaster: [
    'desktop/broadcast/broadcaster.cpp',
    [
      ...['d3d11', 'dxgi', 'd3dcompiler', 'mfplat', 'mf', 'mfreadwrite', 'mfuuid', 'ole32'],
      ...['oleaut32', 'uuid', 'avrt', 'runtimeobject', 'strmiids', 'gdi32', 'user32'],
    ],
  ],
}
const headers = ['desktop/broadcast', 'desktop/capture'].flatMap((folder) =>
  readdirSync(folder)
    .filter((file) => file.endsWith('.h'))
    .map((file) => folder + '/' + file),
)
const changed = (file) => statSync(file, { throwIfNoEntry: false })?.mtimeMs
const windows = ['_WIN32_WINNT=0x0A00', 'NTDDI_VERSION=0x0A000007']

for (const [name, [source, libraries]] of Object.entries(programs)) {
  const output = 'build/' + name + '.exe'
  const from = [source, ...headers, import.meta.filename]
  if (changed(output) >= Math.max(...from.map(changed))) continue

  mkdirSync('build', { recursive: true })
  const mingw = process.env.VOPICAST_MINGW
  try {
    if (mingw)
      execFileSync(
        mingw,
        [
          ...['-std=c++17', '-Wall', '-O2', '-static'],
          ...(name === 'broadcaster' ? ['-municode'] : []),
          ...windows.map((value) => '-D' + value),
          ...[source, '-o', output],
          ...libraries.map((library) => '-l' + library.replace('d3dcompiler', 'd3dcompiler_47')),
        ],
        { stdio: 'inherit' },
      )
    else if (process.platform === 'win32')
      execFileSync(
        'cl.exe',
        [
          ...['/nologo', '/std:c++17', '/EHsc', '/O2', '/MT', '/W3', '/utf-8'],
          ...windows.map((value) => '/D' + value),
          ...['/Fobuild/' + name + '.obj', '/Fe' + output, source],
          ...libraries.map((library) => library + '.lib'),
        ],
        { stdio: 'inherit' },
      )
    else throw Object.assign(Error('Windows compiler required'), { code: 'ENOENT' })
  } catch (error) {
    if (error.code !== 'ENOENT' || process.argv.includes('--required')) throw error
    console.warn('Native helpers skipped. Use an x64 Developer Prompt or set VOPICAST_MINGW.')
  }
}
