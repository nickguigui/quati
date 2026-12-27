import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Medidas } from './arte'

export type NoPalco = {
  deitado: boolean
  /** Os recortes da tela (evento `margens`), para o nome não ficar atrás da câmera nem da barra. */
  margens?: { cima: number; esquerda: number }
  /** O que fica no lugar do nome: a `Marca`. */
  children?: ReactNode
}

type Props = NoPalco & { className: string; desenho: (medidas: Medidas) => ReactNode }

/** A medida da tela inicial e o lugar do nome, iguais em todos os estilos. Ocupa o elemento pai. */
export function Palco({ deitado, margens = { cima: 0, esquerda: 0 }, className, desenho, children }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const [{ largura, altura }, setTela] = useState({ largura: 0, altura: 0 })

  useLayoutEffect(() => {
    const el = caixa.current!
    const medir = () =>
      setTela((antes) => {
        const { clientWidth: largura, clientHeight: altura } = el
        // O teclado encolhe a tela. O desenho fica onde está, em vez de se espremer.
        if (antes.largura === largura && antes.altura >= altura) return antes
        return { largura, altura }
      })
    medir()
    const olho = new ResizeObserver(medir)
    olho.observe(el)
    return () => olho.disconnect()
  }, [])

  const recuo = deitado ? margens.esquerda + 20 : 20
  const nome = deitado ? margens.esquerda + Math.min(300, Math.max(212, largura * 0.235)) : margens.cima + 178

  return (
    // A posição fica aqui, e não em classe: se o conteúdo mudasse o tamanho da caixa, a medida nunca pararia.
    <div ref={caixa} className={`overflow-hidden ${className}`} style={{ position: 'absolute', inset: 0 }}>
      {largura > 0 &&
        desenho({ largura, altura, nome, deitado, marca: { x: recuo, y: (deitado ? altura - 24 : nome - 28) - 52.6, largura: 147, altura: 52.6 } })}
      <div
        className={`absolute top-0 left-0 flex items-end pr-5 ${deitado ? 'h-full pb-6' : 'w-full pb-7'}`}
        style={{ paddingLeft: recuo, [deitado ? 'width' : 'height']: nome }}
      >
        {children}
      </div>
    </div>
  )
}
