// As contas que decidem entre o vidro e a versão simples. Sem tela nem relógio, para poderem ser testadas.

import type { Config } from '../ponte/tipos'

/** Por que está na versão simples. */
export type Motivo =
  /** O estilo escolhido não é o Vidro. */
  | 'estilo'
  /** A pessoa escolheu a versão simples. */
  | 'escolha'
  /** Animações reduzidas ou desligadas, no app ou no aparelho. */
  | 'movimento'
  /** O aparelho pede mais contraste, menos transparência ou cores próprias. */
  | 'contraste'
  /** O app mediu, estava travando, e trocou. */
  | 'lento'
  /** O aparelho não consegue desenhar o vidro. */
  | 'placa'

export type Sistema = { menosMovimento: boolean; maisContraste: boolean; coresProprias: boolean }
/**
 * `nenhuma`: não há como desenhar. `fraca`: dá, mas sem placa de vídeo, e só se a pessoa pedir. `falhou`: ela sumiu
 * várias vezes ou não terminou o preparo, e o app desistiu até a pessoa pedir de novo.
 */
export type Placa = 'boa' | 'fraca' | 'falhou' | 'nenhuma'
type Situacao = Pick<Config, 'estilo' | 'vidro' | 'animacoes'> & { sistema: Sistema; lento: boolean; placa: Placa }
/** `pode`: se a chave do menu tem efeito. Sem isso, ela aparece desligada e com o motivo. */
export type Decisao = { ligado: boolean; motivo: Motivo | null; pode: boolean }

const simples = (motivo: Motivo, pode: boolean): Decisao => ({ ligado: false, motivo, pode })

export function decidir({ estilo, vidro, animacoes, sistema, lento, placa }: Situacao): Decisao {
  if (estilo !== 'vidro') return simples('estilo', false)
  if (animacoes !== 'completas' || sistema.menosMovimento) return simples('movimento', false)
  if (sistema.coresProprias) return simples('contraste', false)
  if (placa === 'nenhuma') return simples('placa', false)
  if (vidro === 'simples') return simples('escolha', true)
  if (placa === 'falhou') return simples('placa', true)
  if (vidro === 'auto') {
    if (sistema.maisContraste) return simples('contraste', true)
    if (lento) return simples('lento', true)
    if (placa === 'fraca') return simples('placa', true)
  }
  return { ligado: true, motivo: null, pode: true }
}

/**
 * Ruim é a animação inteira aos trancos (menos de 60% de 60 quadros, ou 40% em tela mais rápida) ou uma parada
 * longa. Um quadro atrasado sozinho não conta.
 */
export function ehRuim(passos: number[], taxa: number) {
  const fps = (passos.length * 1000) / passos.reduce((a, b) => a + b, 0)
  const atrasados = passos.filter((p) => p > 1700 / taxa).length
  return (atrasados >= 4 && fps < Math.max(0.6 * Math.min(taxa, 60), 0.4 * taxa)) || Math.max(...passos) > 350
}
