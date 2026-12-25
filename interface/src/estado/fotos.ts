// As fotos das páginas, para a grade e para a aba que cresce. Ficam só na memória.

import { paginas } from '../ponte/paginas'
import { achar } from './abas'
import { criarLoja } from './loja'

/** Fotos ocupam memória: só as últimas ficam. As outras abas aparecem com o ícone. */
const MAXIMO = 6
/** Em pixels da foto. O bastante para um cartão nítido, e leve para decodificar. */
const LARGURA = 360

export const fotos = criarLoja<{ de: ReadonlyMap<number, string> }>({ de: new Map() })
export const fotoDe = (id: number) => fotos.ler().de.get(id) ?? null

/** Só a página que está na tela tem o que fotografar. */
export async function fotografar(id: number) {
  const aba = achar(id)
  if (!aba?.nativa || aba.suspensa || aba.erro || aba.caida) return
  const { foto } = await paginas.foto(aba.nativa, LARGURA).catch(() => ({ foto: '' }))
  if (!foto?.startsWith('data:image/jpeg') || !achar(id)) return
  const de = new Map(fotos.ler().de)
  de.delete(id)
  de.set(id, foto)
  for (const velha of [...de.keys()].slice(0, Math.max(0, de.size - MAXIMO))) de.delete(velha)
  fotos.mudar({ de })
}

export function esquecerFotos(sobram: (id: number) => boolean = () => false) {
  const de = new Map([...fotos.ler().de].filter(([id]) => sobram(id)))
  if (de.size !== fotos.ler().de.size) fotos.mudar({ de })
}
