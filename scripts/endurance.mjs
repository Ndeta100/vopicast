import { spawnSync } from 'node:child_process'
import electron from 'electron'

const hours = Number(process.argv[2] || 8)
const quality = process.argv[3] || '1080p30'
if (![8, 12, 24].includes(hours) || !['720p30', '1080p30', '1080p60'].includes(quality))
  throw Error('Use npm run endurance -- 8|12|24 720p30|1080p30|1080p60')
const run = spawnSync(electron, ['tests/soak.cjs'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    SOAK_MINUTES: String(hours * 60),
    SOAK_QUALITY: quality,
    SOAK_GENERATED: '1',
  },
})
if (run.error) throw run.error
process.exitCode = run.status ?? 1
