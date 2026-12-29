const { check } = require('../desktop/output/hardware.cjs')
async function run() {
  const results = await check('1080p60', 'h264_nvenc')
  console.log(results)
  if (!results.some((r) => r.ok)) process.exitCode = 1
}
run().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
