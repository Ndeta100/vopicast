const fs = require('node:fs')
const path = require('node:path')

// Until version 0.2 the app had another name, and Windows keeps settings in a folder with that name.
// Moving the folder keeps settings, sign-ins and scenes. Returns the folder to use.
module.exports = function moveSettings(roaming, current) {
  const old = path.join(roaming, 'easycast-studio')
  const used = fs.existsSync(path.join(current, 'Local State'))
  if (current !== path.join(roaming, 'vopicast') || used || !fs.existsSync(old)) return current
  try {
    if (fs.existsSync(current)) fs.rmdirSync(current)
    fs.renameSync(old, current)
    return current
  } catch {
    // The old version may still be open. Use its folder now and move it another time.
    return old
  }
}
