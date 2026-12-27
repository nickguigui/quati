// Decide quando o vidro entra e sai. A tela abre e responde na versão simples; o vidro é preparado em segundo
// plano, desenhado escondido e só aparece pronto. Toda troca é da tela inteira, com ela parada.

import { flushSync } from 'react-dom'
import { abas } from '../estado/abas'
import { config } from '../estado/config'
import type { Loja } from '../estado/loja'
import { pilha } from '../estado/pilha'
import { aberto, tela } from '../estado/tela'
import { voo } from '../movimento/voo'
import type { Placa } from './decidir'
import { cena, naTelaInicial, vidroLigado, type Cena } from './encaixe'
import { marcos, medirMenu, medirTaxa } from './medir'
import { dormir, ligarMotor, motor, pecasDeVidro, prepararMotor, soltarMotor } from './motor'
import { ritmo } from './ritmo'

/** Para uma troca que ninguém pediu. */
const SOSSEGO = 450
/** Quando a pessoa acabou de escolher, basta o menu terminar de fechar. */
const BREVE = 150
/** O vidro cobre a versão simples neste tempo, e só depois ela sai. */
const CHEGADA = 220
/** Ao voltar de um site, a tela inicial leva isto para assentar. */
const VOLTA = 500

type Pedido = {
  /** O vidro travou, já com menos pontos. */
  aoTravar: () => void
  semPlaca: (qual: Placa) => void
}

const espera = (ms: number) => new Promise<void>((f) => setTimeout(f, ms))
/** Um quadro pintado e um respiro: se a pessoa tocou, o toque é atendido antes do próximo passo. */
const folga = () => new Promise<void>((f) => requestAnimationFrame(() => setTimeout(f, 16)))

// ------------------------------------------------------------- a tela parada

const dedos = new Set<number>()
const TOQUES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown', 'wheel', 'popstate'] as const
function sentir(e: Event) {
  // O relógio do evento, porque a espera na fila também conta como travada.
  marcos.toque = Math.min(e.timeStamp, performance.now())
  if (e.type === 'pointerdown') dedos.add((e as PointerEvent).pointerId)
  else if (e.type === 'pointerup' || e.type === 'pointercancel') dedos.delete((e as PointerEvent).pointerId)
}
function sentirToques() {
  marcos.toque = performance.now()
  for (const tipo of TOQUES) addEventListener(tipo, sentir, { capture: true, passive: true })
  return () => {
    dedos.clear()
    for (const tipo of TOQUES) removeEventListener(tipo, sentir, { capture: true })
  }
}

/** Ninguém toca, nada se mexe, nada está aberto nem sendo digitado. */
const parada = (calma: number) =>
  !dedos.size &&
  performance.now() - marcos.toque > calma &&
  !pilha.ler().camadas.length &&
  !voo.ler().voo &&
  !document.activeElement?.matches('input') &&
  !document.getAnimations().some((a) => a.playState === 'running')

/** Se a tela inicial está à vista. Fora dela não se olha relógio nenhum: espera algo mudar. */
const emCasa = () => !document.hidden && naTelaInicial()
const chegarEmCasa = () =>
  new Promise<void>((chegou) => {
    if (emCasa()) return chegou()
    const lojas: Pick<Loja<unknown>, 'ouvir'>[] = [abas, aberto, config]
    const olhar = () => {
      if (!emCasa()) return
      for (const parar of parados) parar()
      document.removeEventListener('visibilitychange', olhar)
      chegou()
    }
    const parados = lojas.map((l) => l.ouvir(olhar))
    document.addEventListener('visibilitychange', olhar)
  })

// ------------------------------------------------------------- com um site aberto

const raiz = document.documentElement
/** O que muda a foto que o vidro tira da tela. O teclado não entra: as faixas não se mexem com ele. */
function retrato() {
  const t = tela.ler() as Record<string, unknown> & ReturnType<typeof tela.ler>
  const { cima, baixo, esquerda, direita } = t.margens
  return JSON.stringify([raiz.dataset.tema, t.largura, t.altura, cima, baixo, esquerda, direita, t.barra, t.organizacao])
}
/** O kit relê as cores e fotografa de novo quando este atributo é escrito, mesmo com o valor de antes. */
const fotografar = () => (raiz.dataset.theme = raiz.dataset.tema === 'escuro' ? 'dark' : 'light')

/**
 * Fora da tela inicial, o vidro dorme com o desenho pronto. Na volta ele já está lá, e só torna a desenhar quando a
 * tela assenta, ou no primeiro toque. Se algo mudou nesse meio tempo, `refazer` começa de novo pela versão simples.
 */
function guardarFora(refazer: () => void) {
  let fora = false
  let antes = ''
  let relogio = 0
  const acordar = () => {
    clearTimeout(relogio)
    removeEventListener('pointerdown', tocou, { capture: true })
    dormir(false)
  }
  const tocou = () => {
    acordar()
    // A foto deste momento pega a tela inicial ainda chegando.
    relogio = window.setTimeout(fotografar, VOLTA)
  }
  /** O que ainda se mexia, como a gota de limpar o campo, termina em poucos quadros, com as faixas ainda atrás. */
  const adormecer = async () => {
    ritmo.adiantar = true
    for (let i = 0; i < 4 && fora; i++) await folga()
    ritmo.adiantar = false
    if (fora) dormir(true)
  }
  const olhar = () => {
    if (cena.ler().fase !== 'vidro' || fora !== naTelaInicial()) return
    fora = !fora
    acordar()
    if (fora) {
      antes = retrato()
      void adormecer()
    } else if (antes !== retrato()) refazer()
    else {
      dormir(true)
      relogio = window.setTimeout(acordar, VOLTA)
      addEventListener('pointerdown', tocou, { capture: true, passive: true })
    }
  }
  const parados = [abas, aberto, config].map((l) => l.ouvir(olhar))
  return () => {
    for (const parar of parados) parar()
    fora = false
    acordar()
  }
}

// ------------------------------------------------------------- entrar e sair

const mudar = (parte: Partial<Cena>) => flushSync(() => cena.mudar(parte))

/** Troca as barras sem perder o lugar de quem usa teclado ou leitor de tela. */
function trocar(parte: Partial<Cena>) {
  const nome = document.activeElement?.closest('[data-barra]') && document.activeElement.getAttribute('aria-label')
  mudar(parte)
  if (nome) document.querySelector<HTMLElement>(`[data-barra] [aria-label="${CSS.escape(nome)}"]`)?.focus({ preventScroll: true })
}

const conjunto = () => document.querySelector<HTMLElement>('[data-vidro][data-oculto]')
const desenhado = () => {
  const vidros = [...(conjunto()?.querySelectorAll('[data-glass-host]') ?? [])]
  return vidros.length > 0 && vidros.every((v) => v.hasAttribute('data-glass-ready'))
}

/**
 * O menu abre e fecha uma vez, escondido: a primeira abertura é bem mais cara que as outras. Um toque da
 * pessoa interrompe. Volta falso se não foi até o fim.
 */
async function ensaiar(vale: () => boolean) {
  const toque = marcos.toque
  const livre = () => vale() && emCasa() && marcos.toque === toque
  mudar({ ensaio: true })
  await folga()
  await folga()
  if (livre()) await espera(60)
  const inteiro = livre()
  mudar({ ensaio: false })
  await folga()
  // Depois de fechar, o vidro do botão ainda balança por dois segundos. Aqui ninguém vê, e o resto passa rápido.
  ritmo.adiantar = true
  const limite = performance.now() + 1500
  do await espera(30)
  while (performance.now() < limite && conjunto()?.querySelector('[data-glass-morphing], [data-open], [data-ending-style]'))
  ritmo.adiantar = false
  return inteiro
}

/** O vidro aparece por cima da versão simples, que continua atendendo os toques até sair. */
async function aparecer(livre: () => boolean) {
  const el = conjunto()
  if (!el) return false
  const andando = el.animate({ opacity: [0, 1] }, { duration: CHEGADA, easing: 'linear', fill: 'forwards' })
  while (andando.playState === 'running' && livre()) await folga()
  const deu = livre()
  if (deu) trocar({ fase: 'vidro' })
  andando.cancel()
  return deu
}

let vez = 0
let ouvindo: (() => void) | null = null
let perdas = 0

async function entrar(vale: () => boolean, { semPlaca }: Pedido) {
  const sossego = async () => {
    while (vale() && !(emCasa() && parada(SOSSEGO))) await (emCasa() ? espera(60) : chegarEmCasa())
    return vale()
  }
  let pronto: Awaited<ReturnType<typeof prepararMotor>>
  for (let vezes = 0; ; vezes++) {
    if (!(await sossego())) return
    pronto = await prepararMotor(config.ler().vidro === 'ligado')
    if (!vale()) return
    // Quem guarda o app no meio do preparo perde a placa. Não é defeito do aparelho.
    if (pronto !== 'perdido' || vezes === 3) break
    await espera(1000)
  }
  if (pronto !== 'pronto') return semPlaca(pronto === 'webgl2' ? 'nenhuma' : 'fraca')
  while (vale()) {
    if (!(await sossego())) return
    if (!ligarMotor()) return semPlaca('nenhuma')
    mudar({ fase: 'montando', ensaio: false, pecas: pecasDeVidro() })
    const fica = () => vale() && emCasa()
    while (fica() && !desenhado()) await espera(30)
    const quieta = async () => {
      while (fica() && !parada(SOSSEGO)) await espera(60)
      return fica()
    }
    let ensaiado = false
    while (!ensaiado && (await quieta())) ensaiado = await ensaiar(vale)
    while (await quieta()) {
      const toque = marcos.toque
      if (!(await aparecer(() => fica() && marcos.toque === toque))) continue
      marcos.vidro ||= performance.now()
      return
    }
    // A pessoa saiu da tela inicial antes de o vidro aparecer: sem as faixas, não há o que ele mostrar.
    if (vale()) mudar({ fase: 'fora', ensaio: false })
  }
}

async function sair(vale: () => boolean) {
  const { motivo } = vidroLigado.ler()
  const sozinho = motivo === 'lento' || motivo === 'placa'
  const fechando = () => aberto.ler().menu || !!document.querySelector('[data-vidro] [data-ending-style]')
  // Outro estilo, ou o fim das animações, muda a tela inteira na hora. O resto espera o que está aberto fechar.
  if (cena.ler().fase === 'vidro' && motivo !== 'estilo' && motivo !== 'movimento')
    while (vale() && emCasa() && (sozinho ? !parada(SOSSEGO) : aberto.ler().tela !== null || fechando() || !parada(BREVE))) await espera(60)
  if (!vale()) return
  trocar({ fase: 'fora', ensaio: false, pecas: null })
  await espera(300)
  if (!vale()) return
  soltarMotor()
  ouvindo?.()
  ouvindo = null
}

function acertar(pedido: Pedido) {
  const minha = ++vez
  const vale = () => vez === minha
  if (vidroLigado.ler().ligado) {
    ouvindo ??= ligar(pedido)
    if (cena.ler().fase !== 'vidro') void entrar(vale, pedido)
  } else void sair(vale)
}

/** O que só fica ligado enquanto o vidro vale. Devolve como desligar. */
function ligar(pedido: Pedido) {
  // O kit lê o tema em `data-theme`, e refaz a leitura das cores quando ele muda.
  const olho = new MutationObserver(fotografar)
  olho.observe(raiz, { attributes: true, attributeFilter: ['data-tema'] })
  fotografar()
  const refazer = () => {
    trocar({ fase: 'fora', ensaio: false })
    acertar(pedido)
  }
  const parados = [sentirToques(), medirMenu(), guardarFora(refazer)]
  return () => {
    for (const parar of parados) parar()
    olho.disconnect()
    delete raiz.dataset.theme
  }
}

export function reger(pedido: Pedido) {
  marcos.aoTravar = pedido.aoTravar
  // O celular tomou o contexto de volta: fica a versão simples, e o vidro é refeito. Com o app guardado isso é
  // normal; à vista, duas vezes, é sinal de que não cabe.
  motor.aoPerder = () => {
    if (cena.ler().fase !== 'fora') trocar({ fase: 'fora', ensaio: false, pecas: null })
    if (!document.hidden && ++perdas > 1 && config.ler().vidro === 'auto') pedido.semPlaca('fraca')
    // Um respiro para a placa voltar a si.
    else setTimeout(() => vidroLigado.ler().ligado && cena.ler().fase === 'fora' && acertar(pedido), 1000)
  }
  let queria = false
  const olhar = () => {
    const { ligado } = vidroLigado.ler()
    if (ligado === queria) return
    queria = ligado
    acertar(pedido)
  }
  vidroLigado.ouvir(olhar)
  void medirTaxa()
  olhar()
}
