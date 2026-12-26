// O Android refaz a tela com o app aberto: a interface recomeça do zero, e o motor continua com as
// páginas. Aqui o motor, o banco e o `localStorage` sobrevivem a cada `comecar()`, como no aparelho.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Guardada = { url: string; titulo: string; ativa: boolean }
type Pagina = { url: string; anonima: boolean }
const LOCAL = `https://${'0f'.repeat(16)}.local.qoto.invalid/jogo.html`
const u = (letra: string) => `https://${letra.toLowerCase()}.exemplo/`
/** `*` marca a que estava na tela. */
const guardadas = (...nomes: string[]): Guardada[] => nomes.map((n) => ({ url: u(n[0]!), titulo: n[0]!, ativa: n.endsWith('*') }))

let banco: Guardada[]
let gravacoes: Guardada[][]
let falhas: Set<string>
let motor: { abas: Map<number, Pagina>; ativa: number; proxima: number; chamadas: string[] }
let local: Map<string, string>
/** Resolve `ouvir`. Nulo: o motor responde na hora. */
let demora: Promise<void> | null
let app: { abas: typeof import('../src/estado/abas'); funcoes: typeof import('../src/estado/funcoes'); eventos: typeof import('../src/estado/eventos'); loja: typeof import('../src/estado/loja') }
let ligada: boolean

const assentar = (ms = 50) => vi.advanceTimersByTimeAsync(ms)

function rust(comando: string, d: any): unknown {
  if (falhas.has(comando)) throw 'banco_indisponivel'
  const avisar = () => app?.eventos.repartir({ tipo: 'abas', ativa: motor.ativa, lista: [...motor.abas.keys()] })
  const nome = comando.replace('plugin:paginas|', '')
  if (nome !== comando) motor.chamadas.push(nome)
  switch (nome) {
    case 'funcao_ligar': ligada = d.ligada // e responde como o de baixo
    case 'funcoes_listar': return [{ id: 'abas', depende: [], disponivel: true, ligada, pacotes: [] }]
    case 'abas_ler': return banco
    case 'abas_guardar': return gravacoes.push((banco = d.abas))
    case 'abrir': {
      const aba = motor.proxima++
      motor.abas.set(aba, { url: d.url, anonima: d.anonima })
      avisar()
      return { aba }
    }
    case 'trocar': motor.ativa = d.aba; return avisar()
    case 'fechar': motor.abas.delete(d.aba); return avisar()
    case 'foto': return { foto: '' }
    default: return {}
  }
}

/** O mesmo que `main.tsx` faz, sem desenhar. */
async function comecar() {
  vi.resetModules()
  const [abas, funcoes, eventos, loja, { sessao }, { rasgarNota }] = await Promise.all([
    import('../src/estado/abas'), import('../src/estado/funcoes'), import('../src/estado/eventos'), import('../src/estado/loja'), import('../src/estado/sessao'), import('../src/estado/nota'),
  ])
  app = { abas, funcoes, eventos, loja }
  eventos.aoChegar('abas', abas.aoMudarAbas)
  eventos.aoChegar('pagina', abas.aoMudarPagina)
  eventos.aoChegar('caiu', abas.aoCair)
  const lista = [...motor.abas.keys()]
  sessao.motor = (demora ?? Promise.resolve()).then(() => {
    if (!lista.length) return rasgarNota()
    sessao.viva = true
    abas.aoMudarAbas({ tipo: 'abas', ativa: motor.ativa, lista })
  })
  if (!demora) await sessao.motor
  await funcoes.comecarFuncoes()
  await assentar()
}
/** O motor conta a página, como faz logo depois de `ouvir`. Sem número, conta todas. */
async function contar(...numeros: number[]) {
  for (const n of numeros.length ? numeros : motor.abas.keys()) {
    const { url, anonima } = motor.abas.get(n)!
    app.eventos.repartir({ tipo: 'pagina', aba: n, url, titulo: url && new URL(url).host[0]!.toUpperCase(), anonima, carregando: false, progresso: 1 })
  }
  await assentar()
}
async function refazer() {
  // Os relógios da interface de antes morrem com ela.
  vi.clearAllTimers()
  gravacoes = []
  await comecar()
}
async function abrir(letra: string, anonima = false) {
  app.abas.novaAba(anonima)
  app.abas.abrirUrl(u(letra))
  await assentar()
  await contar(motor.ativa)
}
/** Toca em uma aba da lista, pelo lugar dela. */
async function tocar(lugar: number) {
  app.abas.mostrar(app.abas.abas.ler().lista[lugar]!.id)
  await assentar()
  await contar(motor.ativa)
}

const estado = () => app.abas.abas.ler()
const letra = (url: string) => (url === LOCAL ? 'arquivo' : url && new URL(url).host[0]!.toUpperCase())
/** Cada aba como `A1`: a letra do site e o número no motor, 0 se está dormindo. */
const tela = () => estado().lista.map((a) => letra(a.url) + a.nativa)
const naTela = () => (estado().vista === 'pagina' ? letra(app.abas.abaAtual()!.url) + app.abas.abaAtual()!.nativa : 'inicio')
const noBanco = () => banco.map((g) => letra(g.url) + (g.ativa ? '*' : '')).join(' ')

beforeEach(() => {
  vi.useFakeTimers()
  banco = []
  gravacoes = []
  falhas = new Set()
  motor = { abas: new Map(), ativa: 0, proxima: 1, chamadas: [] }
  local = new Map()
  demora = null
  ligada = true
  const alvo = () => new EventTarget() as EventTarget & Record<string, unknown>
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', Object.assign(alvo(), { documentElement: { style: { setProperty() {} }, dataset: {} } }))
  vi.stubGlobal('navigator', { userAgent: 'Android', languages: ['pt-BR'] })
  vi.stubGlobal('localStorage', { getItem: (c: string) => local.get(c) ?? null, setItem: (c: string, v: string) => local.set(c, v), removeItem: (c: string) => local.delete(c) })
  vi.stubGlobal('matchMedia', () => Object.assign(alvo(), { matches: false }))
  vi.stubGlobal('innerWidth', 360)
  vi.stubGlobal('innerHeight', 740)
  vi.stubGlobal('addEventListener', () => {})
  vi.stubGlobal('removeEventListener', () => {})
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async (c: string, d: unknown) => rust(c, d), Channel: class {} }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('@tauri-apps/api/core')
})

// A nota pode faltar. Sem ela, o que se perde é só o lugar exato do que não está no banco.
describe.each([['com a nota', true], ['sem a nota', false]])('%s', (_, comNota) => {
  const refeita = async () => {
    if (!comNota) local.clear()
    await refazer()
  }

  it('as que ninguém tocou continuam, na mesma ordem, e nada é gravado antes de juntar', async () => {
    banco = guardadas('A', 'B*', 'C')
    await comecar()
    await contar()
    expect(tela()).toEqual(['A0', 'B1', 'C0'])
    await refeita()
    expect(gravacoes).toEqual([])
    await contar()
    expect(tela()).toEqual(['A0', 'B1', 'C0'])
    expect(naTela()).toBe('B1')
    expect(noBanco()).toBe('A B* C')
    expect(gravacoes.every((g) => g.length === 3)).toBe(true)
  })

  it('a ordem é a da tela, e não a em que as páginas abriram', async () => {
    banco = guardadas('A', 'B', 'C', 'D*')
    await comecar()
    await contar()
    await tocar(0)
    await tocar(2)
    await refeita()
    await contar(2, 3, 1)
    expect(tela()).toEqual(['A2', 'B0', 'C3', 'D1'])
    expect(naTela()).toBe('C3')
    expect(noBanco()).toBe('A B C* D')
  })

  it('duas abas com o mesmo endereço continuam sendo duas', async () => {
    banco = guardadas('A', 'B', 'A*', 'A')
    await comecar()
    await contar()
    expect(tela()).toEqual(['A0', 'B0', 'A1', 'A0'])
    await refeita()
    await contar()
    expect(tela()).toEqual(['A0', 'B0', 'A1', 'A0'])
    expect(naTela()).toBe('A1')
    expect(noBanco()).toBe('A B A* A')
  })

  it('a anônima com o endereço de uma guardada não toma o lugar dela', async () => {
    banco = guardadas('A*', 'B')
    await comecar()
    await contar()
    await abrir('B', true)
    await refeita()
    await contar()
    expect(tela()).toEqual(['A1', 'B0', 'B2'])
    expect(estado().lista.map((a) => a.anonima)).toEqual([false, false, true])
    expect(naTela()).toBe('B2')
    expect(noBanco()).toBe('A B')
  })

  it('a que a pessoa fechou enquanto as outras não contavam não volta', async () => {
    banco = guardadas('A', 'B', 'C*')
    await comecar()
    await contar()
    await tocar(0)
    await refeita()
    await contar(1)
    app.abas.fechar(estado().lista.find((a) => a.nativa === 1)!.id)
    await assentar()
    expect(gravacoes).toEqual([])
    await contar(2)
    expect(tela()).toEqual(['A2', 'B0'])
    expect(noBanco()).toBe('A* B')
  })

  it('a página que anda no meio da espera não deixa uma cópia para trás', async () => {
    banco = guardadas('A', 'B', 'C*')
    await comecar()
    await contar()
    await tocar(0)
    await refeita()
    await contar(1)
    motor.abas.get(1)!.url = u('Z')
    await contar(1)
    await contar(2)
    expect(tela()).toEqual(['A2', 'B0', 'Z1'])
    expect(noBanco()).toBe('A* B Z')
  })

  it('aberta durante a espera, fica no fim, mesmo com o endereço de uma que dorme', async () => {
    banco = guardadas('A*', 'B', 'C')
    await comecar()
    await contar()
    await refeita()
    await abrir('B')
    await contar(1)
    expect(tela()).toEqual(['A1', 'B0', 'C0', 'B2'])
    expect(naTela()).toBe('B2')
    expect(noBanco()).toBe('A B C B*')
  })

  it('a que nunca chegou ao banco continua, no fim', async () => {
    banco = guardadas('A*', 'B')
    await comecar()
    await contar()
    falhas.add('abas_guardar')
    await abrir('D')
    expect(noBanco()).toBe('A* B')
    falhas.clear()
    await refeita()
    await contar()
    expect(tela()).toEqual(['A1', 'B0', 'D2'])
    expect(naTela()).toBe('D2')
    expect(noBanco()).toBe('A B D*')
  })

  it('sem conseguir ler, não grava por cima, e junta quando conseguir', async () => {
    banco = guardadas('A*', 'B', 'C')
    await comecar()
    await contar()
    falhas.add('abas_ler')
    await refeita()
    await contar()
    await abrir('D')
    await assentar(10_000)
    expect(gravacoes).toEqual([])
    falhas.clear()
    await assentar(60_000)
    expect(tela()).toEqual(['A1', 'B0', 'C0', 'D2'])
    expect(noBanco()).toBe('A B C D*')
  })

  it('com uma página calada, não grava por cima, por mais que demore', async () => {
    banco = guardadas('A', 'B', 'C*')
    await comecar()
    await contar()
    await tocar(0)
    await refeita()
    await contar(1)
    await assentar(10 * 60_000)
    expect(gravacoes).toEqual([])
    expect(noBanco()).toBe('A* B C')
    await contar(2)
    expect(tela()).toEqual(['A2', 'B0', 'C1'])
    expect(noBanco()).toBe('A* B C')
  })

  it('uma janela em branco não prende as outras para sempre', async () => {
    banco = guardadas('A*', 'B')
    await comecar()
    await contar()
    motor.abas.set(motor.proxima++, { url: '', anonima: false })
    await refeita()
    await contar()
    expect(gravacoes).toEqual([])
    await assentar(3000)
    expect(tela()).toEqual(['A1', 'B0', '2'])
    expect(noBanco()).toBe('A* B')
  })

  it.each(['o endereço', 'a leitura'])('desligar enquanto espera %s não deixa nada para trás, nem grava', async (qual) => {
    banco = guardadas('A*', 'B')
    await comecar()
    await contar()
    falhas.add('abas_ler')
    await refeita()
    if (qual === 'a leitura') await contar()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await app.funcoes.ligarFuncao('abas', false)
    await assentar()
    // As três escutas são as de `comecar`.
    expect([app.loja.escutasAbertas(), vi.getTimerCount()]).toEqual([3, 0])
    falhas.clear()
    await contar()
    await assentar(60_000)
    expect(gravacoes).toEqual([])
    await app.funcoes.ligarFuncao('abas', true)
    await contar()
    expect(tela()).toEqual(['A1', 'B0'])
    expect(noBanco()).toBe('A* B')
  })
})

describe('o lugar do que não está no banco', () => {
  it('anônima, arquivo do aparelho e janela de site continuam onde estavam', async () => {
    banco = guardadas('A*', 'B', 'C')
    await comecar()
    await contar()
    // Um arquivo e uma janela entram ao lado da aba da vez.
    motor.abas.set(motor.proxima++, { url: LOCAL, anonima: false })
    motor.ativa = 2
    app.eventos.repartir({ tipo: 'abas', ativa: 2, lista: [1, 2] })
    await contar(2)
    await abrir('X', true)
    await abrir('D')
    await tocar(2)
    const antes = ['A1', 'arquivo2', 'B5', 'C0', 'X3', 'D4']
    expect(tela()).toEqual(antes)
    await refazer()
    await contar()
    expect(tela()).toEqual(antes)
    expect(naTela()).toBe('B5')
    expect(noBanco()).toBe('A B* C D')
  })

  it('a página que andou enquanto a interface recomeçava é a mesma aba', async () => {
    banco = guardadas('A', 'B*', 'C')
    await comecar()
    await contar()
    motor.abas.get(1)!.url = u('Z')
    await refazer()
    await contar()
    expect(tela()).toEqual(['A0', 'Z1', 'C0'])
    expect(noBanco()).toBe('A Z* C')
  })

  it('a nota de uma gravação que não chegou ao banco não troca uma aba por outra', async () => {
    banco = guardadas('A', 'B', 'C*')
    await comecar()
    await contar()
    falhas.add('abas_guardar')
    app.abas.fechar(estado().lista[1]!.id)
    await abrir('D')
    expect(tela()).toEqual(['A0', 'C1', 'D2'])
    falhas.clear()
    await refazer()
    await contar()
    expect(tela()).toEqual(['A0', 'B0', 'C1', 'D2'])
    expect(noBanco()).toBe('A B C D*')
  })

  it('a nota do app que fechou não vale para as abas do que abriu', async () => {
    banco = guardadas('A', 'B*')
    await comecar()
    await contar()
    motor = { abas: new Map(), ativa: 0, proxima: 1, chamadas: [] }
    falhas.add('funcoes_listar')
    await comecar()
    await abrir('D')
    falhas.clear()
    await refazer()
    await contar()
    expect(tela()).toEqual(['A0', 'B0', 'D1'])
    expect(noBanco()).toBe('A B D*')
  })

  it('sem poder escrever nem ler a nota, as abas ainda vão para o banco e voltam', async () => {
    const quebrado = () => {
      throw new Error('QuotaExceededError')
    }
    vi.stubGlobal('localStorage', { getItem: quebrado, setItem: quebrado, removeItem: quebrado })
    banco = guardadas('A', 'B*', 'C')
    await comecar()
    await contar()
    await abrir('D')
    expect(banco.map((g) => g.url)).toEqual([u('A'), u('B'), u('C'), u('D')])
    await refazer()
    await contar()
    expect(banco.map((g) => g.url).sort()).toEqual([u('A'), u('B'), u('C'), u('D')])
  })

  it('a nota só tem números', async () => {
    await comecar()
    await abrir('A')
    await abrir('X', true)
    expect(local.size).toBe(1)
    expect([...local.values()][0]!.replace(/ordem|atual|anonimo|banco|true|false/g, '')).toMatch(/^[-\d{}[\],:"]+$/)
  })
})

describe('onde a pessoa estava', () => {
  it('no início, continua nele, e Avançar leva à mesma aba', async () => {
    banco = guardadas('A', 'B*')
    await comecar()
    await contar()
    await tocar(0)
    app.abas.irAoInicio()
    await assentar()
    await refazer()
    await contar()
    expect(naTela()).toBe('inicio')
    app.abas.avancar()
    expect(naTela()).toBe('A2')
  })

  it('o início anônimo continua anônimo', async () => {
    await comecar()
    await abrir('A')
    app.abas.novaAba(true)
    await assentar()
    await refazer()
    await contar()
    expect(estado()).toMatchObject({ vista: 'inicio', inicioAnonimo: true, atual: 0 })
  })

  it('a página parada continua na tela, e não abre de novo sozinha', async () => {
    banco = guardadas('A*', 'B')
    await comecar()
    await contar()
    motor.abas.delete(1)
    app.eventos.repartir({ tipo: 'caiu', aba: 1 } as never)
    await assentar()
    await tocar(1)
    await tocar(0).catch(() => {})
    expect(app.abas.abaAtual()).toMatchObject({ url: u('A'), caida: true })
    motor.chamadas = []
    await refazer()
    await contar()
    expect(tela()).toEqual(['A0', 'B2'])
    expect(app.abas.abaAtual()).toMatchObject({ url: u('A'), caida: true })
    expect(estado().vista).toBe('pagina')
    expect(motor.chamadas).not.toContain('abrir')
  })

  it('quem já saiu para o início não é levado de volta', async () => {
    banco = guardadas('A*', 'B')
    await comecar()
    await contar()
    await refazer()
    app.abas.irAoInicio()
    await contar()
    expect(naTela()).toBe('inicio')
    expect(tela()).toEqual(['A1', 'B0'])
  })
})

it('com o motor atrasado, espera a resposta dele antes de ler e de gravar', async () => {
  banco = guardadas('A*', 'B')
  await comecar()
  await contar()
  let responder = () => {}
  demora = new Promise((ok) => (responder = ok))
  motor.chamadas = []
  await refazer()
  await assentar(5000)
  expect(tela()).toEqual([])
  responder()
  await contar()
  expect(tela()).toEqual(['A1', 'B0'])
  expect(motor.chamadas).not.toContain('abrir')
  expect(noBanco()).toBe('A* B')
})

describe('quando o banco recusa a gravação', () => {
  it('a próxima mudança tenta de novo', async () => {
    await comecar()
    await abrir('A')
    falhas.add('abas_guardar')
    await abrir('B')
    expect(noBanco()).toBe('A*')
    falhas.clear()
    // Nada que vá para o banco mudou: só a página andando.
    app.eventos.repartir({ tipo: 'pagina', aba: 2, url: u('B'), titulo: 'B', carregando: true, progresso: 0.5 })
    await assentar()
    expect(noBanco()).toBe('A B*')
  })

  it('o que já está lá não é gravado de novo', async () => {
    await comecar()
    await abrir('A')
    gravacoes = []
    for (const progresso of [0.2, 0.5, 0.9]) app.eventos.repartir({ tipo: 'pagina', aba: 1, url: u('A'), titulo: 'A', carregando: true, progresso })
    app.abas.irAoInicio()
    await assentar()
    expect(gravacoes.length).toBe(1)
  })
})
