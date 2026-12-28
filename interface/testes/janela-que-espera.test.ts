// Um site abre uma janela para o endereço de outro e escreve nela antes de o outro responder. O motor conta o
// endereço do outro e depois nenhum. A barra não pode ficar com o domínio de quem nunca abriu.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { naBarra } from '../src/estado/endereco'

const SEM_NOME = 'Página sem nome'
const BANCO = 'https://banco.com.br/'
let abas: typeof import('../src/estado/abas')
const barra = () => naBarra(abas.abaAtual()!, SEM_NOME)
const contar = (url: string, carregando = false) =>
  abas.aoMudarPagina({ tipo: 'pagina', aba: 2, url, titulo: '', carregando, progresso: carregando ? 0.1 : 1, segura: url.startsWith('https:'), anonima: false })
const assentar = () => new Promise((ok) => setTimeout(ok, 5))

beforeEach(async () => {
  vi.resetModules()
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async (c: string) => (c.endsWith('|abrir') ? { aba: 2 } : {}), Channel: class {} }))
  const alvo = () => new EventTarget() as EventTarget & Record<string, unknown>
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(alvo(), { documentElement: { style: { setProperty() {} }, dataset: {}, toggleAttribute() {} } }))
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'] })
  vi.stubGlobal('matchMedia', () => Object.assign(alvo(), { matches: false }))
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  abas = await import('../src/estado/abas')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('@tauri-apps/api/core')
})

it('a janela que um site abriu não fica com o endereço que o motor deixou de contar', () => {
  abas.aoMudarAbas({ tipo: 'abas', ativa: 2, lista: [2] })
  contar('', true)
  contar(BANCO, true)
  contar('')
  expect(barra()).toBe(SEM_NOME)
  expect(abas.abaAtual()!.url).toBe('')
})

it.each([
  ['cancelada', [true, false]],
  ['trocada por outra que nunca responde', [true, true, true]],
  ['trocada, com o motor avisando no meio', [true, false, true]],
  ['que o motor nem disse que começou', [false]],
])('o endereço digitado na janela do golpe não fica na barra com a ida %s', async (_, avisos) => {
  abas.aoMudarAbas({ tipo: 'abas', ativa: 2, lista: [2] })
  contar('')
  abas.abrirUrl(BANCO)
  await assentar()
  for (const carregando of avisos) {
    contar('', carregando)
    expect(barra()).toBe(SEM_NOME)
  }
  contar(BANCO, true)
  expect(barra()).toBe('banco.com.br')
})

it('o que a pessoa pediu fica na barra até o motor contar algum endereço, e só até lá', async () => {
  abas.abrirUrl(BANCO)
  await assentar()
  contar('', true)
  expect(barra()).toBe('banco.com.br')
  contar('https://a.exemplo/', true)
  expect(barra()).toBe('a.exemplo')
  contar('')
  expect(barra()).toBe(SEM_NOME)
})
