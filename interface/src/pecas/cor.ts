// A cor de destaque que a pessoa escolhe serve em qualquer fundo: só a claridade muda, até dar para ler.

/** De 0 a 255. */
type Rgb = [number, number, number]

/** O contraste pedido para texto. O resto do app usa a mesma régua, em `estilos/LEIA.md`. */
export const PARA_LER = 4.5

const deHex = (cor: string) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16)) as Rgb
const paraHex = (cor: Rgb) => '#' + cor.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')

/** Quanta luz a cor dá, como a WCAG mede: de 0 (preto) a 1 (branco). */
function luz(cor: string) {
  const [r, g, b] = deHex(cor).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contraste(uma: string, outra: string) {
  const [a, b] = [luz(uma), luz(outra)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Matiz de 0 a 360; saturação e claridade de 0 a 1. */
export function paraHsl(cor: string) {
  const [r, g, b] = deHex(cor).map((n) => n / 255) as Rgb
  const maior = Math.max(r, g, b)
  const vao = maior - Math.min(r, g, b)
  const claridade = maior - vao / 2
  const matiz = !vao ? 0 : maior === r ? ((g - b) / vao + 6) % 6 : maior === g ? (b - r) / vao + 2 : (r - g) / vao + 4
  return { matiz: matiz * 60, saturacao: vao ? vao / (1 - Math.abs(2 * claridade - 1)) : 0, claridade }
}
export function deHsl({ matiz, saturacao, claridade }: ReturnType<typeof paraHsl>) {
  const a = saturacao * Math.min(claridade, 1 - claridade)
  const canal = (n: number) => {
    const k = (n + matiz / 30) % 12
    return 255 * (claridade - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return paraHex([canal(0), canal(8), canal(4)])
}

const PASSOS = 400

/** A mesma cor, com a claridade mais próxima da escolhida que dá para ler sobre todos os `fundos`. */
export function legivel(cor: string, fundos: readonly string[], alvo = PARA_LER) {
  const { claridade, ...resto } = paraHsl(cor)
  let melhor = { cor, pior: 0 }
  for (let i = 0; i <= PASSOS; i++) {
    for (const c of [claridade - i / PASSOS, claridade + i / PASSOS]) {
      if (c < 0 || c > 1) continue
      const nova = i ? deHsl({ ...resto, claridade: c }) : cor
      const pior = Math.min(...fundos.map((f) => contraste(nova, f)))
      if (pior >= alvo) return nova
      if (pior > melhor.pior) melhor = { cor: nova, pior }
    }
  }
  // Fundos claros e escuros ao mesmo tempo: fica o melhor que existe.
  return melhor.cor
}
