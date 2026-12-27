import { animate, motionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMovimento } from '../estado/config'
import { CABECA, LINGUA, OLHO, OLHOS, preparar, VAO, VAO_DA_CABECA, type Quadro } from '../marca/cobra'
import { MOLAS } from '../movimento/molas'

let quadro: ReturnType<typeof preparar> | undefined

/** Os caminhos que mudam, de baixo para cima. */
const CORPO = { corpo: 'currentColor', fio: 'var(--color-palha)', anel: 'var(--color-anel)' }
const CIMA = { corpoCima: 'currentColor', fioCima: 'var(--color-palha)', anelCima: 'var(--color-anel)' }
const caminhos = (cores: Record<string, string>) => Object.entries(cores).map(([parte, cor]) => <path key={parte} data-parte={parte} fill={cor} />)

/** Põe na tela um instante do caminho, mexendo só no que mudou. */
function pincel(svg: SVGSVGElement) {
  const antes: Partial<Quadro> = {}
  const partes = [...svg.querySelectorAll<SVGElement>('[data-parte]')]
  return (p: number) => {
    const q = (quadro ??= preparar())(p)
    for (const el of partes) {
      const parte = el.dataset.parte as keyof Quadro
      if (antes[parte] === q[parte]) continue
      if (parte === 'cabeca') el.setAttribute('transform', q.cabeca)
      else if (parte === 'lingua') el.setAttribute('transform', `translate(${(q.lingua - 1) * 4} 0)`)
      else el.setAttribute('d', q[parte])
    }
    Object.assign(antes, q)
  }
}

/**
 * Os três pontinhos se juntam, se enrolam e viram a logo enquanto o menu está aberto. Muda de ideia no meio
 * sem pulo. O vão entre as partes é da cor do fundo do botão, `--color-superficie`.
 */
export function SimboloDoMenu({ aberto }: { aberto: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const { move } = useMovimento()
  const [p] = useState(() => motionValue(aberto ? 1 : 0))
  // Antes do primeiro quadro: sem desenho, a cabeça apareceria solta no canto.
  useLayoutEffect(() => {
    const pintar = pincel(svg.current!)
    pintar(p.get())
    return p.on('change', pintar)
  }, [p])
  useEffect(() => animate(p, aberto ? 1 : 0, !move ? { duration: 0 } : aberto ? MOLAS.enrolar : MOLAS.desenrolar).stop, [aberto, move, p])
  const vao = { fill: 'none', stroke: 'var(--color-superficie)', strokeWidth: VAO * 2 }
  return (
    <svg ref={svg} aria-hidden viewBox="0 0 24 24" width={28} height={28} className="overflow-visible">
      {caminhos(CORPO)}
      <path data-parte="vao" {...vao} />
      <path data-parte="cabeca" d={VAO_DA_CABECA} {...vao} />
      {caminhos(CIMA)}
      <g data-parte="cabeca">
        <path data-parte="lingua" d={LINGUA} fill="none" stroke="var(--color-anel)" strokeWidth={0.75} strokeLinecap="round" strokeLinejoin="round" />
        <path d={CABECA} fill="currentColor" />
        {OLHOS.map(([x, y]) => (
          <circle key={y} cx={x} cy={y} r={OLHO} fill="var(--color-palha)" />
        ))}
      </g>
    </svg>
  )
}
