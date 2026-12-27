// No computador, o site fica por cima da interface. O que abre sobre a página só pode aparecer com ele escondido:
// antes disso, a peça se anima sem ninguém ver, e o toque da pessoa cai no site.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let siteNaFrente: boolean
let voltou: () => void
let app: { abas: typeof import('../src/estado/abas'); frente: typeof import('../src/estado/frente') }
/** Cada vez em que uma peça pôde aparecer com o site ainda por cima. */
let tapadas: number

const passar = (ms = 600) => vi.advanceTimersByTimeAsync(ms)
const conferir = () => void (siteNaFrente && app.frente.frente.ler().pronta && tapadas++)

/** Abre uma peça por cima da página e devolve como fechá-la. */
function abrirPeca() {
  limpezas = []
  app.frente.useFrente()
  const minhas = limpezas
  return () => minhas.forEach((f) => f())
}
let limpezas: (() => void)[] = []

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  siteNaFrente = true
  voltou = () => {}
  tapadas = 0
  const alvo = () => new EventTarget() as EventTarget & Record<string, unknown>
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('navigator', { userAgent: 'Windows', languages: ['pt-BR'] })
  vi.stubGlobal('document', Object.assign(alvo(), { documentElement: { style: { setProperty() {} }, dataset: {}, toggleAttribute() {} } }))
  vi.stubGlobal('matchMedia', () => Object.assign(alvo(), { matches: false }))
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 16))
  vi.stubGlobal('innerWidth', 1000)
  vi.stubGlobal('innerHeight', 700)
  let id = 0
  const efeito = (f: () => void | (() => void)) => void limpezas.push(f() ?? (() => {}))
  vi.doMock('react', async (original) => ({
    ...(await original<object>()),
    useId: () => `peca${id++}`,
    useEffect: efeito,
    useLayoutEffect: efeito,
    useSyncExternalStore: <T>(_: unknown, ler: () => T) => ler(),
  }))
  vi.doMock('motion/react', async (original) => ({ ...(await original<object>()), useIsPresent: () => true }))
  vi.doMock('@tauri-apps/api/core', () => ({
    Channel: class {},
    invoke: async (comando: string, d: any) => {
      await new Promise((ok) => setTimeout(ok, 5))
      if (comando === 'baixas_listar') return []
      if (comando === 'plugin:paginas|menu_abrir' && JSON.stringify(d).includes('foto-pronta')) siteNaFrente = false
      if (comando === 'plugin:paginas|menu_fechar') {
        siteNaFrente = true
        conferir()
        voltou()
      }
      return comando === 'plugin:paginas|abrir' ? { aba: 1 } : {}
    },
  }))
  const [abas, frente] = await Promise.all([import('../src/estado/abas'), import('../src/estado/frente')])
  app = { abas, frente }
  app.abas.abrirUrl('https://a.exemplo/')
  await passar()
  frente.frente.ouvir(conferir)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  for (const m of ['react', 'motion/react', '@tauri-apps/api/core']) vi.doUnmock(m)
})

it('uma peça só aparece com o site escondido', async () => {
  const fechar = abrirPeca()
  conferir()
  expect(app.frente.frente.ler().pronta).toBe(false)
  await passar()
  expect(siteNaFrente).toBe(false)
  expect(app.frente.frente.ler().pronta).toBe(true)
  fechar()
  await passar()
  expect(siteNaFrente).toBe(true)
  expect(app.frente.frente.ler().pronta).toBe(false)
  expect(tapadas).toBe(0)
})

it('a página pergunta de novo assim que o site volta', async () => {
  const fechar = abrirPeca()
  await passar()
  voltou = () => {
    voltou = () => {}
    abrirPeca()
    conferir()
  }
  fechar()
  await passar()
  expect(siteNaFrente).toBe(false)
  expect(app.frente.frente.ler().pronta).toBe(true)
  expect(tapadas).toBe(0)
})
