// O único lugar com molas e tempos de movimento. Nenhum componente escolhe os seus.
//
// Quem se move anima `transform` inteiro, e não `scale` ou `x` soltos: assim o motor faz a conta fora
// da linha do JavaScript, e a tela continua lisa mesmo com o app ocupado.

import { spring, type Transition } from 'motion/react'
import type { Animacoes } from '../ponte/tipos'

/** Duração percebida, em segundos, e quanto passa do ponto (0 a 1). */
export const MOLAS = {
  /** Liquid Glass, o estilo desta fase. */
  fluida: { type: 'spring', visualDuration: 0.45, bounce: 0.18 },
  /** Console retrô. Aqui, também o que responde ao dedo. */
  rapida: { type: 'spring', visualDuration: 0.28, bounce: 0.3 },
  /** Pontos. Aqui, também o que sai da tela. */
  seca: { type: 'spring', visualDuration: 0.22, bounce: 0.06 },
  /** Modo zen. */
  lenta: { type: 'spring', visualDuration: 0.9, bounce: 0 },
} as const satisfies Record<string, Transition>

/** Aparecer e sumir não têm mola: opacidade não passa do ponto. */
export const ESMAECER = { type: 'tween', duration: 0.14, ease: 'linear' } as const satisfies Transition

/** Quando o que está saindo já não se vê, em milissegundos. O resto da mola termina no invisível. */
export const SUMIU = ESMAECER.duration * 1000 + 20

const NADA = { duration: 0 } as const satisfies Transition

export type Movimento = {
  nivel: Animacoes
  /** Se as coisas podem mudar de lugar e de tamanho. */
  move: boolean
  entrar: Transition
  sair: Transition
}

const comMola = (mola: Transition): Transition => ({ ...mola, opacity: ESMAECER })

export const MOVIMENTOS: Record<Animacoes, Movimento> = {
  completas: { nivel: 'completas', move: true, entrar: comMola(MOLAS.fluida), sair: comMola(MOLAS.seca) },
  reduzidas: { nivel: 'reduzidas', move: false, entrar: ESMAECER, sair: ESMAECER },
  desligadas: { nivel: 'desligadas', move: false, entrar: NADA, sair: NADA },
}

/**
 * As mesmas molas para o que o CSS move sozinho, como o botão sob o dedo. `linear()` só existe do
 * motor 113 em diante; antes disso vai uma curva parecida.
 */
export function levarAoCss(raiz: HTMLElement, { move }: Movimento) {
  const temLinear = CSS.supports('transition-timing-function', 'linear(0, 1)')
  const css = ({ visualDuration, bounce }: { visualDuration: number; bounce: number }) =>
    !move ? '0s' : temLinear ? String(spring(visualDuration, bounce)) : `${visualDuration}s cubic-bezier(.3, 1.3, .6, 1)`
  raiz.style.setProperty('--mola', css(MOLAS.fluida))
  raiz.style.setProperty('--mola-rapida', css(MOLAS.rapida))
  raiz.style.setProperty('--aperto', move ? '0.9' : '1')
  raiz.style.setProperty('--aperto-pouco', move ? '0.97' : '1')
  raiz.style.setProperty('--esmaecer', `${ESMAECER.duration}s linear`)
}
