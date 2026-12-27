import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aplicarEstilo, comecarEstilo } from '../src/estado/estilo'
import { pixels } from '../src/marca/pixels'

let raiz: { dataset: Record<string, string | undefined> }
let guardado: Map<string, string>

describe('estilo', () => {
  beforeEach(() => {
    raiz = { dataset: {} }
    guardado = new Map()
    vi.stubGlobal('document', { documentElement: raiz })
    vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reabre no estilo escolhido, antes de o Rust responder', () => {
    aplicarEstilo('pontos')
    delete raiz.dataset.estilo
    comecarEstilo()
    expect(raiz.dataset.estilo).toBe('pontos')
  })

  it.each([null, '', 'aurora', 'toString'])('começa no Vidro com %j guardado', (valor) => {
    if (valor !== null) guardado.set('estilo', valor)
    comecarEstilo()
    expect(raiz.dataset.estilo).toBe('vidro')
  })

  it('tem todos os ícones em pixels, sem linha torta', () => {
    const codigo = readFileSync('src/marca/icones.tsx', 'utf8')
    const nomes = [...codigo.matchAll(/icone\('(\w+)'/g)].map((m) => m[1]!)
    expect(nomes.length).toBeGreaterThan(30)
    expect(nomes.filter((n) => !pixels[n])).toEqual([])
    const folhas = readFileSync('src/marca/pixels.ts', 'utf8').split('`').filter((_, i) => i % 2)
    const tortas = folhas.flatMap((f) => f.trim().split('\n').slice(1)).filter((l) => l.trim().split(' ').some((c) => !/^[.#]{11}$/.test(c)))
    expect(tortas).toEqual([])
  })
})
