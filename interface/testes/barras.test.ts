// A barra em qualquer lugar: a conta da tela, o que vai para o motor e quem recebe o toque precisam concordar.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const BARRAS = ['dividida', 'cima', 'baixo'] as const
const ORGANIZACOES = ['classica', 'enxuta'] as const
const TELAS = {
  'em pé': { largura: 360, altura: 740, deitado: false, margens: { cima: 28, baixo: 20, esquerda: 0, direita: 0, teclado: 0 } },
  deitado: { largura: 740, altura: 360, deitado: true, margens: { cima: 24, baixo: 16, esquerda: 36, direita: 0, teclado: 0 } },
  computador: { largura: 1100, altura: 760, deitado: true, margens: { cima: 0, baixo: 0, esquerda: 0, direita: 0, teclado: 0 } },
}
const TECLADO = { 'em pé': [0, 290], deitado: [0, 190], computador: [0] }
const CASOS = (Object.keys(TELAS) as (keyof typeof TELAS)[]).flatMap((t) => BARRAS.flatMap((barra) => ORGANIZACOES.flatMap((organizacao) => TECLADO[t].map((teclado) => [t, barra, organizacao, teclado] as const))))

let chamadas: [string, any][]
let pintar: () => void
let app: { [M in 'abas' | 'eventos' | 'config' | 'pedidos' | 'loja']: any } & { tela: typeof import('../src/estado/tela') }
let foco: Element | null
let janela: EventTarget
let proxima: number
/** O que segura a resposta do motor a `layout`. */
let demora: Promise<void>

const assentar = (ms = 50) => vi.advanceTimersByTimeAsync(ms)
const ultima = (nome: string) => chamadas.filter(([c]) => c === nome).at(-1)?.[1]
/** O bastante de React para `Frente`: os efeitos rodam, e ela repete quando algo que leu muda. */
function reactDeMentira() {
  let largar: (() => void)[] = []
  const React = {
    useSyncExternalStore<T>(ouvir: (f: () => void) => () => void, ler: () => T) {
      const lido = ler()
      largar.push(ouvir(() => Object.is(ler(), lido) || pintar()))
      return lido
    },
    useLayoutEffect: (f: () => void) => f(),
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
  chamadas = []
  proxima = 1
  demora = Promise.resolve()
  foco = null
  vi.stubGlobal('navigator', { userAgent: aparelho, languages: ['pt-BR'] })
  const { React, montar } = reactDeMentira()
  vi.doMock('react', async (original) => ({ ...(await original<object>()), ...React }))
  const [abas, eventos, config, pedidos, loja, tela, { Frente }] = await Promise.all([
    import('../src/estado/abas'), import('../src/estado/eventos'), import('../src/estado/config'), import('../src/estado/pedidos'), import('../src/estado/loja'), import('../src/estado/tela'), import('../src/estado/frente'),
  ])
  app = { abas, eventos, config, pedidos, loja, tela }
  tela.comecarTela()
  eventos.aoChegar('abas', abas.aoMudarAbas)
  eventos.aoChegar('pagina', abas.aoMudarPagina)
  montar(Frente)
  abas.abrirUrl('https://a.exemplo/')
  await assentar()
  eventos.repartir({ tipo: 'pagina', aba: 1, url: 'https://a.exemplo/', carregando: false, progresso: 1 })
  await assentar()
}

beforeEach(async () => {
  vi.useFakeTimers()
  const alvo = () => new EventTarget() as EventTarget & Record<string, unknown>
  janela = alvo()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('addEventListener', janela.addEventListener.bind(janela))
  vi.stubGlobal('removeEventListener', janela.removeEventListener.bind(janela))
  vi.stubGlobal('document', Object.assign(alvo(), { hasFocus: () => true, querySelector: () => foco, documentElement: { style: { setProperty() {} }, dataset: {}, toggleAttribute() {} } }))
  vi.stubGlobal('matchMedia', () => Object.assign(alvo(), { matches: false }))
  vi.stubGlobal('CSS', { supports: () => true })
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  vi.doMock('@tauri-apps/api/core', () => ({
    Channel: class {},
    invoke: async (comando: string, d: any) => {
      chamadas.push([comando.replace('plugin:paginas|', ''), d])
      if (comando === 'baixas_listar') return []
      if (comando === 'plugin:paginas|layout') await demora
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

/** O que o plugin faz com `layout`: soma as margens dele, e embaixo vale a maior entre os gestos e o teclado. */
function doPlugin() {
  const { margens: m, altura } = app.tela.tela.ler()
  const { cima, baixo } = ultima('layout')
  const y = m.cima + cima
  return { y, altura: altura - y - Math.max(m.baixo, m.teclado) - baixo }
}
const quemRecebe = (y: number) => (ultima('areas').retangulos as number[][]).some(([, de, , a]) => y >= de! && y < de! + a!)

describe.each(CASOS)('%s, barra %s, %s, teclado %i', (nome, barra, organizacao, teclado) => {
  beforeEach(async () => {
    const t = TELAS[nome]
    app.tela.tela.mudar({ ...t, margens: { ...t.margens, teclado } })
    app.config.config.mudar({ barra, organizacao })
    await assentar()
  })

  it('a tela e o motor dão o mesmo número', () => {
    const { y, altura } = app.tela.areaDaPagina(app.tela.tela.ler())
    expect({ y, altura }).toEqual(doPlugin())
  })
  it('a barra está do lado pedido, e cabem os 48 px de cada toque', () => {
    const { cima, baixo } = app.tela.alturaDasBarras(app.tela.tela.ler())
    const dividida = barra === 'dividida' && nome === 'em pé'
    expect(cima > 0).toBe(barra !== 'baixo')
    expect(baixo > 0).toBe(barra === 'baixo' || dividida)
    for (const lado of [cima, baixo]) if (lado) expect(lado).toBeGreaterThanOrEqual(organizacao === 'classica' && nome === 'em pé' && !dividida ? 2 * 48 : 48)
  })
  it('a página recebe todos os toques dela, e nenhum da barra', () => {
    const { y, altura } = doPlugin()
    expect(altura).toBeGreaterThan(48)
    expect([y - 1, y + altura].filter((v) => v >= 0 && v < app.tela.tela.ler().altura).every(quemRecebe)).toBe(true)
    expect([y, y + altura - 1].some(quemRecebe)).toBe(false)
  })
  it('escondida, a página fica com tudo menos o relógio e os gestos', async () => {
    app.tela.tela.mudar({ escondida: true, recolhida: true })
    await assentar()
    const { margens: m, altura: alto } = app.tela.tela.ler()
    const fundo = Math.max(m.baixo, m.teclado)
    expect(app.tela.areaDaPagina(app.tela.tela.ler())).toMatchObject({ y: m.cima, altura: alto - m.cima - fundo })
    expect(doPlugin()).toEqual({ y: m.cima, altura: alto - m.cima - fundo })
    expect([m.cima, alto - fundo - 1].some(quemRecebe)).toBe(false)
  })
})

it('trocar de barra não mexe na página, e avisa o motor uma vez', async () => {
  const antes = chamadas.length
  app.config.config.mudar({ barra: 'baixo' })
  await assentar()
  expect(chamadas.slice(antes).map(([c]) => c).sort()).toEqual(['areas', 'layout'])
})

it('no computador, um aviso embaixo soma com a barra uma vez só', async () => {
  await comecar('Windows')
  app.config.config.mudar({ barra: 'baixo', organizacao: 'enxuta' })
  const { frente } = await import('../src/estado/frente')
  frente.mudar({ pecas: { aviso: [8, 740 - 56 - 60, 344, 60] } })
  await assentar()
  expect(ultima('layout')).toEqual({ cima: 0, baixo: 116 })
})

describe('a barra que some', () => {
  let parar: () => void
  const t = () => app.tela.tela.ler()
  /** O que `Barras` faz quando a mola para. */
  const chegou = () => (app.tela.tela.mudar({ recolhida: t().escondida }), assentar())
  const rolar = (sentido: string, aba = 1) => app.eventos.repartir({ tipo: 'rolagem', aba, sentido })
  const pagina = (campos: object) => app.eventos.repartir({ tipo: 'pagina', aba: 1, url: 'https://a.exemplo/', carregando: false, progresso: 1, ...campos })
  const sumir = async () => {
    rolar('baixo')
    await assentar()
    expect(t().escondida).toBe(true)
    await chegou()
  }
  beforeEach(async () => {
    const { default: funcao } = await import('../src/funcoes/barraSome')
    parar = funcao.ligar()
  })

  const layouts = () => chamadas.filter(([c]) => c === 'layout').length

  it('a página cresce por baixo antes de a barra sair, e encolhe só depois de ela voltar', async () => {
    const antes = layouts()
    rolar('baixo')
    // O pedido já foi, e a barra espera a resposta. O toque ali ainda é dela.
    expect(ultima('layout')).toEqual({ cima: 0, baixo: 0 })
    expect(t().escondida).toBe(false)
    await assentar()
    expect(t().escondida).toBe(true)
    await chegou()
    expect(quemRecebe(28 + 30)).toBe(false)
    expect(layouts()).toBe(antes + 1)
    rolar('cima')
    await assentar(200)
    expect(layouts()).toBe(antes + 1)
    // A barra já está por cima da página, e o toque ali é dela.
    expect(quemRecebe(28 + 30)).toBe(true)
    await chegou()
    expect(ultima('layout')).toEqual({ cima: 64, baixo: 64 })
    expect(layouts()).toBe(antes + 2)
  })

  it('a barra só sai quando o motor responde, por mais que ele demore', async () => {
    let responder = () => {}
    demora = new Promise<void>((ok) => (responder = ok))
    rolar('baixo')
    await assentar(500)
    expect([t().recolhida, t().escondida]).toEqual([true, false])
    expect(quemRecebe(28 + 30)).toBe(true)
    responder()
    await assentar()
    expect(t().escondida).toBe(true)
  })

  it.each<[string, () => unknown]>([
    ['a pessoa sobe', () => rolar('cima')],
    ['o teclado abre', () => app.tela.tela.mudar({ margens: { ...t().margens, teclado: 290 } })],
    ['a função é desligada', () => parar()],
  ])('se %s enquanto o motor não responde, a barra nem sai', async (_, f) => {
    let responder = () => {}
    demora = new Promise<void>((ok) => (responder = ok))
    rolar('baixo')
    await assentar()
    f()
    responder()
    await assentar(500)
    expect([t().recolhida, t().escondida]).toEqual([false, false])
    expect(ultima('layout')).toEqual({ cima: 64, baixo: 64 })
  })

  it('descer de novo com a barra voltando não mexe na página', async () => {
    await sumir()
    const antes = layouts()
    rolar('cima')
    await assentar()
    rolar('baixo')
    await assentar()
    expect(t().escondida).toBe(true)
    await chegou()
    expect(layouts()).toBe(antes)
  })

  it.each<[string, () => unknown]>([
    ['o topo da página', () => rolar('topo')],
    ['uma página que começa', () => pagina({ carregando: true, progresso: 0.1 })],
    ['outra página, sem avisar que começou', () => pagina({ url: 'https://falso.exemplo/' })],
    ['um erro', () => pagina({ erro: 'sem_internet' })],
    ['a página que parou', () => app.abas.aoCair({ tipo: 'caiu', aba: 1, quebrou: true })],
    ['a tela inicial', () => app.abas.irAoInicio()],
    ['uma pergunta do site', () => app.pedidos.aoPedir({ tipo: 'pedido', pedido: 1, aba: 1, origem: 'https://a.exemplo', especie: 'camera' })],
    ['o teclado', () => app.tela.tela.mudar({ margens: { ...t().margens, teclado: 290 } })],
    ['o menu', () => (app.tela.aberto.mudar({ menu: true }), import('../src/estado/frente').then(({ frente }) => frente.mudar({ donos: ['menu'] })))],
    ['o foco na barra', () => ((foco = {} as Element), janela.dispatchEvent(new Event('focusin')))],
  ])('volta com %s', async (_, f) => {
    await sumir()
    await f()
    expect(t().escondida).toBe(false)
    await chegou()
    expect(app.tela.alturaDasBarras(t())).toEqual({ cima: 64, baixo: 64 })
  })

  it('volta com outra aba, mesmo que seja do mesmo site e já esteja pronta', async () => {
    const primeira = app.abas.abas.ler().atual
    app.abas.novaAba()
    app.abas.abrirUrl('https://a.exemplo/')
    await assentar()
    pagina({ aba: 2 })
    app.abas.mostrar(primeira)
    await assentar()
    await sumir()
    app.abas.mostrar(app.abas.abas.ler().lista[1].id)
    expect(t().escondida).toBe(false)
  })

  it('uma página que recomeça enquanto ainda carregava também a traz', async () => {
    pagina({ carregando: true, progresso: 0.8 })
    await sumir()
    pagina({ carregando: true, progresso: 0.9 })
    expect(t().escondida).toBe(true)
    pagina({ carregando: true, progresso: 0.1 })
    expect(t().escondida).toBe(false)
  })

  it.each<[string, () => unknown]>([
    ['uma pergunta aberta', () => app.pedidos.aoPedir({ tipo: 'pedido', pedido: 1, aba: 1, origem: 'https://a.exemplo', especie: 'camera' })],
    ['um erro', () => pagina({ erro: 'certificado' })],
    ['o teclado', () => app.tela.tela.mudar({ margens: { ...t().margens, teclado: 290 } })],
    ['o foco na barra', () => (foco = {} as Element)],
  ])('não sai com %s', async (_, f) => {
    f()
    rolar('baixo')
    await assentar()
    expect([t().recolhida, t().escondida]).toEqual([false, false])
  })

  it('uma aba de trás não manda nela', async () => {
    rolar('baixo', 7)
    await assentar()
    expect(t().escondida).toBe(false)
    await sumir()
    rolar('cima', 7)
    expect(t().escondida).toBe(true)
  })

  it('desligar a traz de volta e não deixa escuta', async () => {
    const escutas = app.loja.escutasAbertas()
    await sumir()
    parar()
    expect([t().escondida, t().recolhida]).toEqual([false, false])
    expect(app.loja.escutasAbertas()).toBe(escutas - 5)
    rolar('baixo')
    await assentar()
    expect(t().escondida).toBe(false)
  })

  it('no computador, nada escuta e a barra fica: lá um site conseguiria prendê-la escondida', async () => {
    parar()
    await comecar('Windows')
    const escutas = app.loja.escutasAbertas()
    ;(await import('../src/funcoes/barraSome')).default.ligar()
    expect(app.loja.escutasAbertas()).toBe(escutas)
    rolar('baixo')
    await assentar()
    expect([t().escondida, t().recolhida]).toEqual([false, false])
  })
})
