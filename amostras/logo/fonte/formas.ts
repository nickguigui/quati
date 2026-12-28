import type { Anel, Forma, Ponto } from './enrolar.ts'

const RAD = Math.PI / 180

/** Desenha a linha do corpo: arcos em sequência, cada um continuando o rumo do anterior. */
class Traco {
  pontos: Ponto[]
  rumo: number
  constructor(x: number, y: number, rumo: number) {
    this.pontos = [[x, y]]
    this.rumo = rumo
  }
  /** Anda `comprimento` virando `giro` graus no caminho (positivo é para a direita de quem anda). */
  arco(comprimento: number, giro: number) {
    const k = Math.max(4, Math.ceil(Math.abs(giro) / 3))
    let [x, y] = this.pontos[this.pontos.length - 1]
    for (let i = 0; i < k; i++) {
      const a = (this.rumo + giro * ((i + 0.5) / k)) * RAD
      x += (Math.cos(a) * comprimento) / k
      y += (Math.sin(a) * comprimento) / k
      this.pontos.push([x, y])
    }
    this.rumo += giro
    return this
  }
}
/** Volta em torno de um centro, mudando o raio. Os ângulos descem: a volta é para a esquerda. */
const volta = (cx: number, cy: number, raio: (graus: number) => number, a0: number, a1: number): Ponto[] =>
  Array.from({ length: 181 }, (_, i) => {
    const g = a0 + ((a1 - a0) * i) / 180
    return [cx + Math.cos(g * RAD) * raio(g), cy + Math.sin(g * RAD) * raio(g)]
  })
const seguir = (l: Ponto[]) => { const [a, b] = [l[l.length - 2], l[l.length - 1]]; return new Traco(b[0], b[1], Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD) }
/** Afina da largura `de` até `ate`, a partir de um ponto, com a barriga de um rabo de verdade. */
const afinar = (u: number, inicio: number, de: number, ate: number) => de - (de - ate) * Math.min(1, Math.max(0, (u - inicio) / (1 - inicio))) ** 2.6
const macio = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c) }

// 1. Coral: uma volta só. A cabeça fecha o anel e descansa em cima da cauda, que é a perna do Q.
const coral = () => {
  const l = volta(10.7, 10, () => 6.6, 44, -268)
  const linha = [...l, ...seguir(l).arco(4.6, 28).arco(7.6, -44).pontos.slice(1)]
  const aneis: Anel[] = []
  for (let i = 0; i < 5; i++) {
    const m = 0.155 + i * 0.129
    aneis.push({ de: m - 0.046, ate: m + 0.046, cor: 'fio' }, { de: m - 0.031, ate: m + 0.031, cor: 'anel' })
  }
  return { linha, largura: (u) => afinar(u, 0.7, 4.6, 0.35), aneis, cima: { de: 0, ate: 0.08, vao: 0.7 }, cabeca: { ponta: 0, tamanho: 1, gola: 2.3 } } satisfies Forma
}

// 2. Bobina: duas voltas justas são o traço grosso do Q. A cabeça sai por baixo e é a perna.
const bobina = () => {
  const l = volta(10.4, 9.9, (g) => 5.1 + 2.95 * macio((-264 - g) / 108), 134, -628)
  const linha = [...l, ...seguir(l).arco(3.6, 30).arco(3.6, -34).pontos.slice(1)]
  // Os anéis das duas voltas ficam alinhados: de longe, são as faixas de um traço só.
  const passo = [0]
  for (let i = 1; i < linha.length; i++) passo.push(passo[i - 1] + Math.hypot(linha[i][0] - linha[i - 1][0], linha[i][1] - linha[i - 1][1]))
  const em = (graus: number) => passo[Math.round(((134 - graus) / 762) * 180)] / passo[passo.length - 1]
  const aneis: Anel[] = [-20, -80, -140, -200, -325, -385, -445, -505, -565].map((g) => ({ de: em(g + 15), ate: em(g - 15), cor: 'anel' }))
  return { linha, largura: (u) => afinar(1 - u, 0.95, 2.45, 0.9), aneis, cabeca: { ponta: 1, tamanho: 0.84, gola: 1.46 }, espera: 0.3 } satisfies Forma
}

// 3. Rabo: sem cobra. O rabo peludo dá a volta, passa por cima da própria base e termina em ponta.
const rabo = () => {
  const l = volta(10.7, 10.1, () => 6.5, 58, -268)
  const linha = [...l, ...seguir(l).arco(4.4, 24).arco(7.4, -70).pontos.slice(1)]
  const aneis: Anel[] = Array.from({ length: 6 }, (_, i) => { const m = 0.13 + i * 0.142; return { de: m - 0.037, ate: m + 0.037, cor: 'anel' } })
  return { linha, largura: (u) => afinar(u, 0.62, 5, 0.5), aneis, cima: { de: 0.757, ate: 1, vao: 0.7 }, pelo: true } satisfies Forma
}

/** `circulo`: centro e raio do menor círculo que cobre o desenho, para centrar no ícone do Android. */
export const FORMAS = {
  coral: { ...coral(), circulo: [13, 11.8, 11.8] },
  bobina: { ...bobina(), circulo: [12.1, 12.4, 12.3] },
  rabo: { ...rabo(), circulo: [12.4, 11.1, 11] },
} as const
