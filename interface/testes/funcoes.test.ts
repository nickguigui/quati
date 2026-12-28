// Cada função ligada e desligada, contando escutas e relógios, com um Rust de mentira.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const REGRAS: [string, string[]][] = [
  ['abas', []], ['anonima', ['abas']], ['favoritos', []], ['historico', []], ['downloads', []], ['player_html', []], ['suspender_abas', ['abas']], ['vibracao', []], ['efeitos_sonoros', []], ['barra_some', []],
]

function navegador() {
  const alvo = () => new EventTarget() as EventTarget & Record<string, unknown>
  const janela = alvo()
  const documento = Object.assign(alvo(), { documentElement: { style: { setProperty() {} }, dataset: {}, toggleAttribute() {} }, querySelector: () => null })
  const guardado = new Map<string, string>()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', documento)
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'], vibrate: () => true })
  vi.stubGlobal('localStorage', { getItem: (c: string) => guardado.get(c) ?? null, setItem: (c: string, v: string) => guardado.set(c, v), removeItem: (c: string) => guardado.delete(c) })
  vi.stubGlobal('matchMedia', () => Object.assign(alvo(), { matches: false }))
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  vi.stubGlobal('CSS', { supports: () => true })
  let abertas = 0
  vi.stubGlobal('addEventListener', (t: string, f: EventListener, o?: AddEventListenerOptions) => (abertas++, janela.addEventListener(t, f, o)))
  vi.stubGlobal('removeEventListener', (t: string, f: EventListener, o?: AddEventListenerOptions) => (abertas--, janela.removeEventListener(t, f, o)))
  return { escutas: () => abertas }
}

function rust() {
  const desligadas = new Set(REGRAS.map(([id]) => id))
  const chamadas: [string, any][] = []
  const falhas: Record<string, string> = {}
  let proxima = 1
  const listar = () => REGRAS.map(([id, depende]) => ({ id, depende, disponivel: true, ligada: !desligadas.has(id) && depende.every((d) => !desligadas.has(d)), pacotes: ['simples', 'completo', 'zen'] }))
  const responder = (comando: string, d: any): unknown => {
    chamadas.push([comando, d])
    if (falhas[comando]) throw falhas[comando]
    switch (comando) {
      case 'funcoes_listar': return listar()
      case 'funcao_ligar':
        for (const [id, depende] of REGRAS) {
          if (d.ligada && (id === d.id || REGRAS.find((r) => r[0] === d.id)![1].includes(id))) desligadas.delete(id)
          if (!d.ligada && (id === d.id || depende.includes(d.id))) desligadas.add(id)
        }
        return listar()
      case 'plugin:paginas|abrir': return { aba: proxima++ }
      case 'plugin:paginas|voltar': return { voltou: false }
      case 'plugin:paginas|foto': return { foto: '' }
      case 'destino': return { tipo: 'abrir', url: `https://${d.texto}/` }
      case 'html_pendente': return null
      case 'abas_ler': case 'favoritos_listar': case 'baixas_listar': case 'recentes_listar': case 'historico_listar': case 'sons_listar': return []
      default: return {}
    }
  }
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async (c: string, d: unknown) => responder(c, d), Channel: class {} }))
  return { chamadas, falhas, de: (nome: string) => chamadas.filter(([c]) => c === nome).map(([, d]) => d) }
}

let fora: ReturnType<typeof navegador>
let motor: ReturnType<typeof rust>
let app: { abas: typeof import('../src/estado/abas'); funcoes: typeof import('../src/estado/funcoes'); loja: typeof import('../src/estado/loja'); eventos: typeof import('../src/estado/eventos'); fotos: typeof import('../src/estado/fotos'); indicador: typeof import('../src/estado/indicador') }
const assentar = () => vi.advanceTimersByTimeAsync(50)

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  fora = navegador()
  motor = rust()
  const [abas, funcoes, loja, eventos, fotos, indicador] = await Promise.all([
    import('../src/estado/abas'), import('../src/estado/funcoes'), import('../src/estado/loja'), import('../src/estado/eventos'), import('../src/estado/fotos'), import('../src/estado/indicador'),
  ])
  app = { abas, funcoes, loja, eventos, fotos, indicador }
  app.eventos.aoChegar('abas', abas.aoMudarAbas)
  app.eventos.aoChegar('pagina', abas.aoMudarPagina)
  await funcoes.comecarFuncoes()
  await assentar()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('@tauri-apps/api/core')
})

const conta = () => ({ escutas: app.loja.escutasAbertas(), janela: fora.escutas(), relogios: vi.getTimerCount() })
const abrir = async (url: string) => {
  app.abas.novaAba()
  app.abas.abrirUrl(url)
  await assentar()
  const { atual, lista } = app.abas.abas.ler()
  const { nativa } = lista.find((a) => a.id === atual)!
  app.eventos.repartir({ tipo: 'pagina', aba: nativa, url, titulo: url, carregando: false, progresso: 1 })
  return nativa
}

describe('ligar e desligar', () => {
  it.each(REGRAS.map(([id]) => id))('%s não deixa nada para trás', async (id) => {
    const antes = conta()
    await app.funcoes.ligarFuncao(id, true)
    await assentar()
    // Com uma página aberta, para os relógios de quem os tem ficarem armados.
    await abrir('https://um.exemplo/')
    await app.funcoes.ligarFuncao(REGRAS.find((r) => r[0] === id)![1][0] ?? id, false)
    await assentar()
    app.abas.fechar(app.abas.abas.ler().atual)
    await assentar()
    expect(conta()).toEqual(antes)
  })

  it('quem trabalha escuta algo enquanto está ligado', async () => {
    const antes = conta()
    for (const id of ['abas', 'historico', 'downloads', 'player_html', 'suspender_abas']) await app.funcoes.ligarFuncao(id, true)
    await app.funcoes.ligarFuncao('vibracao', true)
    await assentar()
    expect(conta().escutas).toBeGreaterThanOrEqual(antes.escutas + 6)
    expect(conta().janela).toBe(antes.janela + 1)
  })

  it('no computador, o que é só do celular nem é buscado', async () => {
    const buscados: string[] = []
    for (const [userAgent, esperado] of [['Windows NT 10.0', ['downloads']], ['Android', ['barraSome', 'downloads', 'vibracao']]] as const) {
      vi.resetModules()
      vi.stubGlobal('navigator', { userAgent, languages: ['pt-BR'], vibrate: () => true })
      buscados.length = 0
      for (const nome of ['barraSome', 'vibracao', 'downloads']) vi.doMock(`../src/funcoes/${nome}`, () => (buscados.push(nome), { default: {} }))
      const { comecarFuncoes, ligarFuncao } = await import('../src/estado/funcoes')
      await comecarFuncoes()
      for (const id of ['barra_some', 'vibracao', 'downloads']) await ligarFuncao(id, true)
      await assentar()
      expect(buscados.sort(), userAgent).toEqual(esperado)
    }
  })

  it('desligar enquanto o código chega não liga depois', async () => {
    const antes = conta()
    const ligando = app.funcoes.ligarFuncao('downloads', true)
    const desligando = app.funcoes.ligarFuncao('downloads', false)
    await Promise.all([ligando, desligando])
    await assentar()
    expect(conta()).toEqual(antes)
  })
})

describe('histórico', () => {
  it('anota a aba da última sessão quando ela abre, e não a que já estava aberta', async () => {
    await abrir('https://antes.exemplo/')
    const [dormindo] = app.abas.devolverAbas([{ url: 'https://ontem.exemplo/', titulo: 'Ontem', ativa: false }], [], null)
    await app.funcoes.ligarFuncao('historico', true)
    await assentar()
    app.abas.mostrar(dormindo!.id)
    await assentar()
    app.eventos.repartir({ tipo: 'pagina', aba: app.abas.achar(dormindo!.id)!.nativa, url: 'https://ontem.exemplo/', titulo: 'Ontem', carregando: false })
    await assentar()
    expect(motor.de('historico_registrar')).toEqual([{ url: 'https://ontem.exemplo/', titulo: 'Ontem' }])
  })

  describe('com a tela refeita', () => {
    const contar = (aba: number, url: string, carregando = false) => app.eventos.repartir({ tipo: 'pagina', aba, url, titulo: url, carregando, progresso: carregando ? 0.3 : 1 })
    const anotadas = () => motor.de('historico_registrar').map((d) => d.url)
    /** O que `main.tsx` faz quando o motor responde que há abas vivas. */
    const adotar = (sessao: { viva: boolean }) => {
      sessao.viva = true
      app.abas.aoMudarAbas({ tipo: 'abas', ativa: 1, lista: [1, 2, 3] })
    }

    it.each(['antes', 'depois'])('não anota de novo as abas vivas, com os endereços chegando %s de a função ligar', async (quando) => {
      const { sessao } = await import('../src/estado/sessao')
      adotar(sessao)
      // O Android refaz a página da frente, e ela diz que está carregando.
      const contarTodas = () => (contar(1, 'https://a.exemplo/', true), contar(2, 'https://b.exemplo/'), contar(3, ''))
      if (quando === 'antes') contarTodas()
      await app.funcoes.ligarFuncao('historico', true)
      await assentar()
      if (quando === 'depois') contarTodas()
      contar(1, 'https://a.exemplo/')
      contar(2, 'https://b.exemplo/')
      await assentar()
      expect(anotadas()).toEqual([])

      // Visitas de verdade: um link em cada uma, voltar, uma aba nova, e a janela em branco que ganhou página.
      contar(1, 'https://a.exemplo/2', true)
      contar(1, 'https://a.exemplo/2')
      contar(2, 'https://b.exemplo/2')
      contar(1, 'https://a.exemplo/')
      contar(3, 'https://c.exemplo/', true)
      contar(3, 'https://c.exemplo/')
      app.eventos.repartir({ tipo: 'abas', ativa: 1, lista: [1, 2, 3, 4] })
      contar(4, 'https://b.exemplo/')
      await assentar()
      expect(anotadas()).toEqual(['https://a.exemplo/2', 'https://b.exemplo/2', 'https://a.exemplo/', 'https://c.exemplo/', 'https://b.exemplo/'])
      // Recarregar não é outra visita.
      contar(2, 'https://b.exemplo/2', true)
      contar(2, 'https://b.exemplo/2')
      await assentar()
      expect(anotadas()).toHaveLength(5)
    })

    it('com o motor atrasado, também não anota de novo', async () => {
      const { sessao } = await import('../src/estado/sessao')
      let responder = () => {}
      sessao.motor = new Promise<void>((ok) => (responder = ok)).then(() => adotar(sessao))
      await app.funcoes.ligarFuncao('historico', true)
      await assentar()
      responder()
      await assentar()
      contar(1, 'https://a.exemplo/')
      contar(1, 'https://a.exemplo/2')
      await assentar()
      expect(anotadas()).toEqual(['https://a.exemplo/2'])
    })
  })
})

describe('suspender', () => {
  const MINUTO = 60_000
  it('solta as paradas, menos a ativa, a que baixa e a que toca som', async () => {
    await app.funcoes.ligarFuncao('suspender_abas', true)
    const [parada, baixa, som, ativa] = [await abrir('https://a.exemplo/'), await abrir('https://b.exemplo/'), await abrir('https://c.exemplo/'), await abrir('https://d.exemplo/')]
    app.indicador.indicador.mudar({ abas: [baixa] })
    app.eventos.repartir({ tipo: 'pagina', aba: som, url: 'https://c.exemplo/', carregando: false, som: true })
    await vi.advanceTimersByTimeAsync(14 * MINUTO)
    expect(motor.de('plugin:paginas|suspender')).toEqual([])
    await vi.advanceTimersByTimeAsync(2 * MINUTO)
    expect(motor.de('plugin:paginas|suspender')).toEqual([{ aba: parada }])
    app.eventos.repartir({ tipo: 'pagina', aba: som, url: 'https://c.exemplo/', carregando: false, som: false })
    app.indicador.indicador.mudar({ abas: [] })
    await assentar()
    expect(motor.de('plugin:paginas|suspender').map((d) => d.aba).sort()).toEqual([parada, baixa, som])
    expect(ativa).toBe(4)
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1)
  })
})

describe('motor antigo', () => {
  it.each(['html_pendente', 'plugin:paginas|abrir'])('%s cai na janela que explica, e não no erro genérico', async (comando) => {
    const [{ aberto }, { avisos }] = await Promise.all([import('../src/estado/tela'), import('../src/estado/avisos')])
    motor.falhas[comando] = 'motor_antigo'
    await app.funcoes.ligarFuncao('player_html', true)
    await assentar()
    app.eventos.repartir({ tipo: 'arquivoRecebido' })
    if (comando !== 'html_pendente') app.abas.abrirUrl('https://um.exemplo/')
    await assentar()
    expect(aberto.ler().motorAntigo).toBe(true)
    expect(avisos.ler().atual).toBeNull()
  })
})

describe('abas e motor', () => {
  it('o motor termina na aba que a tela mostra, com trocas seguidas', async () => {
    await app.funcoes.ligarFuncao('abas', true)
    await abrir('https://a.exemplo/')
    await abrir('https://b.exemplo/')
    const [a, b] = app.abas.abas.ler().lista.map((x) => x.id)
    for (let i = 0; i < 7; i++) app.abas.mostrar(i % 2 ? b! : a!)
    await assentar()
    expect(motor.de('plugin:paginas|trocar').at(-1)).toEqual({ aba: 1 })
  })

  it('fechar antes de o motor responder não deixa a página aberta lá', async () => {
    app.abas.abrirUrl('https://a.exemplo/')
    app.abas.fechar(app.abas.abas.ler().atual)
    await assentar()
    const abriu = motor.de('plugin:paginas|abrir').length
    expect(motor.de('plugin:paginas|fechar').length).toBe(abriu)
    expect(app.abas.abas.ler()).toMatchObject({ lista: [], vista: 'inicio' })
  })

  it('só aceita ícone que seja PNG embutido', async () => {
    const aba = await abrir('https://a.exemplo/')
    app.abas.aoChegarIcone({ tipo: 'icone', aba, dados: 'https://a.exemplo/espiao.png' })
    app.abas.aoChegarIcone({ tipo: 'icone', aba, dados: 'data:image/svg+xml,<svg/>' })
    expect(app.abas.abaAtual()!.icone).toBeNull()
    app.abas.aoChegarIcone({ tipo: 'icone', aba, dados: 'data:image/png;base64,AAAA' })
    expect(app.abas.abaAtual()!.icone).toBe('data:image/png;base64,AAAA')
  })

  it('guarda no máximo seis fotos', async () => {
    const jpeg = 'data:image/jpeg;base64,AAAA'
    const { paginas } = await import('../src/ponte/paginas')
    vi.spyOn(paginas, 'foto').mockResolvedValue({ foto: jpeg })
    for (let i = 0; i < 9; i++) {
      await abrir(`https://s${i}.exemplo/`)
      await app.fotos.fotografar(app.abas.abas.ler().atual)
    }
    expect(app.fotos.fotos.ler().de.size).toBe(6)
  })
})
