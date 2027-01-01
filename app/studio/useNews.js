import { useEffect } from 'react'

// After a crash, says what happened. Otherwise mentions a newer version, but never during a stream.
export function useNews({ desktop, options, busy, say, openGoLive, setHold, report }) {
  useEffect(() => {
    if (!desktop) return
    let gone = false
    desktop.recovered().then(async (was) => {
      if (gone) return
      if (was?.live) report.broke(was.hold)
      else if (!was) report.unfinished()
      if (was?.hold) return setHold(was.hold)
      if (was?.live)
        return say('Vopicast had a problem and started again. Your stream has stopped.', {
          label: 'Go live again',
          run: openGoLive,
        })
      if (was)
        return say(
          'Vopicast had a problem and started again.' +
            (was.record ? ' Your recording is saved.' : ''),
        )
      const version = options.updates && (await desktop.update())
      if (version && !gone && !busy())
        say(`Vopicast ${version} is ready.`, {
          label: 'Get it',
          run: () => desktop.platformPage('download'),
        })
    })
    return () => {
      gone = true
    }
  }, [desktop])
}
