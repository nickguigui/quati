// A página que cresce de onde foi tocada, e volta para lá. Um só valor vai de 0 (no lugar de origem)
// a 1 (do tamanho da página). Mudar de ideia no meio é só mudar o alvo: a mola guarda a velocidade.

import { animate, motionValue } from 'motion/react'
import { movimento } from '../estado/config'
import { criarLoja } from '../estado/loja'
import type { Caixa } from '../estado/tela'

export type Voo = { aba: number; de: Caixa; foto: string | null; subindo: boolean; doInicio: boolean }

export const voo = criarLoja<{ voo: Voo | null }>({ voo: null })
export const andamento = motionValue(0)

let vez = 0
function voar(novo: Voo, comeco: number, alvo: number, aoChegar: () => void) {
  const minha = ++vez
  // Já no ar com a mesma aba: segue de onde está.
  if (voo.ler().voo?.aba !== novo.aba) andamento.jump(comeco)
  voo.mudar({ voo: novo })
  const chegou = (v: number) => {
    if (minha !== vez || (alvo ? v < 1 : v > 0)) return
    vez++
    parar()
    voo.mudar({ voo: null })
    aoChegar()
  }
  // Vale ao cruzar o alvo, e não quando a mola assenta: o toque não espera o balanço final.
  const parar = andamento.on('change', chegou)
  void animate(andamento, alvo, movimento().entrar).then(() => {
    chegou(alvo)
    parar()
  })
}

/** Cresce de `de` até virar página. */
export function decolar(aba: number, de: Caixa | null, foto: string | null, doInicio: boolean, aoChegar = () => {}) {
  if (!de || !movimento().move) {
    voo.mudar({ voo: null })
    vez++
    return aoChegar()
  }
  voar({ aba, de, foto, subindo: true, doInicio }, 0, 1, aoChegar)
}

/** Encolhe da página até `para`. Sem foto e fora do ar, não há o que encolher. */
export function recolher(aba: number, para: Caixa | null, foto: string | null) {
  const noAr = voo.ler().voo?.aba === aba
  if (!para || !movimento().move || (!foto && !noAr)) return cancelarVoo()
  voar({ aba, de: para, foto, subindo: false, doInicio: false }, 1, 0, () => {})
}

export function cancelarVoo() {
  vez++
  voo.mudar({ voo: null })
}

export function caixaDe(el: Element | null | undefined): Caixa | null {
  if (!el) return null
  const { x, y, width, height } = el.getBoundingClientRect()
  return width && height ? { x, y, largura: width, altura: height } : null
}
