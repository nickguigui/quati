// O fundo do Console: a cobra da logo desenrolada, em pixels, dobrando em ângulo reto como nos jogos de celular.

import { useMemo } from 'react'
import type { Medidas } from './arte'
export { pixels } from './pixels'

type Ponto = { x: number; y: number; dx: number; dy: number; s: number }
type Tinta = 'corpo' | 'luz' | 'sombra' | 'tinta' | 'anel'

const CORES: Record<Tinta, string> = {
  corpo: 'var(--color-palha)',
  luz: 'var(--color-sobre-cafe)',
  sombra: 'var(--color-ruivo)',
  tinta: 'var(--color-cafe)',
  anel: 'var(--color-anel)',
}

/** Meia largura do corpo, em quadradinhos, já com o contorno. */
const RAIO = 4
/** Raio da dobra, pelo meio do corpo. */
const DOBRA = 5

/** A cabeça virada para a direita, colada no fim do corpo. t: tinta, c: corpo, s: sombra, x: xadrez dos dois, l: luz. */
const CABECA = `
....tttttttt.........
ttttcccccccctt.......
cccccccclttccct......
cccccccctttcccct.....
cccccccctttccccct...a
cccccccccccccccctaaa.
cccccccccctttttt....a
xxxxxxxxxxxxxxxt.....
sssssssssssssst......
ttttsssssssssst......
....tttttttttt.......`
const LETRAS: Record<string, Tinta> = { t: 'tinta', c: 'corpo', s: 'sombra', l: 'luz', a: 'anel' }

/** Anda pelos cantos em passos pequenos, arredondando cada dobra. */
function andar(cantos: [number, number][]) {
  const pontos: Ponto[] = []
  let s = 0
  const por = (x: number, y: number, dx: number, dy: number) => {
    const antes = pontos[pontos.length - 1]
    if (antes) s += Math.hypot(x - antes.x, y - antes.y)
    pontos.push({ x, y, dx, dy, s })
  }
  cantos.slice(1).forEach(([bx, by], i) => {
    const [ax, ay] = cantos[i]
    const comprido = Math.hypot(bx - ax, by - ay)
    const [dx, dy] = [(bx - ax) / comprido, (by - ay) / comprido]
    const depois = cantos[i + 2]
    const fim = comprido - (depois ? DOBRA : 0)
    for (let p = i ? DOBRA : 0; p <= fim; p += 0.25) por(ax + dx * p, ay + dy * p, dx, dy)
    if (!depois) return
    const salto = Math.hypot(depois[0] - bx, depois[1] - by)
    const [ex, ey] = [(depois[0] - bx) / salto, (depois[1] - by) / salto]
    const [cx, cy] = [bx - dx * DOBRA + ex * DOBRA, by - dy * DOBRA + ey * DOBRA]
    for (let g = 0.05; g < Math.PI / 2; g += 0.05) {
      const [sen, cos] = [Math.sin(g), Math.cos(g)]
      por(cx - ex * DOBRA * cos + dx * DOBRA * sen, cy - ey * DOBRA * cos + dy * DOBRA * sen, dx * cos + ex * sen, dy * cos + ey * sen)
    }
  })
  return pontos
}

/** Os cantos por onde a cobra passa, dentro da caixa: entra pela direita e desce em idas e voltas desiguais. */
function percurso(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const voltas = Math.max(1, Math.round((y1 - y0) / 15))
  const passo = (y1 - y0) / voltas
  const largo = x1 - x0
  const cantos: [number, number][] = [[x1 + 12, y0]]
  const ESQUERDA = [0, 0.3, 0.08]
  const DIREITA = [1, 0.8, 1]
  let x = x1
  for (let i = 0; i < voltas; i++) {
    const y = Math.round(y0 + passo * i)
    x = Math.round(x0 + largo * (i % 2 ? DIREITA[i % 3] : ESQUERDA[i % 3]))
    cantos.push([x, y], [x, Math.round(y0 + passo * (i + 1))])
  }
  // A última volta para antes da borda, com espaço para a cabeça e a língua.
  const y = Math.round(y1)
  cantos.push([voltas % 2 ? Math.max(x + 7, Math.min(x1 - 19, Math.round(x0 + largo * 0.6))) : Math.min(x - 7, Math.max(x0 + 17, Math.round(x0 + largo * 0.35))), y])
  return cantos
}

function pintar({ largura, altura, nome, deitado }: Medidas) {
  const lado = Math.min(14, Math.max(6, Math.round(Math.min(largura, altura) / 45)))
  const [colunas, linhas] = [Math.ceil(largura / lado), Math.ceil(altura / lado)]
  const x0 = (deitado ? Math.ceil(nome / lado) : 0) + RAIO + 2
  const y0 = Math.ceil((deitado ? 72 : nome + 12) / lado) + RAIO + 1
  const pontos = andar(percurso(x0, y0, colunas - RAIO - 3, Math.max(y0 + 12, linhas - Math.ceil(84 / lado) - RAIO - 3)))

  // De cada quadradinho, o ponto mais perto do corpo.
  const perto = new Map<number, { d: number; p: Ponto }>()
  for (const p of pontos) {
    const [mx, my] = [Math.round(p.x), Math.round(p.y)]
    for (let y = my - 6; y <= my + 6; y++)
      for (let x = mx - 6; x <= mx + 6; x++) {
        if (x < 0 || y < 0 || x >= colunas || y >= linhas) continue
        const d = Math.hypot(x - p.x, y - p.y)
        const c = y * colunas + x
        const antes = perto.get(c)
        if (!antes || d < antes.d) perto.set(c, { d, p })
      }
  }

  const fim = pontos[pontos.length - 1]
  const cabeca = CABECA.trim().split('\n')
  const cor = (x: number, y: number): Tinta | undefined => {
    const xadrez = (x + y) % 2 === 0
    const letra = cabeca[y - fim.y + 5]?.[(x - fim.x) * fim.dx - 1]
    if (letra === 'x') return xadrez ? 'sombra' : 'corpo'
    if (letra) return LETRAS[letra]
    const achado = perto.get(y * colunas + x)
    if (!achado || achado.d > RAIO + 0.3) return
    const { d, p } = achado
    if (p === fim && (x - fim.x) * fim.dx > 0) return
    if (d > RAIO - 0.7) return 'tinta'
    const luz = (x - p.x) * 0.45 + (y - p.y) * 0.9
    const anel = (((fim.s - p.s - 5) % 24) + 24) % 24
    if (anel < 8) return anel < 2 || anel >= 6 || (luz > 1.6 && xadrez) ? 'tinta' : 'anel'
    return luz > 2.4 || (luz > 1.2 && xadrez) ? 'sombra' : 'corpo'
  }

  const caminhos: Partial<Record<Tinta, string>> = {}
  for (let y = 0; y < linhas; y++)
    for (let x = 0; x < colunas; ) {
      const c = cor(x, y)
      let ate = x + 1
      while (ate < colunas && cor(ate, y) === c) ate++
      if (c) caminhos[c] = `${caminhos[c] ?? ''}M${x} ${y}h${ate - x}v1h${x - ate}z`
      x = ate
    }
  return { lado, colunas, linhas, caminhos }
}

export function Desenho({ largura, altura, nome, deitado }: Medidas) {
  const { lado, colunas, linhas, caminhos } = useMemo(() => pintar({ largura, altura, nome, deitado }), [largura, altura, nome, deitado])
  return (
    <svg aria-hidden className="absolute top-0 left-0" width={colunas * lado} height={linhas * lado} viewBox={`0 0 ${colunas} ${linhas}`} shapeRendering="crispEdges">
      {(['sombra', 'corpo', 'anel', 'tinta', 'luz'] as const).map((c) => (
        <path key={c} fill={CORES[c]} d={caminhos[c]} />
      ))}
    </svg>
  )
}
