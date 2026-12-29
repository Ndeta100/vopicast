const net = require('node:net')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')

// Lets the person's own Claude app work the studio, through the small extension in integrations.
// Only programs under this Windows account can read the pass in the file. Nothing listens on the network.
module.exports = function createRemote(folder, run) {
  const file = path.join(folder, 'control.json')
  let server = null
  const sockets = new Set()

  function serve(socket, pass) {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => sockets.delete(socket))
    socket.setEncoding('utf8')
    let waiting = ''
    socket.on('data', async (data) => {
      waiting += data
      if (waiting.length > 20000) return socket.destroy()
      const end = waiting.indexOf('\n')
      if (end < 0) return
      const line = waiting.slice(0, end)
      waiting = ''
      let reply = { ok: false, note: 'Vopicast did not understand that.' }
      try {
        const { token, name, input } = JSON.parse(line)
        const given = Buffer.from(String(token))
        if (given.length !== pass.length || !crypto.timingSafeEqual(given, pass))
          return socket.destroy()
        reply = await run(String(name), input ?? {})
      } catch {}
      socket.end(JSON.stringify(reply) + '\n')
    })
  }
  return {
    async start() {
      if (server) return
      const token = crypto.randomBytes(32).toString('hex')
      const name = 'vopicast-' + crypto.randomBytes(12).toString('hex')
      const pipe =
        process.platform === 'win32' ? '\\\\.\\pipe\\' + name : path.join(folder, name + '.sock')
      const next = net.createServer((socket) => serve(socket, Buffer.from(token)))
      await new Promise((resolve, reject) => {
        next.once('error', reject)
        next.listen(pipe, resolve)
      })
      server = next
      fs.writeFileSync(file, JSON.stringify({ pipe, token }), { mode: 0o600 })
    },
    stop() {
      if (!server) return
      server.close()
      server = null
      sockets.forEach((socket) => socket.destroy())
      fs.rmSync(file, { force: true })
    },
  }
}
