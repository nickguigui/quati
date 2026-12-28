// Quando a interface mostra algo anônimo, o plugin precisa saber antes de a tela ser pintada.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let mandados: boolean[]
let pintar: () => void
let app: { abas: typeof import('../src/estado/abas'); tela: typeof import('../src/estado/tela'); eventos: typeof import('../src/estado/eventos') }

const assentar = () => vi.advanceTimersByTimeAsync(50)

/** O bastante de React para uma peça sem desenho: os efeitos rodam, e ela repete quando algo que leu muda. */
function reactDeMentira() {
  let largar: (() => void)[] = []
  const React = {
    useSyncExternalStore<T>(ouvir: (f: () => void) => () => void, ler: () => T) {
      const lido = ler()
      largar.push(ouvir(() => Object.is(ler(), lido) || pintar()))
      return lido
    },
    useLayoutEffect: (f: () => void) => f(),
    createContext: () => ({}),
    useContext: () => null,
  }
  const montar = (Peca: () => null) => {
    pintar = () => {
      largar.forEach((f) => f())
      largar = []
      Peca()
    }
    pintar()
  }
  return { React, montar }
}

async function comecar(aparelho = 'Android') {
  vi.resetModules()
  mandados = []
  vi.stubGlobal('navigator', { userAgent: aparelho, languages: ['pt-BR'] })
  const { React, montar } = reactDeMentira()
  vi.doMock('react', async (original) => ({ ...(await original<object>()), ...React }))
  const [abas, tela, eventos, { Frente }] = await Promise.all([import('../src/estado/abas'), import('../src/estado/tela'), import('../src/estado/eventos'), import('../src/estado/frente')])
  app = { abas, tela, eventos }
  montar(Frente)
  await assentar()
}
async function abrir(url: string, anonima = false) {
  app.abas.novaAba(anonima)
  app.abas.abrirUrl(url)
  await assentar()
}
/** O aviso sai sozinho depois de uns segundos. Aqui, na hora. */
async function semAviso() {
  const { avisos, tirarAviso } = await import('../src/estado/avisos')
  tirarAviso(avisos.ler().atual!.id)
  await assentar()
}
const grade = async (aberta: boolean) => {
  app.tela.aberto.mudar({ grade: aberta })
  await assentar()
}

beforeEach(async () => {
  vi.useFakeTimers()
  const alvo = () => new EventTarget() as EventTarget & Record<string, unknown>
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(alvo(), { documentElement: { style: { setProperty() {} }, dataset: {}, toggleAttribute() {} } }))
  vi.stubGlobal('matchMedia', () => Object.assign(alvo(), { matches: false }))
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  let proxima = 1
  vi.doMock('@tauri-apps/api/core', () => ({
    Channel: class {},
    invoke: async (comando: string, d: any) => {
      if (comando === 'plugin:paginas|esconder_miniatura') mandados.push(d.sim)
      if (comando === 'baixas_listar') return []
      return comando === 'plugin:paginas|abrir' ? { aba: proxima++ } : {}
    },
  }))
  await comecar()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('react')
  vi.doUnmock('@tauri-apps/api/core')
})

it('a interface que recomeça manda sempre o valor atual, e só repete quando muda', async () => {
  expect(mandados).toEqual([false])
  await abrir('https://a.exemplo/')
  await grade(true)
  await grade(false)
  expect(mandados).toEqual([false])
  await comecar()
  expect(mandados).toEqual([false])
})

it('o início anônimo esconde, e o comum mostra de novo', async () => {
  app.abas.novaAba(true)
  await assentar()
  expect(mandados).toEqual([false, true])
  app.abas.novaAba()
  await assentar()
  expect(mandados).toEqual([false, true, false])
})

it('a página anônima esconde', async () => {
  await abrir('https://a.exemplo/', true)
  expect(mandados).toEqual([false, true])
})

it('a grade com aba anônima esconde só enquanto está aberta, mesmo sobre uma página comum', async () => {
  await abrir('https://a.exemplo/', true)
  await abrir('https://b.exemplo/')
  mandados = []
  await grade(true)
  expect(mandados).toEqual([true])
  await grade(false)
  expect(mandados).toEqual([true, false])
  await grade(true)
  app.abas.fechar(app.abas.abas.ler().lista.find((a) => a.anonima)!.id)
  await assentar()
  expect(mandados).toEqual([true, false, true, false])
})

it('a tela de downloads esconde enquanto mostra algo anônimo', async () => {
  const { default: downloads } = await import('../src/funcoes/downloads')
  const desligar = downloads.ligar()
  const baixar = (id: number, anonima: boolean) => app.eventos.repartir({ tipo: 'baixa', id, aba: 1, nome: 'x.pdf', url: 'https://a.exemplo/x.pdf', recebido: 1, total: 1, estado: 'pronta', anonima })
  app.tela.abrirTela('downloads')
  baixar(1, false)
  await assentar()
  expect(mandados).toEqual([false])
  baixar(2, true)
  await assentar()
  expect(mandados).toEqual([false, true])
  await semAviso()
  app.tela.fecharTudo()
  await assentar()
  expect(mandados).toEqual([false, true, false])
  app.tela.abrirTela('downloads')
  desligar()
  await assentar()
  expect(mandados).toEqual([false, true, false, true, false])
})

it('o aviso com o nome de um arquivo anônimo esconde, mesmo sobre uma página comum', async () => {
  const { default: downloads } = await import('../src/funcoes/downloads')
  downloads.ligar()
  await abrir('https://a.exemplo/')
  const baixar = (id: number, anonima: boolean) => app.eventos.repartir({ tipo: 'baixa', id, aba: 9, nome: 'x.pdf', url: 'https://a.exemplo/x.pdf', recebido: 1, total: 1, estado: 'pronta', anonima })
  baixar(1, false)
  await assentar()
  expect(mandados).toEqual([false])
  baixar(2, true)
  await assentar()
  expect(mandados).toEqual([false, true])
  await semAviso()
  expect(mandados).toEqual([false, true, false])
})

it('no computador não manda nada', async () => {
  await comecar('Windows')
  app.abas.novaAba(true)
  await assentar()
  expect(mandados).toEqual([])
})
