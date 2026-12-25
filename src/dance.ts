// Dancing GIFs for the sunken terminal, streamed from GIPHY when someone asks for one.
const gifs = {
  groove: '3o7qE2VAxuXWeyvJIY',
  disco: 'IbyeZFy0dn18w7vOkQ',
  lisa: 'qa0xvSMNC3Ltm',
  towel: 'chWeOzhXp06L95Ji7e',
  baby: 'xT1R9RbCh5JBrsOXmM',
  shake: 'rMc0zlpvPZZ1urzgLU',
  cat: 'gXXFrjHFJIMoqKr8UT',
}
export type Name = keyof typeof gifs | 'party'
export const names = [...Object.keys(gifs), 'party'] as Name[]
export const isName = (name: string): name is Name =>
  (names as string[]).includes(name)

const url = (id: string, file: string) =>
  `https://media.giphy.com/media/${id}/${file}`

export function createDance(panel: HTMLElement, failed: () => void) {
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const figure = document.createElement('figure')
  const caption = document.createElement('figcaption')
  figure.hidden = true
  panel.append(figure)

  function picture(src: string, className = '') {
    const img = new Image()
    img.alt = ''
    img.className = className
    img.referrerPolicy = 'no-referrer'
    img.src = src
    return img
  }
  function stop() {
    figure.hidden = true
    // Dropping the images also cancels any that are still loading.
    for (const img of figure.querySelectorAll('img')) {
      img.onload = img.onerror = null
      img.removeAttribute('src')
    }
    figure.replaceChildren()
  }
  return {
    get on() {
      return !figure.hidden
    },
    stop,
    play(name: Name) {
      stop()
      const party = name === 'party'
      const ids = party ? Object.values(gifs) : [gifs[name]]
      const file = still.matches
        ? 'giphy_s.gif'
        : party
          ? '200.webp'
          : 'giphy.webp'
      const shows = ids.map((id) => picture(url(id, file)))
      figure.classList.toggle('party', party)
      // A blurred still fills the space beside tall GIFs.
      if (!party) figure.append(picture(url(ids[0], '200_s.gif'), 'glow'))
      figure.append(...shows, caption)
      figure.hidden = false

      const end = matchMedia('(pointer: coarse)').matches
        ? 'Tap to stop'
        : 'Any key to stop'
      caption.textContent = 'Loading…'
      let lost = 0
      for (const img of shows) {
        img.onload = () => (caption.textContent = end + ' · via GIPHY')
        img.onerror = () => {
          img.remove()
          if (++lost < shows.length) return
          stop()
          failed()
        }
      }
    },
  }
}
