import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decidir, ehRuim } from '../src/vidro/decidir'

const AQUI = join(import.meta.dirname, '../src/vidro')
const AMOSTRA = join(import.meta.dirname, '../../amostras/liquid-glass/fonte')

describe('componentes do vidro', () => {
  const dentro = (pasta: string) => readdirSync(pasta, { recursive: true, encoding: 'utf8' }).filter((a) => statSync(join(pasta, a)).isFile()).sort()

  it('são os da amostra aprovada, byte a byte', () => {
    const meus = dentro(join(AQUI, 'components'))
    expect(meus).toEqual(dentro(join(AMOSTRA, 'src/components')))
    expect(meus.length).toBeGreaterThan(5)
    for (const a of meus) expect(readFileSync(join(AQUI, 'components', a)).equals(readFileSync(join(AMOSTRA, 'src/components', a))), a).toBe(true)
  })

  it('levam a licença junto', () => {
    expect(readFileSync(join(AQUI, 'components/liquid-glass/LICENSE'), 'utf8')).toMatch(/MIT License/)
    expect(readFileSync(join(AQUI, 'licencas/UI-SDK-Apache-2.0.txt'), 'utf8')).toMatch(/Apache License/)
  })

  it('só o que chega por import() conhece o kit', () => {
    const encaixe = readFileSync(join(AQUI, 'encaixe.tsx'), 'utf8')
    expect([...encaixe.matchAll(/from '\.\/([^']+)'/g)].map((m) => m[1])).toEqual(['decidir'])
    expect(encaixe).toMatch(/import\('\.\/regente'\)/)
  })
})

describe('se o vidro vale', () => {
  const nada = { menosMovimento: false, maisContraste: false, coresProprias: false }
  const base = { estilo: 'vidro', vidro: 'auto', animacoes: 'completas', sistema: nada, lento: false, placa: 'boa' } as const
  const motivo = (mais: Partial<Parameters<typeof decidir>[0]>) => decidir({ ...base, ...mais }).motivo

  it('vale no estilo Vidro, com tudo em ordem', () => {
    expect(decidir(base)).toEqual({ ligado: true, motivo: null, pode: true })
  })
  it('é só do estilo Vidro', () => {
    for (const estilo of ['console', 'pontos', 'estudio'] as const) expect(decidir({ ...base, estilo, vidro: 'ligado' })).toEqual({ ligado: false, motivo: 'estilo', pode: false })
  })
  it('sai com menos movimento, menos transparência, mais contraste e cores próprias', () => {
    expect(motivo({ animacoes: 'reduzidas' })).toBe('movimento')
    expect(motivo({ sistema: { ...nada, menosMovimento: true } })).toBe('movimento')
    expect(motivo({ sistema: { ...nada, maisContraste: true } })).toBe('contraste')
    expect(motivo({ sistema: { ...nada, coresProprias: true } })).toBe('contraste')
  })
  it('a troca do app não passa por cima de quem escolheu', () => {
    expect(motivo({ lento: true })).toBe('lento')
    expect(motivo({ placa: 'fraca' })).toBe('placa')
    for (const mais of [{ lento: true }, { placa: 'fraca' }, { sistema: { ...nada, maisContraste: true } }] as const) expect(decidir({ ...base, vidro: 'ligado', ...mais }).ligado).toBe(true)
    expect(motivo({ vidro: 'simples' })).toBe('escolha')
  })
  it('quando a placa falha e o app desiste, a chave oferece o vidro de novo, até para quem escolheu "Ligado"', () => {
    for (const vidro of ['auto', 'ligado'] as const) expect(decidir({ ...base, vidro, placa: 'falhou' })).toEqual({ ligado: false, motivo: 'placa', pode: true })
    expect(motivo({ vidro: 'simples', placa: 'falhou' })).toBe('escolha')
  })
  it('sem ter como desenhar, a chave não muda nada', () => {
    expect(decidir({ ...base, vidro: 'ligado', placa: 'nenhuma' })).toEqual({ ligado: false, motivo: 'placa', pode: false })
  })
})

describe('quando está travando', () => {
  const quadros = (n: number, ms: number) => Array.from({ length: n }, () => ms)
  it('um quadro atrasado sozinho não conta', () => {
    expect(ehRuim([...quadros(38, 16.7), 60], 60)).toBe(false)
    expect(ehRuim(quadros(24, 28), 60)).toBe(false)
  })
  it('conta a animação aos trancos e a parada longa', () => {
    expect(ehRuim(quadros(17, 41), 60)).toBe(true)
    expect(ehRuim([...quadros(20, 16.7), 380], 60)).toBe(true)
  })
  it('em tela de 120 quadros, 60 ainda é bom', () => {
    expect(ehRuim(quadros(42, 16.7), 120)).toBe(false)
  })
})
