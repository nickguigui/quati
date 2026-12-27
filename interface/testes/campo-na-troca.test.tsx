// O vidro e a versão simples têm cada um o seu campo. Quem está digitando quando um dá lugar ao outro não pode perder
// nem o texto nem o cursor.

import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Props = { value: string; onFocus: (e: object) => void; onBlur: (e: object) => void; aoMudar?: (t: string) => void; onChange?: (e: object) => void }
type Efeito = { f: () => void | (() => void); deps?: unknown[]; limpar?: void | (() => void) }

let pagina: { body: object; activeElement: object }
/** O campo que está sendo desenhado agora: as contas do React de mentira são dele. */
let naVez: Tela
let pecas: { Campo: () => null } | null

/** O que o React faz com um campo só: guarda o estado, escreve o valor e roda os efeitos quando o que olham muda. */
class Tela {
  valor = ''
  selectionStart = 0
  selectionEnd = 0
  selectionDirection = 'none'
  guardados: unknown[] = []
  efeitos: Efeito[] = []
  props!: Props
  n = 0
  constructor(public vidro: boolean) {
    this.desenhar()
  }
  get value() {
    return this.valor
  }
  setSelectionRange(de: number, ate: number, sentido: string) {
    Object.assign(this, { selectionStart: Math.min(de, this.valor.length), selectionEnd: Math.min(ate, this.valor.length), selectionDirection: sentido })
  }
  select() {
    this.setSelectionRange(0, this.valor.length, 'none')
  }
  desenhar() {
    naVez = this
    this.n = 0
    const antes = this.efeitos
    this.efeitos = []
    pecas = this.vidro ? { Campo: () => null } : null
    this.props = achar(Campo({ solto: true, enxuta: false, curto: false }))!
    // Escrever o valor joga o cursor para o fim, como no navegador.
    if (this.props.value !== this.valor) {
      this.valor = this.props.value
      this.setSelectionRange(this.valor.length, this.valor.length, 'none')
    }
    this.efeitos.forEach((e, i) => {
      const velho = antes[i]
      if (velho && e.deps?.every((d, j) => Object.is(d, velho.deps?.[j]))) return void (e.limpar = velho.limpar)
      velho?.limpar?.()
      e.limpar = e.f()
    })
  }
  focus() {
    pagina.activeElement = this
    this.props.onFocus({ target: this })
  }
  /** Como o React faz: o campo ainda está na página, com o foco, quando os efeitos são desfeitos. */
  sair() {
    for (const e of this.efeitos) e.limpar?.()
    if (pagina.activeElement === this) pagina.activeElement = pagina.body
  }
  digitar(texto: string, de = texto.length, ate = de, sentido = 'none') {
    this.valor = texto
    this.props.aoMudar?.(texto)
    this.props.onChange?.({ target: { value: texto } })
    this.setSelectionRange(de, ate, sentido)
  }
}

/** As propriedades do `<input>`, ou da peça de vidro que o leva dentro. */
function achar(no: ReactNode): Props | null {
  if (Array.isArray(no)) return no.reduce<Props | null>((a, x) => a ?? achar(x), null)
  if (!isValidElement(no)) return null
  const { type, props } = no as ReactElement<{ children?: ReactNode }>
  if (type === 'input' || type === pecas?.Campo) return props as unknown as Props
  return achar(props.children)
}

let Campo: typeof import('../src/telas/Campo').Campo
const MOCKS = {
  'react': async (original: () => Promise<object>) => {
    const guardar = <T,>(novo: () => T) => (naVez.guardados[naVez.n++] ??= novo()) as T
    return {
      ...(await original()),
      useRef: (i: unknown) => guardar(() => ({ current: i === null && naVez.n === 1 ? naVez : i })),
      useState: (i: unknown) => {
        const tela = naVez
        const caixa = guardar(() => ({ v: i }))
        return [caixa.v, (v: unknown) => { if (caixa.v !== v) { caixa.v = v; tela.desenhar() } }]
      },
      useEffect: () => {},
      useLayoutEffect: (f: Efeito['f'], deps?: unknown[]) => void naVez.efeitos.push({ f, deps }),
    }
  },
  'motion/react': () => ({ useIsPresent: () => true }),
  '../src/acoes': () => ({ digitou: () => {} }),
  '../src/estado/abas': () => ({ useAbaNaTela: () => undefined, useAnonimo: () => false }),
  '../src/estado/loja': () => ({ usar: () => false }),
  '../src/estado/pilha': () => ({ useCamada: () => {} }),
  '../src/estado/tela': () => ({ tela: {} }),
  '../src/estado/endereco': () => ({}),
  '../src/marca/icones': () => ({ Buscar: () => null, Fechar: () => null, AbaAnonima: () => null }),
  '../src/pecas/Botao': () => ({ BotaoIcone: () => null }),
  '../src/pecas/Dominio': () => ({ Dominio: () => null }),
  '../src/textos': () => ({ useT: () => (chave: string) => chave }),
  '../src/vidro/encaixe': () => ({ usePecas: () => pecas }),
}

beforeEach(async () => {
  vi.resetModules()
  const body = {}
  pagina = { body, activeElement: body }
  vi.stubGlobal('document', pagina)
  for (const [m, f] of Object.entries(MOCKS)) vi.doMock(m, f as never)
  ;({ Campo } = await import('../src/telas/Campo'))
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const m of Object.keys(MOCKS)) vi.doUnmock(m)
})

const cursor = (t: Tela) => [t.selectionStart, t.selectionEnd, t.selectionDirection]

it.each([['o vidro some e fica a versão simples', true], ['o vidro chega', false]])('o texto e o cursor vão junto: %s', (_, deVidro) => {
  const antes = new Tela(deVidro)
  antes.focus()
  antes.digitar('receita de bol', 8, 10, 'backward')
  antes.sair()
  const depois = new Tela(!deVidro)
  depois.focus()
  expect(depois.valor).toBe('receita de bol')
  expect(cursor(depois)).toEqual([8, 10, 'backward'])
  // E a pessoa segue digitando.
  depois.digitar('receita de bolo')
  expect(depois.props.value).toBe('receita de bolo')
})

it('apagou tudo, mas ainda está no campo: o vazio também vai', () => {
  const antes = new Tela(true)
  antes.focus()
  antes.digitar('')
  antes.sair()
  const depois = new Tela(false)
  depois.focus()
  expect(depois.valor).toBe('')
  expect(cursor(depois)).toEqual([0, 0, 'none'])
})

it('com o campo sem foco, nada passa', () => {
  const antes = new Tela(true)
  antes.focus()
  antes.digitar('receita')
  pagina.activeElement = pagina.body
  antes.props.onBlur({ target: antes })
  expect(antes.valor).toBe('')
  antes.sair()
  const depois = new Tela(false)
  depois.focus()
  expect(depois.valor).toBe('')
})

it('se ninguém pega o texto na hora, ele não aparece em outro toque', async () => {
  const antes = new Tela(true)
  antes.focus()
  antes.digitar('segredo')
  antes.sair()
  const depois = new Tela(false)
  await Promise.resolve()
  depois.focus()
  expect(depois.valor).toBe('')
})

it('ir a outro app e voltar não apaga o que se digitava', () => {
  const campo = new Tela(false)
  campo.focus()
  campo.digitar('receita', 3)
  // O navegador avisa que perdeu o foco, mas o campo continua sendo o escolhido da página.
  campo.props.onBlur({ target: campo })
  campo.focus()
  expect(campo.valor).toBe('receita')
  expect(cursor(campo)).toEqual([3, 3, 'none'])
})
