import { createDance, isName, names, type Name } from './dance'

export function terminal(
  panel: HTMLElement,
  surface: () => void,
  night: () => void,
) {
  const log = panel.querySelector('div')!
  const input = panel.querySelector('input')!
  const projects = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('article li a'),
  ).slice(0, -1)
  const history: string[] = []
  let index = 0
  const dance = createDance(panel, () =>
    print('The tape jammed. Check your connection and try again.'),
  )
  let turn = 0
  function perform(name: Name) {
    print(name === 'party' ? 'Everybody in the pool!' : 'Now dancing: ' + name)
    dance.play(name)
    // Drop the phone keyboard, which would cover the show.
    if (matchMedia('(pointer: coarse)').matches) input.blur()
  }
  function print(text: string, url?: string) {
    const line = document.createElement(url ? 'a' : 'span')
    line.textContent = text
    if (line instanceof HTMLAnchorElement) {
      line.href = url!
      line.target = '_blank'
      line.rel = 'noopener'
    }
    log.append(line)
    log.scrollTop = log.scrollHeight
  }
  function run(value: string) {
    const [cmd, ...args] = value.toLowerCase().split(/\s+/)
    print('$ ' + value)
    switch (cmd) {
      case '':
        break
      case 'help':
        print('ls · open <number> · whoami · midnight · clear · surface')
        print('dance · ' + names.join(' · '))
        break
      case 'ls':
        projects.forEach((a, i) => print(i + 1 + '  ' + a.textContent, a.href))
        break
      case 'open': {
        const project = projects[Number(args[0]) - 1]
        if (project) window.open(project.href, '_blank', 'noopener')
        else print('Try ls, then open 1')
        break
      }
      case 'whoami':
        print('Govi. I put a phone in a terminal, then a terminal in a pool.')
        break
      case 'midnight':
        night()
        print('Pool lights switched.')
        break
      case 'clear':
        log.replaceChildren()
        break
      case 'surface':
        surface()
        break
      case 'dance': {
        // A bare dance works through everyone in turn.
        const name = args[0] || names[turn++ % names.length]
        if (isName(name)) perform(name)
        else print(name + ' is too shy. Try ' + names.join(', ') + '.')
        break
      }
      case 'sudo':
        if (args[0] === 'dance') perform('party')
        else print('Permission denied. Try asking the lifeguard.')
        break
      default:
        if (isName(cmd)) perform(cmd)
        else print('Unknown command. Try help.')
    }
  }
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (dance.on) {
      if (['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) return
      dance.stop()
      // A letter starts the next command. Other keys only end the dance.
      if (e.key.length === 1 && e.key !== ' ') return
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (e.key === 'Enter') {
      const v = input.value.trim()
      input.value = ''
      if (v) history.push(v)
      index = history.length
      run(v)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      index = Math.max(
        0,
        Math.min(history.length, index + (e.key === 'ArrowUp' ? -1 : 1)),
      )
      input.value = history[index] ?? ''
    }
  }
  panel.onclick = (e) => {
    dance.stop()
    if (!(e.target as Element).closest('a')) input.focus()
  }
  print('GOVI OS  1.0   /   DEPTH  3.9 m')
  print('Connected. Type help, ls or dance.')
  return { input, dance }
}
