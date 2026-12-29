const path = require('node:path')
const createSafe = require('./safe.cjs')
const { destination } = require('../output/encoder.cjs')

const MOST = 8

// One saved stream key for each platform, encrypted for this Windows account.
module.exports = function createVault(dir, storage) {
  const safe = createSafe(path.join(dir, 'destination.bin'), storage)
  // Until version 0.2 there was room for one key.
  const read = () =>
    safe.read().then(
      (record) => record.keys ?? [record],
      () => [],
    )
  return {
    // The platform used last comes first.
    async servers() {
      return (await read()).map(({ server }) => server)
    },
    async server() {
      return (await this.servers())[0] ?? ''
    },
    async save({ server, key }) {
      destination(server, key)
      const others = (await read()).filter((record) => record.server !== server)
      await safe.write({ keys: [{ server, key }, ...others].slice(0, MOST) })
      return server
    },
    async resolve(options) {
      if (!options.saved) return options
      const record = (await read()).find(({ server }) => server === options.server)
      if (!record) throw Error('Destination changed')
      return { ...options, ...record }
    },
    async clear(server) {
      const others = server ? (await read()).filter((record) => record.server !== server) : []
      if (others.length) await safe.write({ keys: others })
      else await safe.clear()
      return ''
    },
  }
}
