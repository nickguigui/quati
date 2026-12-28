// O celular pode tomar a placa de vídeo quantas vezes quiser. O app tenta poucas vezes, cada vez mais tarde, e depois
// fica na versão simples dizendo a verdade: a chave oferece o vidro de novo, e funciona.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { criarTentativas, ESPERAS, FIRME } from '../src/vidro/tentativas'
import type { Placa } from '../src/vidro/decidir'

describe('as tentativas', () => {
  let agora = 0
  const limite = ESPERAS.length + 1

  it('espera cada vez mais e desiste', () => {
    const t = criarTentativas(() => agora)
    expect([1, 2, 3, 4, 5].map(() => t.falhou(limite))).toEqual([...ESPERAS, null, null])
    expect([...ESPERAS]).toEqual([...ESPERAS].sort((a, b) => a - b))
  })
  it('no automático, desiste na segunda', () => {
    const t = criarTentativas(() => agora)
    expect([t.falhou(2), t.falhou(2)]).toEqual([ESPERAS[0], null])
  })
  it('aparecer e sumir logo não zera a conta', () => {
    const t = criarTentativas(() => agora)
    const cada = [1, 2, 3, 4].map(() => {
      t.apareceu()
      agora += 5000
      return t.falhou(limite)
    })
    expect(cada.at(-1)).toBeNull()
  })
  it('o vidro que ficou firme zera a conta, e um pedido novo também', () => {
    const t = criarTentativas(() => agora)
    t.falhou(limite)
    t.falhou(limite)
    t.apareceu()
    agora += FIRME + 1
    expect(t.falhou(limite)).toBe(ESPERAS[0])
    expect(t.falhou(limite)).toBe(ESPERAS[1])
    t.zerar()
    expect(t.falhou(limite)).toBe(ESPERAS[0])
  })
})

describe('quando o app desiste', () => {
  type Pedido = { aoTravar: () => void; semPlaca: (qual: Placa) => void }
  let pedido: Pedido
  let guardado: Map<string, string>
  const avisos: string[] = []

  async function abrir(vidro: 'auto' | 'ligado' | 'simples') {
    vi.resetModules()
    const { criarLoja } = await import('../src/estado/loja')
    const config = criarLoja({ estilo: 'vidro', vidro, animacoes: 'completas', modo: 'navegador' })
    vi.doMock('../src/estado/config', () => ({ config, mudarConfig: async (c: object) => config.mudar(c) }))
    vi.doMock('../src/estado/abas', () => ({ abas: criarLoja({ vista: 'inicio' }), estaAnonimo: () => false }))
    vi.doMock('../src/estado/tela', () => ({ aberto: criarLoja({ grade: false }) }))
    const reger = vi.fn((p: Pedido) => void (pedido = p))
    vi.doMock('../src/vidro/regente', () => ({ reger }))
    const { comecarVidro, usarVidro, vidroLigado } = await import('../src/vidro/encaixe')
    comecarVidro((porque) => avisos.push(porque))
    return { vale: vidroLigado.ler, usarVidro, config, reger }
  }

  beforeEach(() => {
    avisos.length = 0
    guardado = new Map()
    vi.stubGlobal('localStorage', { getItem: (n: string) => guardado.get(n) ?? null, setItem: (n: string, v: string) => guardado.set(n, v), removeItem: (n: string) => guardado.delete(n) })
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }))
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    for (const m of ['estado/config', 'estado/abas', 'estado/tela', 'vidro/regente']) vi.doUnmock(`../src/${m}`)
  })

  it('com "Ligado", avisa, diz que é a placa, e a chave liga de novo mesmo sem mudar a escolha', async () => {
    const { vale, usarVidro, config, reger } = await abrir('ligado')
    await vi.waitFor(() => expect(reger).toHaveBeenCalled())
    pedido.semPlaca('falhou')
    expect(vale()).toEqual({ ligado: false, motivo: 'placa', pode: true })
    expect(avisos).toEqual(['placa'])
    expect(guardado.size).toBe(0)
    usarVidro()
    expect(config.ler().vidro).toBe('ligado')
    expect(vale()).toEqual({ ligado: true, motivo: null, pode: true })
  })

  it('no "Automático", avisa a pessoa, uma vez só, e lembra na próxima abertura', async () => {
    const { reger } = await abrir('auto')
    await vi.waitFor(() => expect(reger).toHaveBeenCalled())
    pedido.semPlaca('falhou')
    expect(avisos).toEqual(['placa'])
    const { vale, usarVidro } = await abrir('auto')
    expect(vale()).toEqual({ ligado: false, motivo: 'placa', pode: true })
    expect(avisos).toEqual(['placa'])
    usarVidro()
    expect(vale().ligado).toBe(true)
    expect(guardado.size).toBe(0)
  })

  it('aparelho sem placa de vídeo não é falha: fica a versão simples, sem aviso', async () => {
    const { vale, reger } = await abrir('auto')
    await vi.waitFor(() => expect(reger).toHaveBeenCalled())
    pedido.semPlaca('fraca')
    expect(vale()).toEqual({ ligado: false, motivo: 'placa', pode: true })
    expect(avisos).toEqual([])
    expect(guardado.size).toBe(0)
  })

  it('a lentidão continua como era', async () => {
    const { vale, config, reger } = await abrir('auto')
    await vi.waitFor(() => expect(reger).toHaveBeenCalled())
    pedido.aoTravar()
    expect([vale().motivo, avisos, guardado.get('vidro')]).toEqual(['lento', ['lento'], 'lento'])
    config.mudar({ vidro: 'ligado' })
    expect(vale().ligado).toBe(true)
    pedido.aoTravar()
    expect(vale().ligado).toBe(true)
  })
})
