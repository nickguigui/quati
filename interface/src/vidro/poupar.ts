// Faz o vidro gastar menos enquanto se mexe. Nenhum arquivo do kit muda, e parado o desenho é o mesmo.
//
// 1. Cada posição é medida uma vez por quadro, no começo dele. O kit mede de novo depois de escrever estilos, e
//    aí o navegador precisa refazer as contas da página no meio do quadro. As respostas são as mesmas.
// 2. Em movimento, o vidro é desenhado com menos pontos. Volta a todos assim que vai parando.
// 3. O botão que recebe o menu de volta balança ainda por um segundo e meio, menos do que o olho vê. Esse resto não
//    é desenhado.
//
// Com um site aberto, ele dorme: nenhum quadro é pedido nem desenhado, e a tela em que desenha devolve a memória.
//
// Tudo o que é trocado na janela e nos elementos volta ao que era quando o vidro sai.

import type { GlassEngine, GlassLens, GlassView } from './components/liquid-glass/engine'
import { vigiar } from './avista'
import { nitidez, ritmo } from './ritmo'

let dentro = false
let quadro = 0

// ── 1. Uma medida por quadro ────────────────────────────────────────────────

const MEDIDAS = ['offsetWidth', 'offsetHeight', 'offsetLeft', 'offsetTop', 'clientLeft', 'clientTop'] as const
const nativa = Object.fromEntries(
  MEDIDAS.map((m) => [m, (Object.getOwnPropertyDescriptor(HTMLElement.prototype, m) ?? Object.getOwnPropertyDescriptor(Element.prototype, m))!.get!]),
) as Record<(typeof MEDIDAS)[number], () => number>
const caixaNativa = Element.prototype.getBoundingClientRect
/** O navegador posiciona em passos de 1/64 de pixel. */
const passo = (v: number) => Math.round(v * 64) / 64

/** Troca uma propriedade da janela e devolve como pôr a de antes. */
function trocarNaJanela(nome: keyof Window & string, novo: (ler: () => number) => () => number) {
  const antes = Object.getOwnPropertyDescriptor(window, nome)!
  Object.defineProperty(window, nome, { configurable: true, enumerable: true, get: novo(() => antes.get!.call(window)), set: antes.set })
  return () => void Object.defineProperty(window, nome, antes)
}

type Fixo = { el: HTMLElement; ler: () => void }
const fixos = new Map<HTMLElement, Fixo>()

/** `cresce`: o elemento tem `scale` e `translate` escritos pelo motor, e o kit quer a caixa sem a escala. */
function fixar(el: HTMLElement, cresce: boolean): Fixo {
  const ja = fixos.get(el)
  if (ja) return ja
  const v = {} as Record<(typeof MEDIDAS)[number], number>
  let caixa = new DOMRect()
  let lido = -1
  const vale = () => dentro && lido === quadro
  const andou = () => (cresce && el.style.translate ? el.style.translate.split(' ').map((n) => parseFloat(n) || 0) : null)
  for (const m of MEDIDAS) Object.defineProperty(el, m, { configurable: true, get: () => (vale() ? v[m] : nativa[m].call(el)) })
  el.getBoundingClientRect = () => {
    if (!vale()) return caixaNativa.call(el)
    const d = andou()
    return d ? new DOMRect(caixa.x + d[0]!, caixa.y + (d[1] ?? 0), caixa.width, caixa.height) : caixa
  }
  const fixo = {
    el,
    ler() {
      const r = caixaNativa.call(el)
      for (const m of MEDIDAS) v[m] = nativa[m].call(el)
      const [ex = 1, ey = ex] = cresce && el.style.scale ? el.style.scale.split(' ').map(Number) : []
      const d = andou()
      if (ex === 1 && ey === 1 && !d) caixa = r
      else {
        const w = passo(r.width / ex)
        const h = passo(r.height / ey)
        caixa = new DOMRect(passo(r.x + (r.width - w) / 2 - (d?.[0] ?? 0)), passo(r.y + (r.height - h) / 2 - (d?.[1] ?? 0)), w, h)
      }
      lido = quadro
    },
  }
  fixos.set(el, fixo)
  return fixo
}
function desafixar(el: HTMLElement) {
  for (const nome of [...MEDIDAS, 'getBoundingClientRect']) delete (el as unknown as Record<string, unknown>)[nome]
  fixos.delete(el)
}

// ── 2. Menos pontos em movimento ────────────────────────────────────────────

/** Vale para a próxima pergunta, que é a do motor logo depois de saber a forma do vidro. */
let resposta = 0

/** Trocar a nitidez no meio do movimento custa um desenho a mais. Por isso só começa acima de `RAPIDO`, em px por
    segundo, e só termina depois de `CALMA` ms e `CALMOS` quadros abaixo de `LENTO`. */
const RAPIDO = 120
const LENTO = 30
const CALMA = 100
const CALMOS = 3
let rapidoEm = -1e9
let rapidoNo = -CALMOS
const correndo = (t: number) => t - rapidoEm <= CALMA || quadro - rapidoNo <= CALMOS
const correu = (t: number) => {
  rapidoEm = t
  rapidoNo = quadro
}
/** Vidros cujo último desenho saiu com menos pontos. */
const baixos = new Set<GlassView>()

/** Um botão que há `IMOVEL` ms não muda mais que `NADA`, em px, está parado para quem olha. */
const IMOVEL = 200
const NADA = 0.12

/** Os passos são os mesmos do kit. Dizer a ele que não há movimento pularia etapas, e a primeira abertura sairia diferente. */
function andar(step: GlassView['step'], dt: number, parado: boolean) {
  let mexe = step(dt, parado)
  for (let i = 0; ritmo.adiantar && mexe && i < 60; i++) mexe = step(1 / 60, parado)
  return mexe
}

const forma = (m: GlassLens) => [m.left + m.cx, m.top + m.cy, m.hx, m.hy, m.blob?.x ?? 0, m.blob?.y ?? 0, m.blob?.hx ?? 0, m.blob?.hy ?? 0]

// ── O motor ─────────────────────────────────────────────────────────────────

/** `tela`: o canvas em que o motor desenha todos os vidros, antes de copiar para o lugar de cada um. */
export function poupar(motor: GlassEngine, tela: HTMLCanvasElement) {
  const vistas = new Map<GlassView, { painel: HTMLElement | null; mexe: boolean; aberto: boolean; antes: number[] | null; em: number; parado: number }>()

  // Perguntar à janela o tamanho dela ou quanto a página rolou também obriga o navegador a refazer as contas.
  const daJanela: (() => void)[] = []
  let densidade = () => 1
  const voltar = [
    ...(['scrollX', 'scrollY', 'innerWidth', 'innerHeight'] as const).map((nome) =>
      trocarNaJanela(nome, (ler) => {
        let valor = 0
        daJanela.push(() => (valor = ler()))
        return () => (dentro ? valor : ler())
      }),
    ),
    trocarNaJanela('devicePixelRatio', (ler) => {
      densidade = ler
      return () => {
        const r = resposta
        resposta = 0
        return r || ler()
      }
    }),
  ]

  /** O que é preso à tela: a cada desenho, o kit confere se está atrás do vidro. */
  const presos = new Set<Fixo>()

  const refazer = () => {
    if (!baixos.size) return
    for (const v of baixos) v.repaint = true
    baixos.clear()
    motor.wake()
  }

  /** O começo de cada quadro do motor: ainda não se escreveu nada, então medir não custa quase nada. */
  const comecar = () => {
    if (dentro) return
    dentro = true
    quadro++
    for (const ler of daJanela) ler()
    queueMicrotask(() => {
      dentro = false
      resposta = 0
    })
    const t = performance.now()
    for (const preso of presos) {
      if (preso.el.isConnected) preso.ler()
      else {
        presos.delete(preso)
        desafixar(preso.el)
      }
    }
    for (const [v, eu] of vistas) {
      const el = v.canvas.parentElement
      if (!el) continue
      if (eu.painel) {
        const aberto = el.hasAttribute('data-open') && !el.hasAttribute('data-ending-style')
        // Ao fechar, o quadro do toque já tem trabalho demais para também mudar a nitidez: ela muda no seguinte.
        if (aberto && !eu.aberto) correu(t)
        eu.aberto = aberto
        fixar(el, false).ler()
        const lista = el.querySelector<HTMLElement>('[data-glass-list]')
        if (lista) fixar(lista, false).ler()
      } else if (v.visible && (eu.mexe || v.dirty || v.repaint)) fixar(el, true).ler()
    }
    if (!correndo(t)) refazer()
  }

  const { add, remove, wake } = motor
  const todas = new Set<GlassView>()
  /** Dormindo: quem estava à vista quando ele dormiu. */
  let dormindo: GlassView[] | null = null
  let tamanho: [number, number] = [1, 1]
  motor.wake = () => dormindo || wake()
  const avista = vigiar(() => motor.wake())
  motor.add = (v) => {
    todas.add(v)
    avista.ver(v)
    const el = v.canvas.parentElement
    const painel = el?.matches('[data-glass-popup]') ? el : null
    for (const preso of document.querySelectorAll<HTMLElement>('#raiz .fixed')) presos.add(fixar(preso, false))
    if (el && (painel || el.matches('[aria-haspopup]'))) {
      const eu = { painel, mexe: false, aberto: false, antes: null as number[] | null, em: 0, parado: 0 }
      vistas.set(v, eu)
      const { step, lens } = v
      v.step = (dt, parado) => {
        comecar()
        const mexe = andar(step, dt, parado)
        const dorme = mexe && !painel && !v.held && !v.dirty && eu.parado > 0 && performance.now() - eu.parado > IMOVEL && el.getAttribute('aria-expanded') !== 'true'
        return (eu.mexe = mexe && !dorme)
      }
      v.lens = (reler) => {
        const m = lens(reler)
        const t = performance.now()
        // Um botão parado, ao lado do que se mexe, fica nítido.
        let mexe = true
        if (painel) {
          // A tela do motor cresce quando falta espaço, e crescer é caro. Cresce de uma vez, no ensaio, e não no
          // meio de um movimento.
          const cheio = Math.min(densidade(), 2)
          if (m && tela.width < m.width * cheio) tela.width = Math.ceil(m.width * cheio)
          if (m && tela.height < m.height * cheio) tela.height = Math.ceil(m.height * cheio)
          const f = m && forma(m)
          const passada = f && eu.antes && t > eu.em ? (Math.max(...f.map((n, i) => Math.abs(n - eu.antes![i]!))) / (t - eu.em)) * 1000 : 0
          if (passada > (correndo(t) ? LENTO : RAPIDO)) correu(t)
          eu.antes = f
          eu.em = t
        } else {
          // A referência só anda quando a forma sai de perto dela.
          const f = m && !m.glow?.amount ? forma(m) : null
          if (!f || !eu.antes || f.some((n, i) => Math.abs(n - eu.antes![i]!) > NADA / 2)) {
            eu.antes = f
            eu.parado = f ? t : 0
          }
          mexe = !f || t - eu.parado <= CALMA
        }
        if (m && mexe && correndo(t)) {
          resposta = nitidez.pontos()
          baixos.add(v)
        } else baixos.delete(v)
        return m
      }
    } else {
      const { step } = v
      v.step = (dt, parado) => (comecar(), andar(step, dt, parado))
    }
    add(v)
  }
  motor.remove = (v) => {
    vistas.delete(v)
    baixos.delete(v)
    todas.delete(v)
    avista.esquecer(v)
    remove(v)
  }

  return {
    dormir() {
      if (dormindo) return
      avista.dormir(true)
      dormindo = [...todas].filter((v) => v.visible)
      for (const v of dormindo) v.visible = false
      // O que já foi desenhado está copiado no lugar de cada vidro.
      tamanho = [tela.width, tela.height]
      tela.width = tela.height = 1
    },
    acordar() {
      if (!dormindo) return
      // Volta do tamanho de antes, para não crescer no meio do próximo movimento.
      ;[tela.width, tela.height] = tamanho
      for (const v of dormindo) v.visible = true
      dormindo = null
      avista.dormir(false)
      wake()
    },
    desligar() {
      for (const f of voltar) f()
      avista.parar()
      for (const el of [...fixos.keys()]) desafixar(el)
      presos.clear()
      vistas.clear()
      baixos.clear()
      todas.clear()
      dentro = false
      resposta = 0
    },
  }
}
