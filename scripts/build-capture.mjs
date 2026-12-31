// Builds the small screen helper with the C# compiler that is part of every Windows.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import path from 'node:path'

if (process.platform !== 'win32') {
  console.log('The screen helper can only be built on Windows. Vopicast works without it.')
  process.exit(0)
}
const root = path.resolve(import.meta.dirname, '..')
const windows = process.env.SystemRoot
const net = path.join(windows, 'Microsoft.NET', 'Framework64', 'v4.0.30319')
const meta = path.join(windows, 'System32', 'WinMetadata')
const source = path.join(root, 'desktop', 'capture')
mkdirSync(path.join(root, 'build'), { recursive: true })
// Windows cannot replace the helper while Vopicast is sharing a screen, so only do it when needed.
const output = path.join(root, 'build', 'screen-helper.exe')
const changed = (file) => statSync(file).mtimeMs
const programs = ['ScreenHelper.cs', 'SoundHelper.cs', 'UsageHelper.cs', 'Display.cs']
const from = [...programs, 'hdr.hlsl'].map((name) => path.join(source, name))
if (existsSync(output) && from.every((file) => changed(file) < changed(output))) {
  console.log('The screen helper is up to date')
  process.exit(0)
}
const parts = [
  'System.Runtime',
  'System.Runtime.InteropServices.WindowsRuntime',
  'System.Threading.Tasks',
]
const facades = ['System.Runtime.WindowsRuntime', ...parts]
  .map((name) => path.join(net, name + '.dll'))
  .filter(existsSync)
execFileSync(
  path.join(net, 'csc.exe'),
  [
    ...['/nologo', '/target:exe', '/platform:x64', '/optimize+', '/warn:1'],
    '/out:' + output,
    '/resource:' + path.join(source, 'hdr.hlsl') + ',hdr.hlsl',
    ...facades.map((file) => '/r:' + file),
    ...['Windows.Foundation', 'Windows.Graphics'].map((n) => '/r:' + path.join(meta, n + '.winmd')),
    ...programs.map((name) => path.join(source, name)),
  ],
  { stdio: 'inherit' },
)
console.log('Built build/screen-helper.exe')
