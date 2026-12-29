// Builds the installer and the zip. They are signed when a certificate is configured, and unsigned
// otherwise. Extra arguments go to electron-builder.
//   A certificate file: CSC_LINK and CSC_KEY_PASSWORD
//   Azure Artifact Signing: AZURE_SIGN_ENDPOINT, AZURE_SIGN_ACCOUNT, AZURE_SIGN_PROFILE and
//   AZURE_SIGN_PUBLISHER, with AZURE_TENANT_ID, AZURE_CLIENT_ID and AZURE_CLIENT_SECRET
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const env = { ...process.env }
const azure = {
  endpoint: env.AZURE_SIGN_ENDPOINT,
  codeSigningAccountName: env.AZURE_SIGN_ACCOUNT,
  certificateProfileName: env.AZURE_SIGN_PROFILE,
  publisherName: env.AZURE_SIGN_PUBLISHER,
}
const given = Object.values(azure).filter(Boolean).length
if (given && given < 4) throw Error('Azure signing is only partly configured')
// An empty secret arrives as an empty word, which must not look like a certificate.
for (const name of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD'])
  if (!env[name]) delete env[name]
const signed = given === 4 || !!(env.CSC_LINK || env.WIN_CSC_LINK)
const args = ['--win', '--publish', 'never', ...process.argv.slice(2)]
if (given === 4)
  for (const [key, value] of Object.entries(azure))
    args.push(`-c.win.azureSignOptions.${key}=${value}`)
// With a certificate, a file that cannot be signed has to stop the build.
if (signed) args.push('-c.forceCodeSigning=true')
console.log(signed ? 'This build will be signed.' : 'No certificate, so this build is not signed.')
const cli = createRequire(import.meta.url).resolve('electron-builder/cli.js')
const run = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit', env })
if (run.error) throw run.error
process.exitCode = run.status ?? 1
