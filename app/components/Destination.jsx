import { ExternalLink, KeyRound } from 'lucide-react'
import { platforms, wholeServer } from '../media/platforms.mjs'
import { TwitchAccount } from './TwitchAccount'
import { YoutubeAccount } from './YoutubeAccount'

export const blank = { platform: '', address: '', changing: false, byKey: false }
export const serverOf = ({ platform, address }) =>
  platforms[platform].server || wholeServer(platform, address.trim())
// How the stream reaches the platform: a sign-in, a key saved earlier, or a key pasted now.
export function wayOf(place, { youtube, twitch, servers }) {
  const { platform, byKey, changing } = place
  if (platform === 'youtube' && youtube.ready && !byKey) return 'youtube'
  if (platform === 'twitch' && twitch.ready && !byKey) return 'twitch'
  const { fresh } = platforms[platform]
  return !fresh && !changing && servers.includes(serverOf(place)) ? 'saved' : 'key'
}

// Everything one platform needs before a stream. The key itself is only read when starting.
export function Destination({ place, set, slot, accounts, desktop, forget, options, ...rest }) {
  const { platform, address, byKey } = place
  const { name, help, fresh, server: preset } = platforms[platform]
  const { youtube, twitch } = accounts
  const way = wayOf(place, accounts)
  const useKey = () => set({ byKey: true })
  if (way === 'twitch') return <TwitchAccount {...{ twitch, useKey }} />
  if (way === 'youtube')
    return (
      <YoutubeAccount {...{ youtube, options, useKey, ...rest }} openPage={desktop.platformPage} />
    )
  return (
    <>
      {fresh && (
        <button type="button" onClick={() => desktop.platformPage(platform)}>
          <ExternalLink />
          Open {name} LIVE Center
        </button>
      )}
      {!preset && !fresh && platform !== 'custom' && (
        <button type="button" onClick={() => desktop.platformPage(platform)}>
          <ExternalLink />
          Open my {name} dashboard
        </button>
      )}
      {!preset && (
        <label>
          Server URL
          <input
            type="url"
            required
            pattern="rtmps?://.+"
            placeholder="rtmps://server.example/live"
            value={address}
            onChange={(e) => set({ address: e.target.value })}
          />
        </label>
      )}
      {way === 'saved' ? (
        <>
          <div className="line savedKey">
            <span>
              <KeyRound /> Your {preset ? name + ' ' : ''}key is saved
            </span>
            <button type="button" onClick={() => set({ changing: true })}>
              Change
            </button>
          </div>
          <button type="button" className="link" onClick={() => forget(serverOf(place))}>
            Forget this key
          </button>
        </>
      ) : (
        <>
          <label>
            Stream key
            <input
              key={platform}
              name={'secret' + slot}
              type="password"
              autoComplete="off"
              placeholder="Paste your key"
              required
            />
          </label>
          <p className="help">{help}</p>
          {preset && (
            <button type="button" onClick={() => desktop.platformPage(platform)}>
              <ExternalLink />
              Get my key from {name}
            </button>
          )}
          {!fresh && (
            <label>
              <input type="checkbox" name={'remember' + slot} defaultChecked /> Remember on this
              Windows account
            </label>
          )}
        </>
      )}
      {byKey && accounts[platform]?.ready && (
        <button type="button" className="link" onClick={() => set({ byKey: false })}>
          Sign in with {name} instead
        </button>
      )}
    </>
  )
}
