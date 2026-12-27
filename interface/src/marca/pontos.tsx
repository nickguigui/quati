// O fundo do Pontos: o rabo da cobra impresso em pontos. O tamanho de cada ponto faz a cor, como em jornal.

import { useMemo } from 'react'
import type { Medidas } from './arte'

type P = [number, number]
/** Os tamanhos de ponto, em parte da distância entre dois. O primeiro é o da tela vazia. */
const TAMANHOS = [0.16, 0.3, 0.46, 0.62, 0.78, 0.92]

const curva = ([a, b, c, d]: P[], t: number): P => {
  const u = 1 - t
  const em = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i]
  return [em(0), em(1)]
}

function imprimir({ largura, altura, nome, deitado }: Medidas) {
  const passo = Math.min(16, Math.max(9, Math.round(Math.min(largura, altura) / 33)))
  // A caixa do rabo: abaixo do nome em pé, ao lado dele deitado. Pelo lado de fora ele sai da tela.
  const [x0, y0] = deitado ? [nome, 72] : [0, nome]
  const [l, a] = [largura - x0, altura - y0 - (deitado ? 20 : 76)]
  const em = (x: number, y: number): P => [x0 + l * x, y0 + a * y]
  const S: P[][] = [
    [em(1.12, 0.15), em(0.1, 0.04), em(-0.14, 0.54), em(0.46, 0.56)],
    [em(0.46, 0.56), em(1.06, 0.58), em(0.98, 1), em(0.3, 0.92)],
  ]
  const grosso = Math.min(l, a) * (deitado ? 0.2 : 0.17)

  const colunas = Math.ceil(largura / passo) + 1
  const linhas = Math.ceil(altura / passo) + 1
  const perto = new Map<number, { d: number; lado: number; s: number; raio: number }>()
  const passos = 260
  const pontos = S.flatMap((c, i) => Array.from({ length: passos }, (_, k) => curva(c, (k + (i ? 1 : 0)) / passos)))
  let total = 0
  const andado = pontos.map((p, i) => (total += i ? Math.hypot(p[0] - pontos[i - 1][0], p[1] - pontos[i - 1][1]) : 0))
  pontos.forEach(([px, py], i) => {
    const parte = andado[i] / total
    // Grosso no corpo, e a ponta fecha redonda.
    const raio = grosso * (1 - 0.72 * parte) * Math.min(1, Math.sqrt((1 - parte) * 14) + 0.25)
    const alcance = Math.ceil(raio / passo) + 1
    const [mx, my] = [Math.round(px / passo), Math.round(py / passo)]
    for (let y = my - alcance; y <= my + alcance; y++)
      for (let x = mx - alcance; x <= mx + alcance; x++) {
        const [dx, dy] = [x * passo - px, y * passo - py]
        const d = Math.hypot(dx, dy)
        if (d > raio) continue
        const c = (y + 9) * 4096 + x + 9
        const antes = perto.get(c)
        // De cima e da esquerda vem a luz.
        if (!antes || d / raio < antes.d) perto.set(c, { d: d / raio, lado: (dx * 0.5 + dy) / raio, s: andado[i], raio })
      }
  })

  const anel = grosso * 0.82
  const vermelho = Math.round((total * 0.6) / anel / 2) * 2
  const caminhos = { fundo: '', vermelho: TAMANHOS.map(() => ''), tinta: TAMANHOS.map(() => '') }
  for (let y = 0; y < linhas; y++)
    for (let x = 0; x < colunas; x++) {
      const [px, py] = [x * passo, y * passo]
      const ponto = `M${px} ${py}h0`
      const achado = perto.get((y + 9) * 4096 + x + 9)
      if (!achado) {
        // Em volta do nome, a tela fica limpa.
        const base = deitado ? altura - 24 : nome - 28
        if (px > nome - (deitado ? 20 : nome - 190) || py < base - 72 || py > base + 18) caminhos.fundo += ponto
        continue
      }
      const n = Math.floor(achado.s / anel)
      const escuro = n % 2 === 0
      const tom = (escuro ? 4.4 : 1.5) + achado.lado * (escuro ? 1.1 : 1.3)
      const tamanho = Math.max(1, Math.min(TAMANHOS.length - 1, Math.round(tom)))
      caminhos[n === vermelho ? 'vermelho' : 'tinta'][tamanho] += ponto
    }
  return { passo, caminhos }
}

export function Desenho({ largura, altura, nome, deitado }: Medidas) {
  const { passo, caminhos } = useMemo(() => imprimir({ largura, altura, nome, deitado }), [largura, altura, nome, deitado])
  const pontos = (cor: string, d: string, tamanho: number) =>
    d && <path key={cor + tamanho} stroke={`var(--color-${cor})`} strokeWidth={passo * TAMANHOS[tamanho]} d={d} />
  return (
    <svg aria-hidden className="absolute top-0 left-0" width={largura} height={altura} fill="none" strokeLinecap="round">
      {pontos('palha', caminhos.fundo, 0)}
      {caminhos.tinta.map((d, i) => pontos('ruivo', d, i))}
      {caminhos.vermelho.map((d, i) => pontos('anel', d, i))}
    </svg>
  )
}
