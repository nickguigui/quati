// O que um estilo tem além de cor, letra e forma: o fundo da tela inicial e, no Console, os ícones.
// Só o do estilo em uso é carregado. O Vidro não tem nada aqui: o dele são as `Faixas` e os ícones de traço.

import { useSyncExternalStore, type ComponentType } from 'react'
import { config } from '../estado/config'
import type { Estilo } from '../ponte/tipos'

/**
 * `nome` é onde acaba o espaço da `Marca`: a altura dele em pé, a largura deitado. `marca` é a caixa dela, com
 * a largura de fábrica.
 */
export type Medidas = {
  largura: number
  altura: number
  nome: number
  deitado: boolean
  marca: { x: number; y: number; largura: number; altura: number }
}
export type Arte = { Desenho: ComponentType<Medidas>; pixels?: Record<string, string> }

const BUSCAR: Partial<Record<Estilo, () => Promise<Arte>>> = {
  console: () => import('./console'),
  pontos: () => import('./pontos'),
  estudio: () => import('./estudio'),
}

const guardadas = new Map<Estilo, Arte>()
const vindo = new Map<Estilo, Promise<void>>()
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

/** Termina quando o desenho do estilo em uso chegou. Quem abre o app pode esperar por ela antes da primeira tela. */
export function artePronta(): Promise<void> {
  const { estilo } = config.ler()
  const buscar = BUSCAR[estilo]
  if (!buscar || guardadas.has(estilo)) return Promise.resolve()
  const espera =
    vindo.get(estilo) ??
    buscar()
      .then((nova) => void guardadas.set(estilo, nova))
      // Sem o desenho, a tela fica com o fundo liso e os ícones de traço. Na próxima vez, tenta de novo.
      .catch(() => {})
      .then(() => (vindo.delete(estilo), avisar()))
  vindo.set(estilo, espera)
  return espera
}

// Uma escuta só na configuração, por mais ícones que haja na tela, e nenhuma quando não há.
let largar: (() => void) | undefined
function ouvir(f: () => void) {
  if (!ouvintes.size) {
    largar = config.ouvir(() => (void artePronta(), avisar()))
    void artePronta()
  }
  ouvintes.add(f)
  return () => {
    ouvintes.delete(f)
    if (!ouvintes.size) largar?.()
  }
}

/** Uma parte da arte do estilo em uso, ou `undefined` enquanto ela não chega. */
export function useArte<T>(escolher: (arte: Arte) => T): T | undefined {
  const ler = () => {
    const arte = guardadas.get(config.ler().estilo)
    return arte && escolher(arte)
  }
  return useSyncExternalStore(ouvir, ler, ler)
}
