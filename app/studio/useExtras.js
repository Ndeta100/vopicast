import { useEffect, useState } from 'react'
import { loadFile, saveFile } from '../media/library.mjs'
import { readPicture } from '../media/pictures.mjs'

const LOGO_PIXELS = 900

// Your logo on every scene.
export function useExtras({ update, overlay, say }) {
  const [logo, setLogo] = useState(null)
  overlay.current.logo = logo
  useEffect(() => {
    loadFile('logo')
      .then(async (file) => file && setLogo(await readPicture(file, LOGO_PIXELS)))
      .catch(() => {})
  }, [])
  async function chooseLogo(file) {
    try {
      setLogo(await readPicture(file, LOGO_PIXELS))
      update({ logoOn: true })
      await saveFile('logo', file).catch(() => say('The logo works now but could not be saved.'))
    } catch {
      say('Could not open that picture. Try a PNG or JPG.')
    }
  }
  return { logo, chooseLogo }
}
