// O fundo do Estúdio: o rabo da cobra aberto na mesa, em linhas, com os nós e as alças que o desenham.

import { useMemo } from 'react'
import type { Medidas } from './arte'
import { rabo, type P, type Vertebra } from './rabo'

const n = (v: number) => v.toFixed(1)
const ponto = ([x, y]: P) => `${n(x)} ${n(y)}`

function tracar(medidas: Medidas) {
  const { curvas, vertebras, total } = rabo(medidas)
  /** A borda do corpo. Do lado de dentro de uma volta fechada ela encosta no centro da volta, em vez de cruzar. */
  const lado = (v: Vertebra, qual: 1 | -1): P => {
    const i = vertebras.indexOf(v)
    const [a, b] = [vertebras[Math.max(0, i - 2)], vertebras[Math.min(vertebras.length - 1, i + 2)]]
    const volta = ((a.dx * b.dy - a.dy * b.dx) / (b.s - a.s || 1)) * qual
    const r = volta > 0 ? Math.min(v.raio, 0.92 / volta) : v.raio
    return [v.x - v.dy * r * qual, v.y + v.dx * r * qual]
  }
  /** O corte do corpo, que se arqueia para a frente, como um anel visto de lado. */
  const corte = (v: Vertebra, volta: boolean) => {
    const [de, para] = volta ? [lado(v, 1), lado(v, -1)] : [lado(v, -1), lado(v, 1)]
    return `${ponto(de)}Q${ponto([v.x + v.dx * v.raio * 0.5, v.y + v.dy * v.raio * 0.5])} ${ponto(para)}`
  }
  const contorno = (qual: 1 | -1, parte: Vertebra[]) => parte.map((v) => ponto(lado(v, qual))).join('L')

  // Os anéis encurtam junto com o corpo.
  const cortes = [0]
  while (vertebras[cortes[cortes.length - 1]].s < total - 1) {
    const aqui = vertebras[cortes[cortes.length - 1]]
    const ate = vertebras.findIndex((v) => v.s >= aqui.s + Math.max(9, aqui.raio * 0.95))
    cortes.push(ate < 0 ? vertebras.length - 1 : ate)
    if (ate < 0) break
  }
  const aneis = cortes.slice(1).map((ate, i) => {
    const parte = vertebras.slice(cortes[i], ate + 1).filter((_, k, tudo) => k % 4 === 0 || k === tudo.length - 1)
    const fim = parte[parte.length - 1]
    const d = `M${corte(parte[0], false)}L${contorno(1, parte)}L${corte(fim, true)}L${contorno(-1, [...parte].reverse())}Z`
    return { d, parte }
  })
  const meio = aneis.findIndex(({ parte }) => parte[0].s > total * 0.66)
  const escolhido = meio + (meio % 2)
  const cantos = aneis[escolhido].parte.flatMap((v) => [lado(v, 1), lado(v, -1), [v.x + v.dx * v.raio * 0.25, v.y + v.dy * v.raio * 0.25] as P])
  const [xs, ys] = [cantos.map((c) => c[0]), cantos.map((c) => c[1])]
  const [x, y] = [Math.round(Math.min(...xs)) - 6.5, Math.round(Math.min(...ys)) - 6.5]
  const [l, a] = [Math.round(Math.max(...xs)) + 6.5 - x, Math.round(Math.max(...ys)) + 6.5 - y]
  return {
    curvas,
    cheios: aneis.filter((_, i) => i % 2 === 0 && i !== escolhido).map((e) => e.d).join(''),
    vazios: aneis.filter((_, i) => i % 2).map((e) => e.d).join(''),
    escolhido: aneis[escolhido].d,
    caixa: { x, y, l, a },
  }
}

/** As alças saem dos nós no sentido certo, mais curtas que as de verdade, que passariam da tela. */
const alca = (no: P, ponta: P): P => [no[0] + (ponta[0] - no[0]) * 0.32, no[1] + (ponta[1] - no[1]) * 0.32]

const nos = (pontos: P[], meio: number) => pontos.map(([x, y]) => `M${n(x - meio)} ${n(y - meio)}h${meio * 2}v${meio * 2}h${-meio * 2}z`).join('')

export function Desenho(medidas: Medidas) {
  const { largura, altura, nome, deitado, marca } = medidas
  const { curvas, cheios, vazios, escolhido, caixa } = useMemo(() => tracar(medidas), [largura, altura, nome, deitado])
  const [xm, ym] = [Math.round(marca.x) + 0.5, Math.round(marca.y) + 0.5]
  const [xf, yf] = [xm + Math.round(marca.largura), ym + Math.round(marca.altura)]
  const { x, y, l, a } = caixa
  const [[comeco, p1, p2, no], [, p3, p4, ponta]] = curvas
  const alcas = [alca(no, p2), alca(no, p3), alca(ponta, p4)]
  return (
    <>
      <div
        aria-hidden
        className="absolute inset-0"
        style={{ background: `radial-gradient(circle, var(--color-palha) 1px, transparent 1.4px) ${xm - 12}px ${ym - 12}px / 24px 24px` }}
      />
      <svg aria-hidden className="absolute top-0 left-0" width={largura} height={altura} fill="none">
        <path stroke="var(--color-ruivo)" d={`M${xm} 0V${altura}M${xf} 0V${altura}M0 ${ym}H${largura}M0 ${yf}H${largura}`} />
        <g stroke="var(--color-cafe)" strokeWidth={1.2} strokeLinejoin="round">
          <path fill="var(--color-fundo)" d={vazios} />
          <path fill="var(--color-ruivo)" d={cheios} />
          <path fill="var(--color-anel)" stroke="var(--color-texto)" d={escolhido} />
        </g>
        <g stroke="var(--color-texto)" strokeWidth={1.2}>
          <path d={`M${ponto(comeco)}C${ponto(p1)} ${ponto(p2)} ${ponto(no)}C${ponto(p3)} ${ponto(p4)} ${ponto(ponta)}`} strokeDasharray="5 4" opacity={0.7} />
          <path d={`M${ponto(alcas[0])}L${ponto(alcas[1])}M${ponto(alcas[2])}L${ponto(ponta)}`} />
          <path fill="var(--color-superficie)" d={nos([no, ponta], 4)} />
          {alcas.map(([cx, cy], i) => (
            <circle key={i} cx={n(cx)} cy={n(cy)} r={4} fill="var(--color-superficie)" />
          ))}
          <rect x={x} y={y} width={l} height={a} />
          <path fill="var(--color-superficie)" d={nos([[x, y], [x + l, y], [x, y + a], [x + l, y + a], [x + l / 2, y], [x + l / 2, y + a], [x, y + a / 2], [x + l, y + a / 2]], 3.5)} />
        </g>
      </svg>
    </>
  )
}
