const path = require('node:path')
const createSafe = require('./safe.cjs')
const { destination } = require('../output/encoder.cjs')

module.exports = function createVault(dir, storage) {
  const safe = createSafe(path.join(dir, 'destination.bin'), storage)
  return {
    async server() {
      try {
        return (await safe.read()).server
      } catch {
        return ''
      }
    },
    async save({ server, key }) {
      destination(server, key)
      await safe.write({ server, key })
      return server
    },
    async resolve(options) {
      if (!options.saved) return options
      const record = await safe.read()
      if (record.server !== options.server) throw Error('Destination changed')
      return { ...options, ...record }
    },
    async clear() {
      await safe.clear()
      return ''
    },
  }
}
