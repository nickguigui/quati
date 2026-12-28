import { criarLoja } from './loja'

/** Quem escreve aqui é a função `downloads`; o menu e a que suspende abas só olham. */
export const indicador = criarLoja<{
  /** De 0 a 1, ou `null` sem nada baixando. */
  baixando: number | null
  /** As abas do motor que estão baixando algo. */
  abas: readonly number[]
  /** Se a lista de downloads tem algo de uma aba anônima. */
  anonima: boolean
}>({ baixando: null, abas: [], anonima: false })
