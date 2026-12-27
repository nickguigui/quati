// A primeira abertura: a ordem dos passos, o que já vem marcado, e sair dela de qualquer passo.

import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import pt from '../../idiomas/pt-BR.json'

type Botao = ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: string }

let PrimeiraVez: () => ReactNode
let config: typeof import('../src/estado/config').config
let botoes: Map<string, Botao>
/** Em que passo está. O React do servidor não guarda nada entre um desenho e outro. */
let passo: { n: number; sentido: number }

const funcao = (id: string, pacotes: string[], disponivel = true) => ({ id, depende: [], disponivel, ligada: pacotes.includes('simples'), pacotes })
const FUNCOES = [funcao('abas', ['simples', 'completo', 'zen']), funcao('importacao', ['completo'], false), funcao('zen', ['completo', 'zen'], false)]

function desenhar() {
  botoes = new Map()
  const html = renderToStaticMarkup(<PrimeiraVez />)
  return {
    html,
    pergunta: html.match(/<h1[^>]*>([^<]*)</)?.[1],
    grupos: [...html.matchAll(/role="radiogroup" aria-label="([^"]*)"/g)].map((m) => m[1]),
    marcados: [...html.matchAll(/<label.*?<\/label>/g)].filter(([l]) => /<input[^>]* checked=""/.test(l)).map(([l]) => l.replace(/<[^>]*>/g, ' ').trim()),
  }
}
const apertar = (nome: string) => {
  expect([...botoes.keys()], nome).toContain(nome)
  botoes.get(nome)!.onClick!({} as never)
  return desenhar()
}

beforeEach(async () => {
  vi.resetModules()
  passo = { n: 0, sentido: 0 }
  const nada = () => {}
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: { style: { setProperty: nada }, dataset: {} } }))
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'] })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: nada })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  vi.stubGlobal('CSS', { supports: () => true })
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  vi.stubGlobal('addEventListener', nada)
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async () => ({}), Channel: class {} }))
  vi.doMock('react', async (original) => {
    const real = await original<typeof import('react')>()
    const useState = (i: unknown) => (typeof i === 'object' && i && 'sentido' in i ? [passo, (novo: typeof passo) => (passo = novo)] : real.useState(i))
    return { ...real, useState }
  })
  vi.doMock('../src/estado/loja', async (original) => ({ ...(await original<object>()), usar: (l: { ler: () => unknown }, f: (x: unknown) => unknown) => f(l.ler()) }))
  vi.doMock('../src/pecas/Folha', () => ({ Folha: ({ children }: { children: ReactNode }) => children }))
  vi.doMock('../src/pecas/Botao', () => ({
    BotaoIcone: () => null,
    Botao: ({ tipo: _, ...resto }: Botao) => {
      botoes.set(resto['aria-label'] ?? String(resto.children), resto)
      return <button {...resto} />
    },
  }))
  const textos = await import('../src/textos')
  const { funcoes } = await import('../src/estado/ligadas')
  ;({ config } = await import('../src/estado/config'))
  ;({ PrimeiraVez } = await import('../src/telas/PrimeiraVez'))
  await textos.trocarIdioma('pt-BR')
  funcoes.mudar({ lista: FUNCOES as never })
  config.mudar({ primeiraVez: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const m of ['@tauri-apps/api/core', 'react', '../src/estado/loja', '../src/pecas/Folha', '../src/pecas/Botao']) vi.doUnmock(m)
})

it('faz cinco perguntas, com tudo já marcado, e só então acaba', () => {
  let tela = desenhar()
  const visto = [[tela.pergunta, tela.grupos, tela.marcados.length]]
  for (let i = 0; i < 4; i++) {
    tela = apertar(pt['primeira.continuar'])
    visto.push([tela.pergunta, tela.grupos, tela.marcados.length])
  }
  expect(visto).toEqual([
    [pt['primeira.idioma'], [pt['ajustes.idioma']], 1],
    [pt['primeira.estilo'], [pt['aparencia.estilo'], pt['tema.titulo']], 2],
    [pt['primeira.barra'], [pt['aparencia.barra'], pt['aparencia.organizacao']], 2],
    [pt['primeira.busca'], [pt['ajustes.busca']], 1],
    [pt['primeira.pacotes'], [pt['funcoes.pacotes']], 1],
  ])
  expect(tela.marcados[0]).toMatch(/^Simples/)
  expect(config.ler().primeiraVez).toBe(true)
  expect(apertar(pt['primeira.comecar']).html).toBe('')
  expect(config.ler().primeiraVez).toBe(false)
})

it.each([0, 1, 2, 3])('Pular tudo encerra no passo %i, sem mexer no que está marcado', (n) => {
  passo = { n, sentido: 1 }
  desenhar()
  const { primeiraVez: _, ...antes } = config.ler()
  expect(apertar(pt['primeira.pular']).html).toBe('')
  expect(config.ler()).toEqual({ ...antes, primeiraVez: false })
})

it('Voltar volta um passo, e não existe no primeiro; no último, não há o que pular', () => {
  desenhar()
  expect(botoes.has(pt['geral.voltar'])).toBe(false)
  apertar(pt['primeira.continuar'])
  expect(apertar(pt['geral.voltar']).pergunta).toBe(pt['primeira.idioma'])
  passo = { n: 4, sentido: 1 }
  desenhar()
  expect([...botoes.keys()]).toEqual([pt['geral.voltar'], pt['primeira.comecar']])
})

it('Completo e Zen dizem o que trazem, do mesmo jeito que o Simples', () => {
  passo = { n: 4, sentido: 1 }
  const { html } = desenhar()
  for (const p of ['simples', 'completo', 'zen'] as const) for (const texto of [pt[`pacote.${p}`], pt[`pacote.${p}_nota`]]) expect(html).toContain(texto)
  expect(html).toContain(pt['f.zen.nome'])
})
