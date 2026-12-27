// O fundo do Pontos: o rabo da cobra impresso em pontos. O tamanho de cada ponto faz a cor, como em jornal.

import { useMemo } from 'react'
import type { Medidas } from './arte'
import { rabo } from './rabo'

/** Os tamanhos de ponto, em parte da distância entre dois. O primeiro é o da tela vazia. */
const TAMANHOS = [0.16, 0.3, 0.46, 0.62, 0.78, 0.92]

function imprimir(medidas: Medidas) {
  const { largura, altura, nome, deitado } = medidas
  const passo = Math.min(16, Math.max(9, Math.round(Math.min(largura, altura) / 33)))
  const { vertebras, total, grosso } = rabo(medidas)
  const colunas = Math.ceil(largura / passo) + 1
  const linhas = Math.ceil(altura / passo) + 1
  const perto = new Map<number, { d: number; lado: number; s: number }>()
  for (const { x: px, y: py, raio, s } of vertebras) {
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
        if (!antes || d / raio < antes.d) perto.set(c, { d: d / raio, lado: (dx * 0.5 + dy) / raio, s })
      }
  }

  const anel = grosso * 0.82
  const vermelho = Math.round((total * 0.5) / anel / 2) * 2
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

export function Desenho(medidas: Medidas) {
  const { largura, altura, nome, deitado } = medidas
  const { passo, caminhos } = useMemo(() => imprimir(medidas), [largura, altura, nome, deitado])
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
