// O que no app faz som. Escuta de fora, como a vibração: nenhuma tela precisa chamar nada.

import { abas } from '../estado/abas'
import { config } from '../estado/config'
import { aberto } from '../estado/tela'
import type { TipoDeSom } from './conjuntos'
import { tipoLigado } from './mesa'

type Pedido = [tipo: TipoDeSom, volta?: boolean]

/** Um toque pode fechar o menu e abrir uma aba. Só o primeiro desta lista soa. */
const IMPORTA: readonly TipoDeSom[] = ['abas_abrir', 'abas_fechar', 'tema', 'chaves', 'menus', 'botoes']
const RESPONDE = 'button:not([aria-disabled=true]), label'

type Abas = ReturnType<typeof abas.ler>
/** A tela inicial de uma aba nova. A aba só entra na lista quando ganha endereço, e aí não soa de novo. */
const emBranco = (e: Abas) => e.vista === 'inicio' && !e.atual

export function somDasAbas(antes: Abas, agora: Abas): TipoDeSom | null {
  const mais = agora.lista.length - antes.lista.length
  if (mais < 0) return 'abas_fechar'
  // Várias de uma vez são as da última sessão voltando.
  if (mais === 1) return emBranco(antes) ? null : 'abas_abrir'
  // Fechar a última também leva ao início, mas aí a aba da vez já não estava na lista.
  const tinhaAba = antes.lista.some((a) => a.id === antes.atual)
  return !mais && tinhaAba && emBranco(agora) ? 'abas_abrir' : null
}

function doClique(e: MouseEvent): Pedido | null {
  const alvo = e.target as HTMLInputElement
  if (alvo.tagName === 'INPUT') return alvo.type === 'checkbox' ? ['chaves', !alvo.checked] : alvo.type === 'radio' ? ['botoes'] : null
  const quem = alvo.closest(RESPONDE)
  // O `label` repete o clique no `input` dela, e é esse que conta.
  return quem?.tagName === 'BUTTON' ? ['botoes'] : null
}

export function seguirGestos(acordar: () => void, tocar: (...pedido: Pedido) => void) {
  /** O que mudou no meio de um clique espera o fim dele, no mesmo instante, para um som só. */
  let noClique: Pedido[] | null = null
  const soar = (...pedido: Pedido) => void (noClique ? noClique.push(pedido) : tocar(...pedido))

  const comeco = (e: MouseEvent) => {
    const pedido = doClique(e)
    noClique = pedido ? [pedido] : []
  }
  const fim = () => {
    const pedidos = noClique ?? []
    noClique = null
    const tipo = IMPORTA.find((t) => tipoLigado(t) && pedidos.some(([p]) => p === t))
    if (tipo) tocar(...pedidos.find(([p]) => p === tipo)!)
  }

  const antes = { abas: abas.ler(), menu: aberto.ler().menu, tema: config.ler().tema, estilo: config.ler().estilo }
  const parar = [
    abas.ouvir(() => {
      const tipo = somDasAbas(antes.abas, abas.ler())
      antes.abas = abas.ler()
      if (tipo) soar(tipo)
    }),
    aberto.ouvir(() => {
      const { menu } = aberto.ler()
      if (menu !== antes.menu) soar('menus', !menu)
      antes.menu = menu
    }),
    // Pela escolha da pessoa, e não pelo tema que resulta dela: às 19h, o app escurece calado.
    config.ouvir(() => {
      const { tema, estilo } = config.ler()
      const mudou = tema !== antes.tema || estilo !== antes.estilo
      Object.assign(antes, { tema, estilo })
      if (mudou) soar('tema')
    }),
  ]

  // O áudio acorda quando o dedo encosta, e o clique vem quando ele sai. `pointerup` é porque só ali
  // o motor aceita que foi a pessoa.
  const ACORDAM = ['pointerdown', 'pointerup', 'keydown'] as const
  const passivo = { capture: true, passive: true }
  for (const tipo of ACORDAM) addEventListener(tipo, acordar, passivo)
  addEventListener('click', comeco, passivo)
  addEventListener('click', fim)
  return () => {
    parar.forEach((f) => f())
    for (const tipo of ACORDAM) removeEventListener(tipo, acordar, passivo)
    removeEventListener('click', comeco, passivo)
    removeEventListener('click', fim)
  }
}
