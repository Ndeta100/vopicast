const crypto = require('node:crypto')
const http = require('node:http')

class SignInError extends Error {
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}
const random = () => crypto.randomBytes(32).toString('base64url')
const challenge = (verifier) => crypto.createHash('sha256').update(verifier).digest('base64url')
const bars = [8, 20, 32, 16, 8]
  .map(
    (tall, i) =>
      `<rect class="bar" style="animation-delay:${0.15 + i * 0.07}s" x="${13.2 + i * 7}" y="${29 - tall / 2 - 1.8}" width="3.6" height="${tall + 3.6}" rx="1.8" fill="#fff"/>`,
  )
  .join('')
// What the browser shows at the end. The address is tidied so the one-time code leaves it.
const page = (
  ok,
  note,
) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Vopicast</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;overflow:hidden;background:radial-gradient(circle at 24% 18%,#2b6cf64d,transparent 38%),radial-gradient(circle at 80% 84%,#7a45e04d,transparent 42%),#080b12;color:#f2f5fb;font:16px/1.5 'Segoe UI Variable Text','Segoe UI',sans-serif}
main{width:min(400px,86vw);padding:38px 32px;text-align:center;background:#141924e6;border:1px solid #ffffff1f;border-radius:24px;box-shadow:0 30px 90px #000a;animation:in .6s cubic-bezier(.2,.8,.2,1)}
svg{width:76px;height:76px;overflow:visible}.bar{transform-box:fill-box;transform-origin:center;animation:bar .7s cubic-bezier(.3,1.5,.5,1) backwards}.mark{transform-box:fill-box;transform-origin:center;animation:mark .5s .75s cubic-bezier(.3,1.6,.5,1) backwards}
@keyframes in{from{opacity:0;transform:translateY(22px) scale(.96)}}@keyframes bar{from{transform:scaleY(.1)}}@keyframes mark{from{opacity:0;transform:scale(0)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
h1{font-size:23px;margin:18px 0 6px}p{margin:0;color:#a3adc2}
</style>
<main><svg viewBox="0 0 58 58"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#35c3ff"/><stop offset=".55" stop-color="#2b6cf6"/><stop offset="1" stop-color="#5b45e0"/></linearGradient></defs><rect width="58" height="58" rx="16" fill="url(#g)"/>${bars}<g class="mark"><circle cx="54" cy="54" r="12" fill="${ok ? '#4fd6ae' : '#ff6b81'}" stroke="#141924" stroke-width="4"/><path d="${ok ? 'M49 54.5l3.6 3.6 6.6-7.2' : 'M54 48.5v6.5M54 59.4v.2'}" fill="none" stroke="#0b1512" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></g></svg>
<h1>${ok ? 'You’re signed in' : 'Sign-in did not work'}</h1><p>${ok ? 'Go back to Vopicast. You can close this tab.' : note + ' You can close this tab.'}</p></main>
<script>history.replaceState(null,'','/')</script></html>`

// Opens a sign-in page in the browser and waits on this PC for it to come back with an answer.
// The browser is told how it went only after `complete` has really finished the sign-in.
async function askBrowser({ path, address, open, complete, explain, signal, minutes = 10 }) {
  const state = random()
  const server = http.createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  }).catch(() => {
    throw new SignInError('unavailable')
  })
  const redirect = `http://127.0.0.1:${server.address().port}${path}`
  let tab = null,
    timer
  function show(ok, note) {
    if (!tab) return
    return new Promise((resolve) => {
      tab.once('close', resolve)
      tab.end(page(ok, note), resolve)
    })
  }
  try {
    const answer = new Promise((resolve, reject) => {
      const stop = (reason) => () => reject(new SignInError(reason))
      timer = setTimeout(stop('timeout'), minutes * 60000)
      signal?.addEventListener('abort', stop('stopped'), { once: true })
      if (signal?.aborted) stop('stopped')()
      server.on('request', (request, response) => {
        const url = new URL(request.url, redirect)
        const ours =
          !tab &&
          request.method === 'GET' &&
          url.pathname === new URL(redirect).pathname &&
          url.searchParams.get('state') === state
        response.writeHead(ours ? 200 : 404, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'close',
        })
        if (!ours) return response.end()
        tab = response
        clearTimeout(timer)
        resolve(url.searchParams)
      })
    })
    answer.catch(() => {})
    const opened = Promise.resolve(open(address(redirect, state)))
    const result = await Promise.race([answer, opened.then(() => answer)])
    if (result.get('error'))
      throw new SignInError(result.get('error') === 'access_denied' ? 'declined' : 'unavailable')
    const value = await complete(result, redirect)
    await show(true)
    return value
  } catch (error) {
    await show(false, explain(error))
    throw error
  } finally {
    clearTimeout(timer)
    server.close()
    setTimeout(() => server.closeAllConnections(), 1000).unref()
  }
}

module.exports = { askBrowser, SignInError, random, challenge }
