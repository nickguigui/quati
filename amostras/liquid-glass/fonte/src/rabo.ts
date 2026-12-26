// O desenho do rabo listrado: anéis largos, em leque, como um rabo que faz a curva.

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
    // `ate` é o ponto mais baixo da curva, para a caixa não cortar o arco.
    // Um pouco além do fim: o próximo cobre, e não sobra fresta entre as cores.
    const de = Math.floor(Math.min(inicio, fora(inicio)))
    const ate = Math.ceil((fim + fora(fim)) / 2 + ARCO + (fora(fim) - fim) ** 2 / (16 * ARCO) + 2)
    const caixa = deitado ? { left: de, top: 0, width: ate - de, height: altura } : { left: 0, top: de, width: largura, height: ate - de }
    const forma = `M${borda(inicio, false, caixa.left, caixa.top)}L${borda(fim + 1.5, true, caixa.left, caixa.top)}Z`
    return { forma, caixa }
  })
}

/** As larguras do rabo, do corpo para a ponta: cada anel é mais fino que o anterior. */
export function bordasDoRabo(comeco: number, fim: number, medio: number) {
  let quantos = Math.max(3, Math.round((fim - comeco) / medio))
  // O último anel passa por trás da barra de baixo, e o vidro claro fica turvo sobre o mais escuro.
  if (quantos % TONS.length === 1) quantos--
  const base = (fim - comeco) / quantos
  let p = comeco
  return Array.from({ length: quantos }, (_, i) => (p += base * (1.3 - (0.6 * i) / (quantos - 1))))
}
