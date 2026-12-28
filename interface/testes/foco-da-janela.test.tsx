// Ao fechar uma tela, o foco volta a quem a abriu. Se foi um item do menu, que já sumiu, vai para o botão do menu.

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

class Peca {
  isConnected = true
  constructor(public aceita = true, public dentro: Peca[] = []) {}
  contains = (outra: unknown) => outra === this || this.dentro.includes(outra as Peca)
  querySelector = () => null
  focus() {
    if (this.aceita) pagina.activeElement = this
  }
}

let pagina: { body: Peca; activeElement: Peca; documentElement: object; querySelectorAll: (o_que: string) => Peca[] }
let botoes: Peca[]
let janela: Peca
/** O que o React faria ao abrir e ao fechar, na ordem em que os efeitos foram declarados. */
let efeitos: (() => void | (() => void))[]

type Janelas = typeof import('../src/pecas/Janela')
const ajustes = ({ TelaInteira }: Janelas) => <TelaInteira titulo="Ajustes" aoVoltar={() => {}}>{null}</TelaInteira>
const dialogo = (urgente: boolean) => ({ Dialogo }: Janelas) => <Dialogo titulo="" botoes={null} aoFechar={() => {}} urgente={urgente} />

async function abrirEFechar(quem: Peca, aoFechar = () => {}, qual: (j: Janelas) => ReactNode = ajustes) {
  const janelas = await import('../src/pecas/Janela')
  pagina.activeElement = quem
  renderToStaticMarkup(qual(janelas))
  const limpar = efeitos.map((f) => f())
  expect(pagina.activeElement).toBe(janela)
  aoFechar()
  for (const f of limpar) f?.()
  await Promise.resolve()
  return pagina.activeElement
}

beforeEach(() => {
  vi.resetModules()
  efeitos = []
  janela = new Peca()
  botoes = [new Peca()]
  const body = new Peca()
  pagina = Object.assign(new EventTarget(), {
    body,
    activeElement: body,
    documentElement: { style: { setProperty() {} }, dataset: {} },
    querySelectorAll: (o_que: string) => (o_que === '[data-abre-menu]' ? botoes : []),
  })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', pagina)
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'] })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  vi.stubGlobal('addEventListener', () => {})
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async () => ({}), Channel: class {} }))
  vi.doMock('react', async (original) => {
    const real = await original<typeof import('react')>()
    // Só a janela pede uma referência vazia: é o elemento dela.
    const useRef = (i: unknown) => (i === null ? { current: janela } : real.useRef(i))
    return { ...real, useRef, useEffect: (f: () => void) => void efeitos.push(f) }
  })
  vi.doMock('../src/estado/loja', async (original) => ({ ...(await original<object>()), usar: (l: { ler: () => unknown }, f: (x: unknown) => unknown) => f(l.ler()) }))
  vi.doMock('../src/pecas/Botao', () => ({ BotaoIcone: () => null }))
  vi.doMock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (dentro: ReactNode) => dentro }))
  vi.doMock('motion/react-m', () => ({ div: ({ children }: { children: unknown }) => children }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const m of ['@tauri-apps/api/core', 'react', '../src/estado/loja', '../src/pecas/Botao', 'react-dom', 'motion/react-m']) vi.doUnmock(m)
})

it('o item do menu liso já saiu da página: o foco vai para o botão do menu', async () => {
  const item = new Peca()
  expect(await abrirEFechar(item, () => { item.isConnected = false; pagina.activeElement = pagina.body })).toBe(botoes[0])
})

it('o item do menu de vidro continua na página, mas escondido, e não aceita o foco', async () => {
  const item = new Peca()
  expect(await abrirEFechar(item, () => { item.aceita = false; pagina.activeElement = pagina.body })).toBe(botoes[0])
})

it('com um site aberto, pula o botão de vidro, que está guardado', async () => {
  botoes = [new Peca(false), new Peca()]
  expect(await abrirEFechar(pagina.body)).toBe(botoes[1])
})

it('quem abriu ainda está à vista: o foco é dele', async () => {
  const quem = new Peca()
  expect(await abrirEFechar(quem)).toBe(quem)
})

it('não tira o foco de quem o pegou enquanto a tela fechava', async () => {
  const campo = new Peca()
  expect(await abrirEFechar(new Peca(), () => campo.focus())).toBe(campo)
})

it('a pergunta do site não veio do menu: o foco não vai para a barra, que assim pode sumir', async () => {
  expect(await abrirEFechar(pagina.body, () => { pagina.activeElement = pagina.body }, dialogo(true))).toBe(pagina.body)
})

it('o diálogo do próprio app volta ao menu', async () => {
  expect(await abrirEFechar(pagina.body, () => { pagina.activeElement = pagina.body }, dialogo(false))).toBe(botoes[0])
})
