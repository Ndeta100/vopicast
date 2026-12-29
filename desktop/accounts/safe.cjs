const fs = require('node:fs/promises')

// One encrypted record per file, readable only by this Windows account.
module.exports = function createSafe(file, storage) {
  async function ready() {
    if (!(await storage.isAsyncEncryptionAvailable())) throw Error('Storage unavailable')
  }
  return {
    async read() {
      await ready()
      return JSON.parse((await storage.decryptStringAsync(await fs.readFile(file))).result)
    },
    async write(record) {
      await ready()
      const data = await storage.encryptStringAsync(JSON.stringify(record))
      await fs.writeFile(file + '.tmp', data, { mode: 0o600 })
      await fs.rename(file + '.tmp', file)
    },
    clear: () => fs.rm(file, { force: true }),
  }
}
