// O tema por horário pode virar o dia, e troca sozinho na hora certa.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let aparelhoEscuro: boolean
let trocarAparelho: () => void
let guardado: Record<string, string>
let raiz: { dataset: Record<string, string> }
let t: typeof import('../src/estado/tema')
const motor = vi.hoisted(() => ({ tema: vi.fn(() => Promise.resolve()) }))
vi.mock('../src/ponte/paginas', () => ({ paginas: motor }))

const NOITE = { de: 19 * 60, ate: 7 * 60 }
const carregar = async () => {
  vi.resetModules()
  t = await import('../src/estado/tema')
}

beforeEach(async () => {
  vi.useFakeTimers()
  motor.tema.mockClear()
  aparelhoEscuro = false
  guardado = {}
  raiz = { dataset: {} }
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: raiz, hidden: false }))
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return aparelhoEscuro
    },
    addEventListener: (_: string, f: () => void) => (trocarAparelho = f),
  }))
  vi.stubGlobal('localStorage', { getItem: (c: string) => guardado[c] ?? null, setItem: (c: string, v: string) => void (guardado[c] = v) })
  await carregar()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('a noite que vira o dia, a que cabe nele e a vazia', () => {
  const horas = (n: typeof NOITE) => Array.from({ length: 24 }, (_, h) => h).filter((h) => t.ehNoite(n, h * 60))
  expect(horas(NOITE)).toEqual([0, 1, 2, 3, 4, 5, 6, 19, 20, 21, 22, 23])
  expect(horas({ de: 60, ate: 180 })).toEqual([1, 2])
  expect(horas({ de: 60, ate: 60 })).toEqual([])
})

it('a escolha da pessoa vence o aparelho, e "sistema" o segue na hora', () => {
  t.comecarTema()
  expect(raiz.dataset.tema).toBe('claro')
  t.aplicarTema({ tema: 'escuro', noite: NOITE })
  expect([raiz.dataset.tema, t.estaEscuro()]).toEqual(['escuro', true])
  trocarAparelho()
  expect(raiz.dataset.tema).toBe('escuro')
  t.aplicarTema({ tema: 'sistema', noite: NOITE })
  expect(raiz.dataset.tema).toBe('claro')
  aparelhoEscuro = true
  trocarAparelho()
  expect([raiz.dataset.tema, t.estaEscuro()]).toEqual(['escuro', true])
})

it('por horário, troca sozinho no minuto certo, nos dois sentidos', () => {
  vi.setSystemTime(new Date(2027, 0, 5, 18, 59, 30))
  t.aplicarTema({ tema: 'horario', noite: NOITE })
  expect(raiz.dataset.tema).toBe('claro')
  vi.advanceTimersByTime(29_000)
  expect(raiz.dataset.tema).toBe('claro')
  vi.advanceTimersByTime(1_000)
  expect(raiz.dataset.tema).toBe('escuro')
  vi.advanceTimersByTime(12 * 3_600_000 - 1)
  expect(raiz.dataset.tema).toBe('escuro')
  vi.advanceTimersByTime(1)
  expect(raiz.dataset.tema).toBe('claro')
})

it('sair do horário para o relógio', () => {
  t.aplicarTema({ tema: 'horario', noite: NOITE })
  expect(vi.getTimerCount()).toBe(1)
  t.aplicarTema({ tema: 'claro', noite: NOITE })
  expect(vi.getTimerCount()).toBe(0)
})

it('o app reaberto já começa no tema escolhido, antes de o Rust responder', async () => {
  t.aplicarTema({ tema: 'escuro', noite: NOITE })
  raiz.dataset = {}
  await carregar()
  t.comecarTema()
  expect(raiz.dataset.tema).toBe('escuro')
  guardado = { tema: 'estragado' }
  await carregar()
  t.comecarTema()
  expect(raiz.dataset.tema).toBe('claro')
})

it('os sites recebem o mesmo tema, só quando muda, e "sistema" devolve a vez ao aparelho', () => {
  const contou = () => motor.tema.mock.calls.flat()
  t.comecarTema()
  expect(contou()).toEqual([null])
  aparelhoEscuro = true
  trocarAparelho()
  expect(contou()).toEqual([null])
  t.aplicarTema({ tema: 'escuro', noite: NOITE })
  t.aplicarTema({ tema: 'escuro', noite: { de: 0, ate: 60 } })
  t.aplicarTema({ tema: 'claro', noite: NOITE })
  expect(contou()).toEqual([null, true, false])
  vi.setSystemTime(new Date(2027, 0, 5, 18, 59, 0))
  t.aplicarTema({ tema: 'horario', noite: NOITE })
  expect(contou()).toEqual([null, true, false])
  vi.advanceTimersByTime(60_000)
  t.aplicarTema({ tema: 'sistema', noite: NOITE })
  expect(contou()).toEqual([null, true, false, true, null])
})
