import { criarLoja } from './loja'

/** De 0 a 1, ou `null` sem nada baixando. Quem escreve aqui é a função `downloads`. */
export const indicador = criarLoja<{ baixando: number | null }>({ baixando: null })
