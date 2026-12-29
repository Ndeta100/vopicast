// The video behind any address YouTube shows for a stream. Empty when it is not one.
export function videoOf(text) {
  try {
    const url = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : 'https://' + text.trim())
    const host = url.hostname.replace(/^(www|m|studio)\./, '')
    const id =
      host === 'youtu.be'
        ? url.pathname.slice(1)
        : host === 'youtube.com'
          ? url.searchParams.get('v') ||
            url.pathname.match(/^\/(?:live|video|shorts|embed)\/([^/]+)/)?.[1]
          : ''
    return /^[\w-]{11}$/.test(id) ? id : ''
  } catch {
    return ''
  }
}
export const chatPage = (video, dark) =>
  `https://www.youtube.com/live_chat?v=${video}&is_popout=1${dark ? '&dark_theme=1' : ''}`
