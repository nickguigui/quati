// A troca de estilo: uma vez só, sem esperar para sempre, e seca quando não há movimento.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const app = vi.hoisted(() => ({ move: true, mudou: [] as object[], arte: Promise.resolve() }))
vi.mock('../src/estado/config', () => ({ movimento: () => ({ move: app.move }), mudarConfig: async (c: object) => void app.mudou.push(c) }))
vi.mock('../src/marca/arte', () => ({ artePronta: () => app.arte }))
vi.mock('react-dom', () => ({ flushSync: (f: () => void) => f() }))

const { trocarTela, trocarVisual } = await import('../src/movimento/troca')

/** Guarda o que o motor receberia. Cada troca só termina quando o teste manda. */
let trocas: { atualizar: () => Promise<void>; falhar: (e: Error) => void; pulou: boolean }[]
let janela: EventTarget
let embaixo: EventTarget
const comApi = () => ({
  body: { offsetHeight: 0 },
  documentElement: janela,
  elementFromPoint: () => (trocas.at(-1)!.pulou ? embaixo : null),
  fonts: { ready: Promise.resolve() },
  startViewTransition: (atualizar: () => Promise<void>) => {
    let falhar = (_: Error) => {}
    const fim = new Promise<void>((_, nao) => (falhar = nao))
    const troca = { atualizar, falhar, pulou: false }
    trocas.push(troca)
    const mudada = new Promise<void>((ok) => (troca.atualizar = () => atualizar().then(ok)))
    return { ready: fim, finished: fim, updateCallbackDone: mudada, skipTransition: () => ((troca.pulou = true), falhar(new Error('AbortError'))) }
  },
})

beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(app, { move: true, mudou: [], arte: Promise.resolve() })
  trocas = []
  janela = new EventTarget()
  embaixo = new EventTarget()
  vi.stubGlobal('addEventListener', janela.addEventListener.bind(janela))
  vi.stubGlobal('removeEventListener', janela.removeEventListener.bind(janela))
  vi.stubGlobal('MouseEvent', class extends Event {})
  vi.stubGlobal('document', comApi())
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('muda dentro da troca, e não antes: o motor precisa fotografar a tela de antes', async () => {
  trocarVisual({ estilo: 'console' })
  expect([app.mudou, trocas.length]).toEqual([[], 1])
  await trocas[0]!.atualizar()
  expect(app.mudou).toEqual([{ estilo: 'console' }])
})

it.each<[string, () => unknown]>([
  ['sem movimento', () => (app.move = false)],
  ['em motor sem a troca', () => vi.stubGlobal('document', {})],
])('%s, é seca', (_, f) => {
  f()
  trocarVisual({ estilo: 'pontos' })
  expect([app.mudou, trocas.length]).toEqual([[{ estilo: 'pontos' }], 0])
})

it('espera o desenho do estilo, mas não para sempre', async () => {
  let chegou = () => {}
  app.arte = new Promise((ok) => (chegou = ok))
  trocarVisual({ estilo: 'console' })
  let pronta = false
  void trocas[0]!.atualizar().then(() => (pronta = true))
  await vi.advanceTimersByTimeAsync(100)
  expect(pronta).toBe(false)
  chegou()
  await vi.advanceTimersByTimeAsync(0)
  expect(pronta).toBe(true)

  app.arte = new Promise(() => {})
  trocarVisual({ estilo: 'pontos' })
  pronta = false
  void trocas[1]!.atualizar().then(() => (pronta = true))
  await vi.advanceTimersByTimeAsync(200)
  expect(pronta).toBe(true)
})

it('quem espera a troca só segue com a tela já mudada', async () => {
  let mudou = false
  const fim = trocarTela(() => (mudou = true)).then(() => mudou)
  expect(mudou).toBe(false)
  await trocas[0]!.atualizar()
  expect(await fim).toBe(true)
})

it('o toque no meio da troca chega ao que está embaixo do dedo, e só enquanto ela dura', async () => {
  let toques = 0
  embaixo.addEventListener('click', () => toques++)
  trocarVisual({ estilo: 'console' })
  janela.dispatchEvent(new Event('click'))
  expect([toques, trocas[0]!.pulou]).toEqual([1, true])
  await vi.advanceTimersByTimeAsync(0)
  janela.dispatchEvent(new Event('click'))
  expect(toques).toBe(1)
})

it('uma troca interrompida por outra não vira erro solto', async () => {
  const soltos: unknown[] = []
  const anotar = (e: unknown) => soltos.push(e)
  process.on('unhandledRejection', anotar)
  trocarVisual({ estilo: 'console' })
  trocas[0]!.falhar(new Error('AbortError'))
  vi.useRealTimers()
  await new Promise((ok) => setTimeout(ok, 5))
  process.off('unhandledRejection', anotar)
  expect(soltos).toEqual([])
})
