import { useState } from 'react'

export function WindowsDevices({ desktop, refresh }) {
  const [inventory, setInventory] = useState()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function check() {
    setBusy(true)
    const [native, devices] = await Promise.allSettled([desktop.inventory(), refresh()])
    setInventory(native.value ?? null)
    setFailed(devices.status === 'rejected' || !devices.value)
    setBusy(false)
  }
  const describe = (list) => list?.join(' · ') ?? 'Check unavailable'
  return (
    <div className="check">
      <button onClick={check} disabled={busy}>
        {busy ? 'Checking Windows…' : 'Refresh Windows devices'}
      </button>
      <p aria-live="polite">
        {inventory === undefined ? (
          'List graphics and audio inputs without opening the mic.'
        ) : inventory === null ? (
          'Windows inventory unavailable. Use the capture tests below.'
        ) : (
          <>
            Graphics · {describe(inventory.graphics) || 'None detected'}
            <br />
            Active inputs · {describe(inventory.inputs) || 'None detected'}
            <br />
            Test encoding and microphone access separately.
          </>
        )}
        {failed && ' Vopicast could not refresh its device list. Check Windows permissions.'}
      </p>
    </div>
  )
}
