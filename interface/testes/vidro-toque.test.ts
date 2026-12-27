// O vidro só troca com a tela parada. Um dedo que nunca solta deixaria o app preso: ele avisava que ficou a versão
// simples, e o vidro continuava.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let toque: typeof import('../src/vidro/toque')
let marcos: { toque: number }
let soltar: () => void
let ouvem: Map<string, (e: object) => void>
const chega = (type: string, mais: object = {}) => ouvem.get(type)?.({ type, isTrusted: true, timeStamp: performance.now(), pointerId: 1, ...mais })

beforeEach(async () => {
  vi.resetModules()
  marcos = { toque: 0 }
  ouvem = new Map()
  vi.doMock('../src/vidro/medir', () => ({ marcos }))
  vi.stubGlobal('addEventListener', (tipo: string, f: (e: object) => void) => ouvem.set(tipo, f))
  vi.stubGlobal('removeEventListener', (tipo: string) => ouvem.delete(tipo))
  toque = await import('../src/vidro/toque')
  soltar = toque.sentirToques()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('../src/vidro/medir')
})

it('o kit ainda refaz o aperto ao soltar, com o mesmo dedo', () => {
  expect(readFileSync(join(import.meta.dirname, '../src/vidro/components/liquid-glass/glass-popup.tsx'), 'utf8')).toMatch(/new PointerEvent\('pointerdown', \{[^}]*pointerId: ev\.pointerId/)
})

it.each([['mouse', 1], ['caneta', 7]])('o aperto refeito pelo kit não deixa um dedo na tela: %s', (_, pointerId) => {
  chega('pointerdown', { pointerId })
  expect(toque.semDedos()).toBe(false)
  chega('pointerup', { pointerId })
  const antes = marcos.toque
  chega('pointerdown', { pointerId, isTrusted: false, timeStamp: performance.now() + 50 })
  expect(toque.semDedos()).toBe(true)
  expect(marcos.toque).toBe(antes)
})

it('conta cada dedo, e o que o sistema tomou também saiu', () => {
  chega('pointerdown', { pointerId: 1 })
  chega('pointerdown', { pointerId: 2 })
  chega('pointerup', { pointerId: 1 })
  expect(toque.semDedos()).toBe(false)
  chega('pointercancel', { pointerId: 2 })
  expect(toque.semDedos()).toBe(true)
})

it('ao desligar, esquece quem estava na tela e para de ouvir', () => {
  chega('pointerdown')
  soltar()
  expect(toque.semDedos()).toBe(true)
  expect(ouvem.size).toBe(0)
})
