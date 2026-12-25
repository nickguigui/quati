import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { TONS, aneis, bordasDoRabo, type Tom } from './rabo'

type Props = {
  deitado: boolean
  /** Os recortes da tela (evento `margens`), para o nome não ficar atrás da câmera nem da barra. */
  margens?: { cima: number; esquerda: number }
  /** O que fica na faixa de palha: a `Marca`. */
  children?: ReactNode
}

/** O fundo da tela inicial: o rabo do quati, que atravessa a tela e afina até a ponta. Ocupa o elemento pai. */
export function Faixas({ deitado, margens = { cima: 0, esquerda: 0 }, children }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const [tela, setTela] = useState({ largura: 0, altura: 0 })

  useLayoutEffect(() => {
    const el = caixa.current!
    const medir = () =>
      setTela((antes) => {
        const { clientWidth: largura, clientHeight: altura } = el
        // O teclado encolhe a tela. As faixas ficam onde estão, em vez de se espremer.
        if (antes.largura === largura && antes.altura >= altura) return antes
        return { largura, altura }
      })
    medir()
    const olho = new ResizeObserver(medir)
    olho.observe(el)
    return () => olho.disconnect()
  }, [])

  const { largura, altura } = tela
  const nome = deitado ? margens.esquerda + Math.min(300, Math.max(212, largura * 0.235)) : margens.cima + 178
  const rabo = bordasDoRabo(nome, deitado ? largura : altura, deitado ? 108 : 84)
  rabo[rabo.length - 1] += 200
  // Em pé, uma faixa a mais no alto, por trás da barra de endereço.
  const faixas = aneis({ largura, altura, bordas: [...(deitado ? [-400] : [-160, margens.cima + 44]), nome, ...rabo], deitado })
  const antes: Tom[] = deitado ? ['palha'] : ['ruivo', 'palha']

  return (
    // A posição fica aqui, e não em classe: se o conteúdo mudasse o tamanho da caixa, a medida nunca pararia.
    <div ref={caixa} className="overflow-hidden bg-palha" style={{ position: 'absolute', inset: 0 }}>
      {largura > 0 &&
        faixas.map(({ caixa, forma }, i) => (
          <div
            key={i}
            aria-hidden
            className="absolute"
            style={{ ...caixa, background: `var(--color-${antes[i] ?? TONS[(i - antes.length) % TONS.length]})`, clipPath: `path("${forma}")` }}
          />
        ))}
      <div
        className={`absolute top-0 left-0 flex items-end text-sobre-palha ${deitado ? 'h-full px-5 pb-6' : 'w-full px-5 pb-7'}`}
        style={deitado ? { width: nome, paddingLeft: margens.esquerda + 20 } : { height: nome }}
      >
        {children}
      </div>
    </div>
  )
}
