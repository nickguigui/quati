// O que está ligado. Fica à parte de `funcoes.ts` para as abas poderem perguntar sem dar a volta.

import type { Funcao } from '../ponte/tipos'
import { criarLoja } from './loja'

export type IdDeFuncao = 'abas' | 'favoritos' | 'historico' | 'downloads' | 'anonima' | 'player_html' | 'suspender_abas' | 'vibracao' | 'efeitos_sonoros' | 'barra_some'

export const funcoes = criarLoja<{ lista: readonly Funcao[] }>({ lista: [] })
export const funcaoLigada = (id: IdDeFuncao) => funcoes.ler().lista.some((f) => f.id === id && f.ligada && f.disponivel)
