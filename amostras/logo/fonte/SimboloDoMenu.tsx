import { animate, useMotionValue, type Transition } from 'motion/react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Forma } from './enrolar'
import { pincel } from './pincel'

type Props = {
  aberto: boolean
  forma: Forma
  /** Vem de `movimento/molas.ts`. Nas animações reduzidas ou desligadas, passe `{ duration: 0 }`: só troca. */
  mola: Transition
  className?: string
}

/**
 * Os três pontinhos que se enrolam e viram a logo enquanto o menu está aberto. Vai dentro do botão,
 * que leva o nome e o `aria-expanded`. O fundo do botão tem de estar em `--vao`.
 */
export function SimboloDoMenu({ aberto, forma, mola, className = 'size-7' }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const p = useMotionValue(aberto ? 1 : 0)
  useLayoutEffect(() => {
    const pintar = pincel(svg.current!, forma)
    pintar(p.get())
    return p.on('change', pintar)
  }, [forma, p])
  // Chamada no meio do caminho, a Motion parte da posição e da velocidade em que está.
  useEffect(() => void animate(p, aberto ? 1 : 0, mola), [aberto, mola, p])
  return <svg ref={svg} aria-hidden viewBox="0 0 24 24" className={`shrink-0 overflow-visible ${className}`} />
}
