// Keeps the chosen logo, songs and pictures on this PC, so moving the original file does not break them.
function open() {
  return new Promise((resolve, reject) => {
    // The app's first name. A new one here would lose everyone's logo and song.
    const request = indexedDB.open('easycast', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('files')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function run(mode, action) {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const deal = db.transaction('files', mode)
      const request = action(deal.objectStore('files'))
      deal.oncomplete = () => resolve(request.result)
      deal.onerror = deal.onabort = () => reject(deal.error)
    })
  } finally {
    db.close()
  }
}
export const saveFile = (id, file) => run('readwrite', (files) => files.put(file, id))
export const loadFile = (id) => run('readonly', (files) => files.get(id))
export const removeFile = (id) => run('readwrite', (files) => files.delete(id))
