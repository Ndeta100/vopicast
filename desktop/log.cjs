const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const LIMIT = 300000

// People may send this file to someone who helps them, so keys and names stay out.
function clean(text) {
  return String(text)
    .slice(0, 4000)
    .replaceAll(os.homedir(), '~')
    .replaceAll(os.homedir().replaceAll('\\', '/'), '~')
    .replace(/rtmps?:\/\/[^\s'"]+/gi, '[server]')
    .replace(/\b(key|token|secret|code|password)(["']?\s*[=:]\s*["']?)[^\s&"']+/gi, '$1$2[hidden]')
    .replace(/[\w-]{24,}/g, '[hidden]')
}

// Writes problems to a small file on this PC. Nothing is ever sent.
function createLog(folder) {
  const file = path.join(folder, 'problems.log')
  let lines = 0
  return {
    file,
    write(kind, text = '') {
      // A fault that repeats every frame must not fill the disk.
      if (++lines > 300) return
      try {
        if (fs.existsSync(file) && fs.statSync(file).size > LIMIT)
          fs.renameSync(file, file.replace('.log', '-older.log'))
        fs.appendFileSync(file, `${new Date().toISOString()} ${kind}: ${clean(text)}\n`)
      } catch {}
    },
  }
}
module.exports = { createLog, clean }
