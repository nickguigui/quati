// O que chega do plugin, repartido por tipo. Cada função ligada ouve só o que usa.

import type { Evento } from '../ponte/tipos'
import { escutar } from './loja'

type De<T extends Evento['tipo']> = Extract<Evento, { tipo: T }>

const ouvintes = new Map<string, Set<(e: never) => void>>()

export function aoChegar<T extends Evento['tipo']>(tipo: T, f: (e: De<T>) => void) {
  let conjunto = ouvintes.get(tipo)
  if (!conjunto) ouvintes.set(tipo, (conjunto = new Set()))
  return escutar(conjunto, f as (e: never) => void)
}

export function repartir(evento: Evento) {
  for (const f of [...(ouvintes.get(evento.tipo) ?? [])]) (f as (e: Evento) => void)(evento)
}
