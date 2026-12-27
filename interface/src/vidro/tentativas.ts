// Quantas vezes seguidas a placa de vídeo falhou, e quando tentar de novo.

/** Cada nova espera é bem maior que a anterior: a placa pode precisar de tempo, e o vidro não pode ficar piscando. */
export const ESPERAS = [1000, 5000, 20_000] as const
/** O vidro que ficou à vista por este tempo funciona. Uma falha depois disso é a primeira de novo. */
export const FIRME = 120_000

export function criarTentativas(agora: () => number) {
  let falhas = 0
  let desde = Infinity
  return {
    /** Mais uma falha. Devolve quanto esperar para tentar de novo, ou `null` se já foram `limite`. */
    falhou(limite: number) {
      if (agora() - desde > FIRME) falhas = 0
      desde = Infinity
      return ++falhas < limite ? (ESPERAS[falhas - 1] ?? null) : null
    },
    apareceu: () => void (desde = agora()),
    zerar() {
      falhas = 0
      desde = Infinity
    },
  }
}
