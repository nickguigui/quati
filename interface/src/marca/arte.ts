// O que um estilo tem além de cor, letra e forma: o fundo da tela inicial e, no Console, os ícones.
// Só o do estilo em uso é carregado. O Vidro não tem nada aqui: o dele são as `Faixas` e os ícones de traço.

import type { ComponentType } from 'react'
import { config } from '../estado/config'
import { criarLoja } from '../estado/loja'
import type { Estilo } from '../ponte/tipos'

/** `nome` é onde acaba o espaço da `Marca`: a altura dele em pé, a largura deitado. */
export type Medidas = { largura: number; altura: number; nome: number; deitado: boolean }
export type Arte = { Desenho: ComponentType<Medidas>; pixels?: Record<string, string> }

const BUSCAR: Partial<Record<Estilo, () => Promise<Arte>>> = {
  console: () => import('./console'),
}

export const arte = criarLoja<{ de: Estilo; atual?: Arte }>({ de: 'vidro' })

const guardadas = new Map<Estilo, Arte>()
let esperando: Promise<void> = Promise.resolve()

function trazer() {
  const de = config.ler().estilo
  if (de === arte.ler().de) return
  const atual = guardadas.get(de)
  arte.mudar({ de, atual })
  const buscar = BUSCAR[de]
  if (atual || !buscar) return
  esperando = buscar().then(
    (nova) => {
      guardadas.set(de, nova)
      if (arte.ler().de === de) arte.mudar({ atual: nova })
    },
    // Sem o desenho, a tela fica com o fundo liso e os ícones de traço.
    () => {},
  )
}
config.ouvir(trazer)
trazer()

/** Termina quando o desenho do estilo em uso chegou. Quem abre o app pode esperar por ela antes da primeira tela. */
export const artePronta = () => esperando
