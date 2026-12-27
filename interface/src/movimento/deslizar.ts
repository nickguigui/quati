import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useMovimento } from '../estado/config'
import { emQuadros, MOLAS } from './molas'

/**
 * A tela muda de medida uma vez só, e a peça vai do lugar antigo ao novo com mola. `altura` é quanto ela está
 * acima da borda de baixo; negativa, quanto está abaixo da de cima.
 */
export function useDeslizar(alvo: RefObject<HTMLElement | null>, altura: number, mola: { visualDuration: number; bounce: number } = MOLAS.seca) {
  const { move } = useMovimento()
  const antes = useRef(altura)
  useLayoutEffect(() => {
    const falta = altura - antes.current
    antes.current = altura
    if (falta && move) alvo.current!.animate({ transform: [`translateY(${falta}px)`, 'translateY(0px)'] }, emQuadros(mola))
  }, [alvo, altura, mola, move])
}
