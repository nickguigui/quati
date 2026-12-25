// O desenho do rabo do quati: as faixas largas da tela inicial e o rabo do logo.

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

type Ponto = [number, number]
type Rabo = { curva: [Ponto, Ponto, Ponto, Ponto]; grosso: number; fino: number; quantos: number }

/** O rabo do logo, que sai de dentro do Q. Devolve o contorno de cada anel, da ponta para o corpo. */
export function raboDoLogo({ curva: [p0, p1, p2, p3], grosso, fino, quantos }: Rabo) {
  const em = (t: number) => {
    const u = 1 - t
    const peso = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    const x = peso[0] * p0[0] + peso[1] * p1[0] + peso[2] * p2[0] + peso[3] * p3[0]
    const y = peso[0] * p0[1] + peso[1] * p1[1] + peso[2] * p2[1] + peso[3] * p3[1]
    const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0])
    const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])
    const c = Math.hypot(dx, dy) || 1
    return { x, y, nx: -dy / c, ny: dx / c, tx: dx / c, ty: dy / c, w: (grosso + (fino - grosso) * t) / 2 }
  }
  const lado = (t: number, s: number) => {
    const q = em(t)
    return `${n(q.x + q.nx * q.w * s)} ${n(q.y + q.ny * q.w * s)}`
  }
  const partes = Array.from({ length: quantos }, (_, i) => {
    const passos = [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => (i + k) / quantos)
    const fim = em((i + 1) / quantos)
    // Cada anel termina em arco, para o rabo parecer redondo. O da ponta é mais cheio.
    const arco = fim.w * (i === quantos - 1 ? 1.9 : 0.9)
    const bico = `Q${n(fim.x + fim.tx * arco)} ${n(fim.y + fim.ty * arco)} ${lado((i + 1) / quantos, -1)}`
    return `M${passos.map((t) => lado(t, 1)).join('L')}${bico}L${passos.reverse().map((t) => lado(t, -1)).join('L')}Z`
  })
  // Da ponta para o corpo: o arco de cada um cobre o começo do seguinte.
  return partes.reverse()
}
