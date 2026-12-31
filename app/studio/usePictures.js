import { useEffect, useState } from 'react'
import { addPicture, dropPicture, loadPictures, MOST_PICTURES } from '../media/pictures.mjs'
import { picturesIn } from '../media/layouts.mjs'
import { cards } from '../media/slates.mjs'

// Pictures for own scenes. The files stay on this PC; scenes only remember which one they show.
export function usePictures({ options, update, say }) {
  // Changes when something new can be drawn, so scenes are drawn again.
  const [version, setVersion] = useState(0)
  const { pictures, custom } = options
  useEffect(() => {
    loadPictures(picturesIn(custom).concat(pictures.map(({ id }) => id))).then(
      (found) => found && setVersion((n) => n + 1),
    )
  }, [custom, pictures])
  return {
    version,
    list: pictures,
    // Resolves to the new picture, or nothing when the file is not one.
    async add(file) {
      if (pictures.length >= MOST_PICTURES) {
        say(`There is room for ${MOST_PICTURES} pictures. Remove one first.`)
        return null
      }
      const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Picture'
      try {
        await addPicture(id, file)
      } catch {
        say('Could not add that. Use a picture, a GIF, or an MP4 or WebM video up to 60 MB.')
        return null
      }
      update((now) => ({ pictures: [...now.pictures, { id, name }] }))
      setVersion((n) => n + 1)
      return { id, name }
    },
    remove(id) {
      dropPicture(id)
      update((now) => ({
        pictures: now.pictures.filter((item) => item.id !== id),
        custom: now.custom.map((scene) => ({
          ...scene,
          pieces: scene.pieces.filter((piece) => piece.picture !== id),
        })),
        ...Object.fromEntries(
          Object.values(cards)
            .filter(({ picture }) => now[picture] === id)
            .map(({ picture }) => [picture, '']),
        ),
      }))
      setVersion((n) => n + 1)
    },
  }
}
