// O desenho do rabo listrado que atravessa a tela inicial: em leque no Vidro, solto no Pontos e no Estúdio.

export type Tom = 'palha' | 'cafe' | 'ruivo' | 'creme'
/** A ordem das cores do rabo, a partir do nome. */
export const TONS: Tom[] = ['cafe', 'creme', 'ruivo', 'palha']

type Caixa = { left: number; top: number; width: number; height: number }
/** `forma` é relativa à `caixa`, que é só o espaço do anel. */
export type Anel = { forma: string; caixa: Caixa }
type Medidas = { largura: number; altura: number; bordas: number[]; deitado: boolean }

/** Quanto o leque abre para o lado de fora da curva. */
const LEQUE = 0.09
/** Quanto a borda de cada anel se arqueia, em px. */
const ARCO = 16

const n = (v: number) => v.toFixed(1)

/**
 * Os anéis entre uma borda e a seguinte. Em pé, descem a tela e abrem para a direita. Deitado, seguem
 * para a direita e abrem para cima.
 */
export function aneis({ largura, altura, bordas, deitado }: Medidas): Anel[] {
  const meio = (deitado ? largura : Math.min(altura, 860)) * 0.5
  const fora = (p: number) => p + (p - meio) * LEQUE
  const borda = (p: number, volta: boolean, ox: number, oy: number) => {
    // Em pé: da esquerda (estreito) para a direita (aberto). Deitado: de baixo para cima.
    const a = deitado ? [p, altura] : [0, p]
    const b = deitado ? [fora(p), 0] : [largura, fora(p)]
    const m = (p + fora(p)) / 2 + ARCO * 2
    const c = deitado ? [m, altura / 2] : [largura / 2, m]
    const [de, para] = volta ? [b, a] : [a, b]
    return `${n(de[0] - ox)} ${n(de[1] - oy)}Q${n(c[0] - ox)} ${n(c[1] - oy)} ${n(para[0] - ox)} ${n(para[1] - oy)}`
  }
  return bordas.slice(1).map((fim, i) => {
    const inicio = bordas[i]
    const de = Math.floor(Math.min(inicio, fora(inicio)))
    // O ponto mais baixo da curva, e um pouco além: o próximo anel cobre, e não sobra fresta entre as cores.
    const ate = Math.ceil((fim + fora(fim)) / 2 + ARCO + (fora(fim) - fim) ** 2 / (16 * ARCO) + 2)
    const caixa = deitado ? { left: de, top: 0, width: ate - de, height: altura } : { left: 0, top: de, width: largura, height: ate - de }
    const forma = `M${borda(inicio, false, caixa.left, caixa.top)}L${borda(fim + 1.5, true, caixa.left, caixa.top)}Z`
    return { forma, caixa }
  })
}

/** As larguras do rabo, do corpo para a ponta: cada anel é mais fino que o anterior. */
export function bordasDoRabo(comeco: number, fim: number, medio: number) {
  let quantos = Math.max(3, Math.round((fim - comeco) / medio))
  // O último anel passa por trás da barra de baixo, e a cor mais escura ali apagaria a borda dela.
  if (quantos % TONS.length === 1) quantos--
  const base = (fim - comeco) / quantos
  let p = comeco
  return Array.from({ length: quantos }, (_, i) => (p += base * (1.3 - (0.6 * i) / (quantos - 1))))
}

export type P = [number, number]
/** Um lugar no meio do corpo: o sentido para onde ele vai, a grossura ali e quanto já andou. */
export type Vertebra = { x: number; y: number; dx: number; dy: number; raio: number; s: number }

/**
 * O rabo solto: entra pela direita, faz a volta e afina até a ponta. `curvas` são as duas curvas do meio dele, com
 * os quatro pontos de cada uma.
 */
export function rabo({ largura, altura, nome, deitado }: { largura: number; altura: number; nome: number; deitado: boolean }) {
  // Abaixo do nome em pé, ao lado dele deitado, e longe das barras.
  const [x0, y0] = deitado ? [nome, 72] : [0, nome]
  const [l, a] = [largura - x0, altura - y0 - (deitado ? 20 : 76)]
  const em = (x: number, y: number): P => [x0 + l * x, y0 + a * y]
  // Deitado, o S fica de lado: no pouco espaço de altura, as voltas dele seriam mais fechadas que a grossura do corpo.
  const curvas: [P, P, P, P][] = deitado
    ? [
        [em(1.2, 0.2), em(1.26, 1.13), em(0.54, 0.84), em(0.48, 0.53)],
        [em(0.48, 0.53), em(0.31, -0.36), em(-0.42, 0.41), em(0.64, 0.99)],
      ]
    : [
        [em(1.12, 0.15), em(0.1, 0.04), em(-0.14, 0.54), em(0.46, 0.56)],
        [em(0.46, 0.56), em(1.06, 0.58), em(0.98, 1), em(0.3, 0.92)],
      ]
  const grosso = Math.min(l, a) * 0.175

  const PASSOS = 260
  let total = 0
  const vertebras = curvas.flatMap(([p, q, r, t], qual) =>
    Array.from({ length: PASSOS }, (_, k): Vertebra => {
      const v = (k + qual) / PASSOS
      const u = 1 - v
      const ponto = (i: 0 | 1) => u ** 3 * p[i] + 3 * u * u * v * q[i] + 3 * u * v * v * r[i] + v ** 3 * t[i]
      const rumo = (i: 0 | 1) => u * u * (q[i] - p[i]) + 2 * u * v * (r[i] - q[i]) + v * v * (t[i] - r[i])
      const comprido = Math.hypot(rumo(0), rumo(1)) || 1
      return { x: ponto(0), y: ponto(1), dx: rumo(0) / comprido, dy: rumo(1) / comprido, raio: 0, s: 0 }
    }),
  )
  vertebras.forEach((v, i) => {
    const antes = vertebras[i - 1]
    if (antes) total += Math.hypot(v.x - antes.x, v.y - antes.y)
    v.s = total
  })
  // Grosso no corpo, e a ponta fecha redonda.
  for (const v of vertebras) v.raio = grosso * (1 - (0.72 * v.s) / total) * Math.min(1, Math.sqrt((1 - v.s / total) * 14) + 0.25)
  return { curvas, vertebras, total, grosso }
}
