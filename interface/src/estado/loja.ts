import { useSyncExternalStore } from 'react'

export type Loja<T> = {
  ler: () => T
  mudar: (parte: Partial<T>) => void
  /** Devolve como parar de ouvir. */
  ouvir: (f: () => void) => () => void
}

let abertas = 0
/** Quantas escutas estão vivas. Os testes comparam antes e depois de ligar uma função. */
export const escutasAbertas = () => abertas

/** Guarda `f` no conjunto e devolve como tirar, uma vez só. */
export function escutar<F>(conjunto: Set<F>, f: F) {
  conjunto.add(f)
  abertas++
  return () => {
    if (conjunto.delete(f)) abertas--
  }
}

export function criarLoja<T extends object>(inicial: T): Loja<T> {
  let atual = inicial
  const ouvintes = new Set<() => void>()
  return {
    ler: () => atual,
    mudar(parte) {
      const chaves = Object.keys(parte) as (keyof T)[]
      if (chaves.every((c) => Object.is(atual[c], parte[c]))) return
      atual = { ...atual, ...parte }
      for (const f of [...ouvintes]) f()
    },
    // Uma função nova a cada vez: a mesma escuta em dois lugares conta duas vezes.
    ouvir: (f) => escutar(ouvintes, () => f()),
  }
}

/** `escolher` precisa devolver um valor simples ou um objeto que já está na loja. */
export function usar<T, R>(loja: Loja<T>, escolher: (estado: T) => R): R {
  return useSyncExternalStore(loja.ouvir, () => escolher(loja.ler()))
}
