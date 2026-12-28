// Os efeitos sonoros com um áudio de mentira: o que toca, o que não toca e o que sobra ao desligar.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONJUNTOS, ondaDe, TIPOS, type TipoDeSom } from '../src/sons/conjuntos'
import { abrirArquivo, duracaoDoMp3 } from '../src/sons/arquivo'
import { acabar, TAXA } from '../src/sons/sintese'

type Fonte = { buffer: { length: number }; ritmo: number; volume: number; parada: number | null; onended: (() => void) | null }

/** Quanto o áudio de mentira demora para acordar. */
let demora = 20
let contextos: Mesa[] = []
class Mesa {
  state = 'suspended'
  destination = {}
  fontes: Fonte[] = []
  constructor() {
    contextos.push(this)
    void this.resume()
  }
  get currentTime() {
    return performance.now() / 1000
  }
  resume = () => new Promise<void>((ok) => setTimeout(() => {
    if (this.state !== 'closed') this.state = 'running'
    ok()
  }, demora))
  suspend = async () => void (this.state = 'suspended')
  close = async () => void (this.state = 'closed')
  createBuffer = (_canais: number, length: number) => ({ length, copyToChannel() {} })
  createGain = () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: (x: unknown) => x, disconnect() {} })
  createBufferSource() {
    const fonte: Fonte = { buffer: null!, ritmo: 1, volume: 0, parada: null, onended: null }
    return Object.assign(fonte, {
      playbackRate: { set value(v: number) { fonte.ritmo = v } },
      connect: (ganho: { gain: { value: number } }) => ((fonte.volume = ganho.gain.value), ganho),
      start: () => this.fontes.push(fonte),
      stop: (quando: number) => (fonte.parada = quando),
    })
  }
}

/** O que o motor devolve ao abrir um MP3, ou nada se ele não conseguir. */
let aberto: { canais: Float32Array[] } | null = null
class SemSaida {
  async decodeAudioData() {
    if (!aberto) throw new Error('EncodingError')
    const { canais } = aberto
    return { duration: canais[0]!.length / TAXA, numberOfChannels: canais.length, getChannelData: (c: number) => canais[c]! }
  }
}

/** Quadros de MP3 vazios, de 128 kbps em 44,1 kHz: 26 ms cada um. */
function mp3(segundos: number) {
  const quadros = Math.round((segundos * 44_100) / 1152)
  const b = new Uint8Array(quadros * 417)
  for (let i = 0; i < quadros; i++) b.set([0xff, 0xfb, 0x90, 0], i * 417)
  return b.buffer
}
const tom = (segundos: number, forca = 0.9) => Float32Array.from({ length: segundos * TAXA }, (_, i) => forca * Math.sin(i / 8))

let escutas: number
let janela: EventTarget
let sons: typeof import('../src/sons')
let config: typeof import('../src/estado/config').config
let abas: typeof import('../src/estado/abas')
let tela: typeof import('../src/estado/tela')
let loja: typeof import('../src/estado/loja')
let silencioso: import('../src/estado/loja').Loja<{ ligado: boolean }>
let parar = () => {}

const passar = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const tocadas = () => contextos.flatMap((c) => c.fontes)
const mudarSons = (parte: Partial<import('../src/ponte/tipos').Sons>) => config.mudar({ sons: { ...config.ler().sons, ...parte } })
const conta = () => ({ escutas: loja.escutasAbertas(), janela: escutas, relogios: vi.getTimerCount(), audios: contextos.filter((c) => c.state !== 'closed').length })

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  demora = 20
  contextos = []
  aberto = null
  escutas = 0
  janela = new EventTarget()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: { style: { setProperty() {} }, dataset: {} } }))
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'] })
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }))
  vi.stubGlobal('CSS', { supports: () => true })
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  // O Node não separa a ida (`capture`) da volta de um evento. Aqui, cada uma tem o seu nome.
  const nome = (t: string, o?: AddEventListenerOptions) => (o?.capture ? t : t + ' voltando')
  vi.stubGlobal('addEventListener', (t: string, f: EventListener, o?: AddEventListenerOptions) => (escutas++, janela.addEventListener(nome(t, o), f)))
  vi.stubGlobal('removeEventListener', (t: string, f: EventListener, o?: AddEventListenerOptions) => (escutas--, janela.removeEventListener(nome(t, o), f)))
  vi.stubGlobal('AudioContext', Mesa)
  vi.stubGlobal('OfflineAudioContext', SemSaida)
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async () => ({}), Channel: class {} }))
  ;[sons, { config }, abas, tela, loja] = await Promise.all([
    import('../src/sons'), import('../src/estado/config'), import('../src/estado/abas'), import('../src/estado/tela'), import('../src/estado/loja'),
  ])
  silencioso = loja.criarLoja<{ ligado: boolean }>({ ligado: false })
  parar = sons.comecar(silencioso)
})
afterEach(() => {
  parar()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('@tauri-apps/api/core')
})

/** O dedo encosta e, `segurou` depois, sai. */
async function tocarNaTela(segurou = 80) {
  janela.dispatchEvent(new Event('pointerdown'))
  await passar(segurou)
  janela.dispatchEvent(new Event('pointerup'))
}
/** Um clique em um elemento de mentira. `durante` é o que o React faria no meio dele. */
function clicar(alvo: object, durante = () => {}) {
  const passo = (nome: string) => janela.dispatchEvent(Object.defineProperty(new Event(nome), 'target', { value: alvo }))
  passo('click')
  durante()
  passo('click voltando')
}
const botao = { tagName: 'SPAN', closest: () => ({ tagName: 'BUTTON' }) }
const ondaTocada = (n = -1) => tocadas().at(n)!.buffer.length
const doTipo = (tipo: TipoDeSom) => ondaDe(config.ler().estilo, tipo).length

describe('quando toca', () => {
  it('só cria o áudio no primeiro toque', async () => {
    sons.tocar('botoes')
    await passar(1000)
    expect(contextos).toHaveLength(0)
    await tocarNaTela()
    await tocarNaTela()
    expect(contextos).toHaveLength(1)
  })

  it('com o áudio atrasado, descarta o som, e ele não aparece depois', async () => {
    demora = 200
    await tocarNaTela()
    sons.tocar('botoes')
    await passar(1000)
    expect(tocadas()).toHaveLength(0)
    sons.tocar('botoes')
    expect(tocadas()).toHaveLength(1)
  })

  it('no máximo quatro ao mesmo tempo: o quinto tira o mais antigo', async () => {
    await tocarNaTela()
    for (const tipo of TIPOS.slice(0, 5)) sons.tocar(tipo)
    expect(tocadas()).toHaveLength(5)
    expect(tocadas().map((f) => f.parada !== null)).toEqual([true, false, false, false, false])
    // Quem terminou abre lugar.
    tocadas()[1]!.onended!()
    sons.tocar(TIPOS[5])
    expect(tocadas().filter((f) => f.parada !== null)).toHaveLength(1)
  })

  it('toques repetidos: um a cada 80 ms, cada vez mais baixo, e nunca dois do mesmo tipo juntos', async () => {
    await tocarNaTela()
    for (let i = 0; i < 100; i++) {
      sons.tocar('abas_fechar')
      await passar(10)
    }
    const fontes = tocadas()
    expect(fontes.length).toBeGreaterThan(10)
    expect(fontes.length).toBeLessThanOrEqual(13)
    expect(fontes[1]!.volume).toBeLessThan(fontes[0]!.volume)
    expect(fontes.at(-1)!.volume).toBeCloseTo(fontes[0]!.volume * 0.4)
    expect(fontes.slice(0, -1).every((f) => f.parada !== null)).toBe(true)
    await passar(500)
    sons.tocar('abas_fechar')
    expect(tocadas().at(-1)!.volume).toBe(fontes[0]!.volume)
  })

  it('no silencioso nada toca, nem a prévia, e o que estava tocando para', async () => {
    await tocarNaTela()
    sons.tocar('tema')
    silencioso.mudar({ ligado: true })
    expect(tocadas()[0]!.parada).not.toBeNull()
    for (const tipo of TIPOS) sons.tocar(tipo)
    expect(await sons.ouvir('tema')).toBe(false)
    expect(tocadas()).toHaveLength(1)
    silencioso.mudar({ ligado: false })
    sons.tocar('botoes')
    expect(tocadas()).toHaveLength(2)
  })

  it('volume 0 não toca, e o resto segue o volume', async () => {
    await tocarNaTela()
    mudarSons({ volume: 0 })
    sons.tocar('botoes')
    expect(await sons.ouvir('botoes')).toBe(false)
    expect(tocadas()).toHaveLength(0)
    mudarSons({ volume: 100 })
    sons.tocar('botoes')
    mudarSons({ volume: 50 })
    sons.tocar('menus')
    expect(tocadas()[0]!.volume).toBe(1)
    expect(tocadas()[1]!.volume).toBeLessThan(0.5)
  })

  it('tipo desligado não toca, mas a prévia dele sim', async () => {
    await tocarNaTela()
    mudarSons({ abas: false })
    sons.tocar('abas_abrir')
    sons.tocar('abas_fechar')
    expect(tocadas()).toHaveLength(0)
    expect(await sons.ouvir('abas_abrir')).toBe(true)
    expect(ondaTocada()).toBe(doTipo('abas_abrir'))
  })

  it('a prévia espera o áudio acordar, mas não para sempre, e cala o som do próprio botão', async () => {
    const primeira = sons.ouvir('chaves')
    sons.tocar('botoes')
    await passar(50)
    expect(await primeira).toBe(true)
    expect(tocadas()).toHaveLength(1)
    await passar(20_000)
    demora = 5000
    const lenta = sons.ouvir('chaves')
    await passar(6000)
    expect(await lenta).toBe(false)
    expect(tocadas()).toHaveLength(1)
  })

  it('a prévia entra no lugar do que estava tocando', async () => {
    await tocarNaTela()
    sons.tocar('botoes')
    await sons.ouvir('tema')
    await sons.ouvir('menus')
    expect(tocadas().map((f) => f.parada !== null)).toEqual([true, true, false])
  })

  it('sem uso, o áudio descansa, e o toque seguinte o acorda a tempo do clique', async () => {
    await tocarNaTela()
    await passar(16_000)
    expect(contextos[0]!.state).toBe('suspended')
    await tocarNaTela()
    clicar(botao)
    expect(tocadas()).toHaveLength(1)
  })

  it('cada estilo toca o conjunto dele, desde a troca', async () => {
    await tocarNaTela()
    for (const estilo of ['console', 'pontos', 'estudio', 'vidro'] as const) {
      config.mudar({ estilo })
      expect(ondaTocada()).toBe(doTipo('tema'))
      await passar(500)
    }
    expect(tocadas()).toHaveLength(4)
  })
})

describe('o que no app faz som', () => {
  const [abrir, fechar] = [() => abas.novaAba(), () => abas.fechar(abas.abas.ler().atual)]
  beforeEach(() => tocarNaTela())

  it('botão, chave ligada e chave desligada', () => {
    clicar(botao)
    clicar({ tagName: 'INPUT', type: 'checkbox', checked: true })
    expect(tocadas().map((f) => f.buffer.length)).toEqual([doTipo('botoes'), doTipo('chaves')])
    vi.advanceTimersByTime(500)
    clicar({ tagName: 'INPUT', type: 'checkbox', checked: false })
    expect(tocadas()[2]!.ritmo).toBeLessThan(tocadas()[1]!.ritmo)
  })

  it('o que não responde fica calado, e o texto da chave não soa em dobro', () => {
    clicar({ tagName: 'DIV', closest: () => null })
    clicar({ tagName: 'SPAN', closest: () => ({ tagName: 'LABEL' }) })
    clicar({ tagName: 'INPUT', type: 'text' })
    expect(tocadas()).toHaveLength(0)
  })

  it('um clique faz um som só, o que mais importa', () => {
    clicar(botao, () => tela.aberto.mudar({ menu: true }))
    expect(ondaTocada()).toBe(doTipo('menus'))
    vi.advanceTimersByTime(500)
    abas.abrirUrl('https://a.exemplo/')
    clicar(botao, () => (abrir(), tela.fecharTudo()))
    expect(ondaTocada()).toBe(doTipo('abas_abrir'))
    expect(tocadas()).toHaveLength(2)
  })

  it('com o tipo desligado, o botão que abre o menu ainda é um botão', () => {
    mudarSons({ menus: false })
    clicar(botao, () => tela.aberto.mudar({ menu: true }))
    expect(ondaTocada()).toBe(doTipo('botoes'))
  })

  it('aba nova soa uma vez, e não de novo quando ganha endereço', () => {
    abas.abrirUrl('https://a.exemplo/')
    expect(tocadas()).toHaveLength(0)
    abrir()
    expect(ondaTocada()).toBe(doTipo('abas_abrir'))
    vi.advanceTimersByTime(500)
    abas.abrirUrl('https://b.exemplo/')
    expect(tocadas()).toHaveLength(1)
    fechar()
    expect(ondaTocada()).toBe(doTipo('abas_fechar'))
  })

  it('fechar a única aba soa como fechar, e não como a aba nova que aparece no lugar', () => {
    abas.abrirUrl('https://a.exemplo/')
    fechar()
    expect(tocadas().map((f) => f.buffer.length)).toEqual([doTipo('abas_fechar')])
    abas.abrirUrl('https://b.exemplo/')
    vi.advanceTimersByTime(500)
    clicar(botao, fechar)
    expect(tocadas().map((f) => f.buffer.length)).toEqual([doTipo('abas_fechar'), doTipo('abas_fechar')])
  })

  it('as abas da última sessão voltam caladas', () => {
    abas.devolverAbas([1, 2, 3].map((n) => ({ url: `https://${n}.exemplo/`, titulo: '', ativa: false })), [], null)
    expect(tocadas()).toHaveLength(0)
  })

  it('escolher o tema soa; o relógio e o aparelho mudarem, não', () => {
    config.mudar({ busca: 'google' })
    expect(tocadas()).toHaveLength(0)
    clicar({ tagName: 'INPUT', type: 'radio' }, () => config.mudar({ tema: 'escuro' }))
    expect(tocadas().map((f) => f.buffer.length)).toEqual([doTipo('tema')])
  })
})

describe('desligar', () => {
  it('não deixa escuta, relógio nem áudio', async () => {
    parar()
    const antes = conta()
    parar = sons.comecar(silencioso)
    await tocarNaTela()
    aberto = { canais: [tom(1)] }
    await sons.trocarSom('botoes', mp3(1))
    for (const tipo of TIPOS) sons.tocar(tipo)
    expect(conta()).toMatchObject({ janela: antes.janela + 5, escutas: antes.escutas + 5, audios: 1 })
    parar()
    await passar(0)
    expect(conta()).toEqual(antes)
    const quantas = tocadas().length
    sons.tocar('botoes')
    expect(await sons.ouvir('botoes')).toBe(false)
    clicar(botao)
    expect(tocadas()).toHaveLength(quantas)
    expect(contextos).toHaveLength(1)
  })

  it('no meio da prévia e no meio de um arquivo abrindo, também não', async () => {
    await tocarNaTela()
    await passar(16_000)
    const previa = sons.ouvir('tema')
    parar()
    await passar(1000)
    expect(await previa).toBe(false)
    parar = sons.comecar(silencioso)
    aberto = { canais: [tom(1)] }
    const arquivo = sons.trocarSom('tema', mp3(1))
    parar()
    await arquivo
    expect(conta()).toMatchObject({ janela: 0, relogios: 0, audios: 0 })
    parar = sons.comecar(silencioso)
    await tocarNaTela()
    sons.tocar('tema')
    expect(ondaTocada()).toBe(doTipo('tema'))
  })
})

describe('o MP3 da pessoa', () => {
  beforeEach(() => tocarNaTela())

  it('toca no lugar do som, sem mudar de tom na volta, e sai quando a pessoa tira', async () => {
    aberto = { canais: [tom(2), tom(2)] }
    expect(await sons.trocarSom('chaves', mp3(2))).toBe('ok')
    sons.tocar('chaves', true)
    expect(tocadas()[0]).toMatchObject({ ritmo: 1 })
    expect(ondaTocada()).toBeCloseTo(2 * TAXA, -2)
    config.mudar({ estilo: 'pontos' })
    await passar(100)
    sons.tocar('chaves')
    expect(ondaTocada()).toBeCloseTo(2 * TAXA, -2)
    await sons.trocarSom('chaves', null)
    await passar(100)
    sons.tocar('chaves')
    expect(ondaTocada()).toBe(doTipo('chaves'))
  })

  it.each([
    ['grande', new ArrayBuffer(1024 * 1024 + 1)],
    ['longo', mp3(6)],
    ['ruim', new TextEncoder().encode('isto não é um MP3').buffer as ArrayBuffer],
    ['ruim', new ArrayBuffer(0)],
    ['ruim', mp3(1)],
  ])('%s: recusa e volta ao original', async (motivo, dados) => {
    aberto = { canais: [tom(1)] }
    await sons.trocarSom('menus', mp3(1))
    aberto = null
    expect(await sons.trocarSom('menus', dados)).toBe(motivo)
    sons.tocar('menus')
    expect(ondaTocada()).toBe(doTipo('menus'))
  })

  it('vale o último escolhido, mesmo que o primeiro demore mais para abrir', async () => {
    let soltar = () => {}
    const espera = new Promise<void>((ok) => (soltar = ok))
    vi.spyOn(SemSaida.prototype, 'decodeAudioData').mockImplementationOnce(async () => (await espera, { duration: 3, numberOfChannels: 1, getChannelData: () => tom(3) }))
    aberto = { canais: [tom(1)] }
    const primeiro = sons.trocarSom('tema', mp3(3))
    await sons.trocarSom('tema', mp3(1))
    soltar()
    await primeiro
    sons.tocar('tema')
    expect(ondaTocada()).toBeCloseTo(TAXA, -2)
  })

  it('tira o silêncio do começo e baixa o volume de quem vem alto', async () => {
    const onda = new Float32Array(TAXA)
    onda.set(tom(0.5, 1), TAXA / 2)
    aberto = { canais: [onda] }
    const pronta = (await abrirArquivo(mp3(1))) as Float32Array
    expect(pronta.length).toBeCloseTo(TAXA / 2, -2)
    expect(Math.max(...pronta.map(Math.abs))).toBeLessThan(0.3)
  })

  it('mede a duração sem abrir, e pula a etiqueta com a capa', () => {
    expect(duracaoDoMp3(mp3(3))).toBeCloseTo(3, 1)
    const capa = new Uint8Array(10 + 2000 + 417 * 10)
    capa.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 2000 >> 7, 2000 & 127])
    // A capa tem bytes que parecem um quadro.
    capa.set([0xff, 0xfb, 0x90, 0], 500)
    capa.set(new Uint8Array(mp3(10 * (1152 / 44_100))), 2010)
    expect(duracaoDoMp3(capa.buffer)).toBeCloseTo(0.261, 2)
  })

  // Com elas o navegador não pula a etiqueta, e abriria o áudio inteiro que está dentro dela.
  it.each([[3, 0xff], [4, 0xff], [6, 0x80], [7, 0x80], [8, 0x8f], [9, 0xff]])('recusa a etiqueta fora da norma: byte %i em %i', (onde, valor) => {
    const som = new Uint8Array(10 + 417 * 10)
    som.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0])
    som.set(new Uint8Array(mp3(10 * (1152 / 44_100))), 10)
    expect(duracaoDoMp3(som.buffer)).toBeGreaterThan(0.2)
    som[onde] = valor
    expect(duracaoDoMp3(som.buffer)).toBe(0)
  })
})

describe('as ondas', () => {
  const todas = Object.keys(CONJUNTOS).flatMap((estilo) => TIPOS.map((tipo) => [estilo, tipo] as const))
  it.each(todas)('%s, %s: curta, sem estourar e com pontas em zero', (estilo, tipo) => {
    const onda = ondaDe(estilo as keyof typeof CONJUNTOS, tipo)
    expect(onda.length / TAXA).toBeLessThanOrEqual(tipo === 'tema' ? 0.5 : 0.2)
    const pico = Math.max(...onda.map(Math.abs))
    expect(pico).toBeGreaterThan(0.1)
    expect(pico).toBeLessThanOrEqual(0.71)
    expect(Math.abs(onda[0]!) + Math.abs(onda.at(-1)!)).toBe(0)
  })

  it('uma onda vazia continua vazia', () => {
    expect([...acabar(new Float32Array(3))]).toEqual([0, 0, 0])
  })
})
