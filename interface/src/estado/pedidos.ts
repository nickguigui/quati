// O que os sites perguntam: avisos, permissões e links para outros apps.

import { paginas } from '../ponte/paginas'
import type { EventoPedido } from '../ponte/tipos'
import { criarLoja } from './loja'

/** `seguidos` conta quantos a mesma aba já fez. Do segundo em diante, dá para fechá-la dali. */
export const pedidos = criarLoja<{ lista: readonly EventoPedido[]; seguidos: number }>({ lista: [], seguidos: 0 })
let de = 0

export function aoPedir(pedido: EventoPedido) {
  const { lista, seguidos } = pedidos.ler()
  pedidos.mudar({ lista: [...lista, pedido], seguidos: de === pedido.aba ? seguidos + 1 : 1 })
  de = pedido.aba
}

export function tirarPedido(numero: number) {
  pedidos.mudar({ lista: pedidos.ler().lista.filter((p) => p.pedido !== numero) })
}

export function responder({ pedido }: EventoPedido, sim: boolean, texto?: string) {
  tirarPedido(pedido)
  void paginas.responder(pedido, sim, texto).catch(() => {})
}

/** Só valem os da aba que está no motor. */
export function esquecerPedidos(ativa: number) {
  const lista = pedidos.ler().lista.filter((p) => p.aba === ativa)
  if (lista.length !== pedidos.ler().lista.length) pedidos.mudar({ lista })
  if (de !== ativa) de = 0
}
