// Quais peças de vidro estão na tela. Trocar a barra de lugar com o aparelho ocupado faz o navegador entregar dois
// avisos de uma vez, "fora" e "dentro". O kit lê só o primeiro, e a barra nova ficava sem desenho para sempre.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { vigiar } from '../src/vidro/avista'

const VIDRO = join(import.meta.dirname, '../src/vidro')

type Aviso = { target: object; isIntersecting: boolean }
let olhos: Olho[]
class Olho {
  alvos = new Set<object>()
  constructor(public ler: (avisos: Aviso[]) => void) {
    olhos.push(this)
  }
  observe = (el: object) => void this.alvos.add(el)
  unobserve = (el: object) => void this.alvos.delete(el)
  disconnect = () => this.alvos.clear()
}
/** O navegador entrega, em uma tarefa só, o que juntou para cada um que observa a peça. */
function entregar(el: object, ...avisos: ('fora' | 'dentro')[]) {
  for (const olho of olhos) if (olho.alvos.has(el)) olho.ler(avisos.map((a) => ({ target: el, isIntersecting: a === 'dentro' })))
  vi.runAllTimers()
}

let acordou: number
let avista: ReturnType<typeof vigiar>
/** Uma peça como as do kit, com a leitura dele. */
function peca() {
  const el = {}
  const v = { canvas: { parentElement: el as HTMLElement }, visible: false, dirty: false }
  const doKit = new Olho(([primeiro]) => (v.visible = primeiro!.isIntersecting))
  doKit.observe(el)
  avista.ver(v)
  return { el, v }
}

beforeEach(() => {
  vi.useFakeTimers()
  olhos = []
  acordou = 0
  vi.stubGlobal('IntersectionObserver', Olho)
  avista = vigiar(() => acordou++)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('a leitura do kit ainda é a do primeiro aviso, e é por isso que esta existe', () => {
  for (const a of ['glass-layer.tsx', 'glass-popup.tsx']) expect(readFileSync(join(VIDRO, 'components/liquid-glass', a), 'utf8')).toMatch(/IntersectionObserver\(\(\[entry\]\) => \{\s+view\.visible = entry\.isIntersecting/)
})

it.each(['o do kit lê antes', 'o do kit lê depois'])('com "fora" e "dentro" juntos, a peça é desenhada: %s', (ordem) => {
  const { el, v } = peca()
  if (ordem.endsWith('depois')) olhos.reverse()
  entregar(el, 'fora', 'dentro')
  expect(v).toMatchObject({ visible: true, dirty: true })
  expect(acordou).toBe(1)
})

it('a peça que entrou e já saiu não é desenhada à toa', () => {
  const { el, v } = peca()
  entregar(el, 'dentro', 'fora')
  expect(v.visible).toBe(false)
})

it('quando o kit acertou sozinho, não pede quadro nenhum', () => {
  const { el, v } = peca()
  entregar(el, 'dentro')
  expect(v).toMatchObject({ visible: true, dirty: false })
  expect(acordou).toBe(0)
})

it('não mexe em quem não teve aviso: o kit dá o menu como à vista antes de o navegador avisar', () => {
  const menu = peca()
  const barra = peca()
  entregar(menu.el, 'fora')
  menu.v.visible = true
  entregar(barra.el, 'fora', 'dentro')
  expect(menu.v.visible).toBe(true)
  expect(barra.v.visible).toBe(true)
})

it('dormindo, guarda o aviso para quando acordar', () => {
  const { el, v } = peca()
  avista.dormir(true)
  entregar(el, 'fora', 'dentro')
  expect(v.visible).toBe(false)
  avista.dormir(false)
  expect(v).toMatchObject({ visible: true, dirty: true })
})

it('a peça que saiu da página é esquecida', () => {
  const { el, v } = peca()
  avista.esquecer(v)
  entregar(el, 'fora', 'dentro')
  expect(v.visible).toBe(false)
  expect(acordou).toBe(0)
})

it('toda peça sem desenho tem fundo próprio, e o kit o tira quando desenha', () => {
  const css = readFileSync(join(VIDRO, 'vidro.css'), 'utf8')
  const regra = css.match(/\n\[data-vidro\] \[data-glass-host\]:not\(\[data-glass-ready\]\) \{([^}]*)\}/)?.[1]
  expect(regra).toMatch(/background-color:[^;]*var\(--color-superficie\)/)
  expect(readFileSync(join(VIDRO, 'components/liquid-glass/glass-layer.tsx'), 'utf8')).toMatch(/\[data-glass-host\]\[data-glass-ready\]\{background:transparent!important/)
  // As duas cápsulas do app, que ficavam nuas, são dessas.
  const pecas = readFileSync(join(VIDRO, 'vidro.tsx'), 'utf8')
  for (const classe of ['q-capsula', 'q-gota']) expect(pecas).toMatch(new RegExp(`<\\w+[^>]*data-glass-host=""[^>]*${classe}`))
})
