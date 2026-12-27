// Os sons de cada estilo. A ideia de cada conjunto está no LEIA.md.

import type { Estilo } from '../ponte/tipos'
import { fazerOnda, type Parcial, type Receita } from './sintese'

export const TIPOS = ['abas_abrir', 'abas_fechar', 'menus', 'botoes', 'chaves', 'tema'] as const
export type TipoDeSom = (typeof TIPOS)[number]

type Conjunto = { timbre: readonly Parcial[]; sons: Record<TipoDeSom, Receita> }

/** Onda de pulso, com um quarto do tempo em cima, só até onde o ouvido acha áspero. */
const PULSO = Array.from({ length: 11 }, (_, i): Parcial => [i + 1, Math.sin(((i + 1) * Math.PI) / 4) / (i + 1), 1]).filter(([, forca]) => Math.abs(forca) > 0.01)

export const CONJUNTOS: Record<Estilo, Conjunto> = {
  // Uma gota em uma taça: tons redondos que escorregam, com o brilho desafinado que o vidro tem.
  vidro: {
    timbre: [[1, 1, 1], [2.76, 0.2, 0.45], [5.4, 0.07, 0.2]],
    sons: {
      abas_abrir: { dura: 0.2, notas: [{ tom: [494, 880], queda: 0.06, ataque: 0.012 }, { em: 0.055, tom: 1319, queda: 0.045, ataque: 0.008, forca: 0.45 }] },
      abas_fechar: { dura: 0.17, notas: [{ tom: [988, 523], queda: 0.05, ataque: 0.006 }] },
      menus: { dura: 0.17, notas: [{ tom: [659, 784], queda: 0.045, ataque: 0.014 }, { tom: [2200, 3600], queda: 0.04, ataque: 0.03, sopro: 1.5, forca: 0.1 }] },
      botoes: { dura: 0.09, notas: [{ tom: 1175, queda: 0.02, ataque: 0.003 }] },
      chaves: { dura: 0.15, notas: [{ tom: 880, queda: 0.02, ataque: 0.003, forca: 0.8 }, { em: 0.05, tom: 1319, queda: 0.028, ataque: 0.003 }] },
      tema: { dura: 0.45, notas: [{ tom: 587, queda: 0.12, ataque: 0.02 }, { em: 0.07, tom: 880, queda: 0.11, ataque: 0.015, forca: 0.8 }, { em: 0.14, tom: 1319, queda: 0.1, ataque: 0.012, forca: 0.6 }] },
    },
  },
  // Um chip de videogame antigo: notas quadradas, cortadas e em degraus, que nunca escorregam.
  console: {
    timbre: PULSO,
    sons: {
      abas_abrir: { dura: 0.17, notas: [{ tom: 392, queda: 0.1, corta: 0.04 }, { em: 0.04, tom: 523, queda: 0.1, corta: 0.04 }, { em: 0.08, tom: 740, queda: 0.05, corta: 0.085 }] },
      abas_fechar: { dura: 0.16, notas: [{ tom: 740, queda: 0.1, corta: 0.035 }, { em: 0.035, tom: 494, queda: 0.1, corta: 0.035 }, { em: 0.07, tom: 330, queda: 0.05, corta: 0.085 }] },
      menus: { dura: 0.13, notas: [{ tom: 440, queda: 0.1, corta: 0.03 }, { em: 0.03, tom: 880, queda: 0.1, corta: 0.03 }, { em: 0.06, tom: 587, queda: 0.04, corta: 0.065 }] },
      botoes: { dura: 0.06, notas: [{ tom: 587, queda: 0.03, corta: 0.05 }] },
      chaves: { dura: 0.13, notas: [{ tom: 494, queda: 0.05, corta: 0.045 }, { em: 0.055, tom: 740, queda: 0.05, corta: 0.07 }] },
      tema: { dura: 0.38, notas: [392, 523, 440, 587, 740, 880].map((tom, i) => ({ em: i * 0.05, tom, queda: 0.07, corta: i < 5 ? 0.05 : 0.12 })) },
    },
  },
  // Um painel de pontos que acende: cada ponto é um toque seco de poucos milésimos. O desenho está no ritmo.
  pontos: {
    timbre: [[1, 1, 1], [1.48, 0.35, 0.6]],
    sons: {
      abas_abrir: { dura: 0.14, notas: [[0, 1400, 0.6], [0.045, 1850, 0.8], [0.09, 2450, 1]].map(ponto) },
      abas_fechar: { dura: 0.14, notas: [[0, 2450, 1], [0.03, 1850, 0.8], [0.09, 1400, 0.7]].map(ponto) },
      menus: { dura: 0.12, notas: [[0, 1650, 1], [0.022, 1650, 0.85], [0.044, 1650, 0.7], [0.066, 1650, 0.55]].map(ponto) },
      botoes: { dura: 0.045, notas: [[0, 2050, 1]].map(ponto) },
      chaves: { dura: 0.11, notas: [[0, 1500, 0.8], [0.06, 2300, 1]].map(ponto) },
      tema: { dura: 0.36, notas: [1300, 1550, 1850, 2200, 2600, 2200, 1850, 1550, 1300].map((tom, i) => ponto([i * 0.036, tom, 0.6 + 0.1 * Math.min(i, 8 - i)])) },
    },
  },
  // Uma mesa de som: madeira, feltro e um controle que desliza. Baixo e abafado, sem melodia.
  estudio: {
    timbre: [[1, 1, 1], [2.1, 0.3, 0.5], [3.4, 0.1, 0.3]],
    sons: {
      abas_abrir: { dura: 0.18, notas: [{ tom: [500, 1700], queda: 0.05, ataque: 0.035, sopro: 1.6, forca: 1.2 }, { em: 0.05, tom: [262, 370], queda: 0.035, ataque: 0.004 }] },
      abas_fechar: { dura: 0.16, notas: [{ tom: [1700, 420], queda: 0.045, ataque: 0.006, sopro: 1.6, forca: 1.2 }, { em: 0.06, tom: [330, 208], queda: 0.028, ataque: 0.003 }] },
      menus: { dura: 0.13, notas: [{ tom: 900, queda: 0.01, sopro: 1.8, forca: 1.6 }, { em: 0.035, tom: 650, queda: 0.014, sopro: 1.8, forca: 1.6 }, { em: 0.035, tom: [350, 294], queda: 0.028, forca: 0.8 }] },
      botoes: { dura: 0.08, notas: [{ tom: 1100, queda: 0.006, ataque: 0.001, sopro: 2, forca: 2 }, { tom: [440, 330], queda: 0.016 }] },
      chaves: { dura: 0.13, notas: [{ tom: 1800, queda: 0.006, ataque: 0.001, sopro: 2, forca: 1.8 }, { em: 0.055, tom: 800, queda: 0.008, ataque: 0.001, sopro: 2, forca: 1.6 }, { em: 0.055, tom: [392, 311], queda: 0.02 }] },
      tema: { dura: 0.42, notas: [{ tom: [350, 2000], queda: 0.13, ataque: 0.16, sopro: 1.8, forca: 1.6 }, { em: 0.2, tom: [330, 294], queda: 0.05, ataque: 0.004, forca: 1 }, { em: 0.2, tom: 440, queda: 0.05, ataque: 0.004, forca: 0.6 }] },
    },
  },
}

function ponto([em, tom, forca]: number[]) {
  return { em, tom: tom!, forca, queda: 0.007, ataque: 0.0008 }
}

export const ondaDe = (estilo: Estilo, tipo: TipoDeSom) => fazerOnda(CONJUNTOS[estilo].sons[tipo], CONJUNTOS[estilo].timbre)
