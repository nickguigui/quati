// O que `poupar.ts` segue ao desenhar o vidro. Fica à parte para que ler isto não traga o kit junto.

/** Pontos por pixel do vidro em movimento. O segundo é para celular que não acompanha com o primeiro. */
const PONTOS = [1.5, 1] as const
export const nitidez = { degrau: 0, ultimo: PONTOS.length - 1, pontos: () => PONTOS[nitidez.degrau] }

/** Com o vidro ainda escondido, `adiantar` dá muitos passos do movimento por quadro. */
export const ritmo = { adiantar: false }
