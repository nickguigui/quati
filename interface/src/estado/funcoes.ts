// Liga e desliga. O código de cada função só é buscado quando ela liga; ao desligar, ela para o que
// começou e a tela esquece dela.

import type { ComponentType } from 'react'
import { app } from '../ponte/app'
import type { Funcao, Pacote } from '../ponte/tipos'
import { avisarErro } from './avisos'
import { criarFila } from './fila'
import { funcaoLigada, funcoes, type IdDeFuncao } from './ligadas'
import { criarLoja, usar } from './loja'
import { aberto, SITES_NA_FRENTE } from './tela'

export type Modulo = {
  /** Começa a trabalhar e devolve como parar tudo: timers, escutas e memória. */
  ligar?: () => () => void
  /** A tela inteira que tem o nome da função. */
  Tela?: ComponentType
  /** Os itens dela no menu. */
  NoMenu?: ComponentType
  /** O botão dela na barra. */
  NaBarra?: ComponentType
  /** O que ela põe sobre a página, sem cobrir as barras. */
  NaPagina?: ComponentType
  /** A tela inicial dela, no modo de mesmo nome. */
  Inicio?: ComponentType
}

const CODIGO: Record<IdDeFuncao, () => Promise<{ default: Modulo }>> = {
  abas: () => import('../funcoes/abas'),
  anonima: () => import('../funcoes/anonima'),
  favoritos: () => import('../funcoes/favoritos'),
  historico: () => import('../funcoes/historico'),
  downloads: () => import('../funcoes/downloads'),
  player_html: () => import('../funcoes/player'),
  suspender_abas: () => import('../funcoes/suspender'),
  vibracao: () => import('../funcoes/vibracao'),
  efeitos_sonoros: () => import('../funcoes/efeitos'),
  barra_some: () => import('../funcoes/barraSome'),
}
/** Também é a ordem no menu. */
const ORDEM = Object.keys(CODIGO) as IdDeFuncao[]

type Ativos = Partial<Record<IdDeFuncao, Modulo>>
const modulos = criarLoja<{ ativos: Ativos }>({ ativos: {} })
const parar = new Map<IdDeFuncao, () => void>()

export const useModulo = (id: IdDeFuncao) => usar(modulos, (m) => m.ativos[id])
export const useModulos = () => {
  const ativos = usar(modulos, (m) => m.ativos)
  return ORDEM.flatMap((id) => (ativos[id] ? [{ id, ...ativos[id] }] : []))
}

/** No computador não há o que vibrar, e a barra não sai da tela: um site conseguiria prendê-la escondida. */
export const soNoCelular = (id: string) => SITES_NA_FRENTE && (id === 'vibracao' || id === 'barra_some')

async function acertar(id: IdDeFuncao) {
  const ligada = funcaoLigada(id) && !soNoCelular(id)
  const { ativos } = modulos.ler()
  if (!ligada && ativos[id]) {
    const { [id]: _, ...resto } = ativos
    modulos.mudar({ ativos: resto })
    if (aberto.ler().tela === id) aberto.mudar({ tela: null })
    parar.get(id)?.()
    parar.delete(id)
  } else if (ligada && !ativos[id]) {
    const { default: modulo } = await CODIGO[id]()
    // Desligaram enquanto o código chegava, ou outro pedido igual chegou antes.
    if (!funcaoLigada(id) || modulos.ler().ativos[id]) return
    modulos.mudar({ ativos: { ...modulos.ler().ativos, [id]: modulo } })
    const fim = modulo.ligar?.()
    if (fim) parar.set(id, fim)
  }
}

async function receber(lista: readonly Funcao[]) {
  funcoes.mudar({ lista })
  await Promise.all(ORDEM.map(acertar))
}

const emOrdem = criarFila()
let pedidos = 0
/** A chave se move na hora; o Rust confirma, ou ela volta. */
async function pedir(previsao: (f: Funcao) => boolean, comando: () => Promise<Funcao[]>) {
  const antes = funcoes.ler().lista
  const minha = ++pedidos
  void receber(antes.map((f) => (f.disponivel ? { ...f, ligada: previsao(f) } : f)))
  try {
    const lista = await emOrdem(comando)
    if (minha === pedidos) await receber(lista)
  } catch (e) {
    if (minha === pedidos) await receber(antes)
    avisarErro(e)
  }
}

export const comecarFuncoes = async () => {
  try {
    await receber(await app.funcoesListar())
  } catch (e) {
    avisarErro(e)
  }
}

export function ligarFuncao(id: string, ligada: boolean) {
  const { lista } = funcoes.ler()
  const depende = new Set(lista.find((f) => f.id === id)?.depende)
  return pedir(
    (f) => (f.id === id ? ligada : ligada ? f.ligada || depende.has(f.id) : f.ligada && !f.depende.includes(id)),
    () => app.funcaoLigar(id, ligada),
  )
}
/**
 * Os três pacotes ainda ligam as mesmas funções, então a lista não diz qual foi escolhido.
 * Fica anotado aqui, e só vale enquanto a lista concordar.
 */
const ANOTADO = 'pacote'
export const aplicarPacote = (pacote: Pacote) => {
  localStorage.setItem(ANOTADO, pacote)
  return pedir((f) => f.pacotes.includes(pacote), () => app.pacoteAplicar(pacote))
}
export const voltarAoPadrao = () => {
  localStorage.removeItem(ANOTADO)
  return pedir((f) => f.pacotes.includes('simples'), () => app.funcoesPadrao())
}

export const PACOTES = ['simples', 'completo', 'zen'] as const satisfies Pacote[]
/** O pacote que está valendo, ou nada se a pessoa mudou alguma função depois. */
export function pacoteDe(lista: readonly Funcao[]) {
  const valem = PACOTES.filter((p) => lista.every((f) => !f.disponivel || f.ligada === f.pacotes.includes(p)))
  return valem.find((p) => p === localStorage.getItem(ANOTADO)) ?? valem[0] ?? null
}
