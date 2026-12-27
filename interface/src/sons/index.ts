// Os efeitos sonoros. Só é buscado quando a função `efeitos_sonoros` liga, e desligado não deixa nada.

import type { TipoDeSom } from './conjuntos'
import { seguirGestos } from './gestos'
import { montarMesa, type Silencioso } from './mesa'

export { TIPOS, type TipoDeSom } from './conjuntos'
export type { Recusa } from './arquivo'

let mesa: ReturnType<typeof montarMesa> | null = null

/** Começa a ouvir o app e devolve como parar tudo. `silencioso` é a loja que o CEO enche com o que o motor diz. */
export function comecar(silencioso: Silencioso) {
  const minha = (mesa = montarMesa(silencioso))
  const parar = seguirGestos(minha.acordar, minha.tocar)
  return () => {
    parar()
    minha.fechar()
    if (mesa === minha) mesa = null
  }
}

/** Toca agora ou não toca. `volta` é para o que se desfaz: o menu que fecha, a chave que desliga. */
export const tocar = (tipo: TipoDeSom, volta = false) => mesa?.tocar(tipo, volta)

/** A prévia: toca mesmo com o tipo desligado. Diz se tocou; no silencioso e com volume 0, não toca. */
export const ouvir = (tipo: TipoDeSom) => mesa?.ouvir(tipo) ?? Promise.resolve(false)

/** Põe o MP3 da pessoa no lugar de um som, ou devolve o original com `null`. Arquivo recusado também devolve. */
export const trocarSom = (tipo: TipoDeSom, dados: ArrayBuffer | null) => mesa?.trocar(tipo, dados) ?? Promise.resolve('ok' as const)
