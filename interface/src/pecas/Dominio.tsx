import { useLayoutEffect, useRef, useState } from 'react'

/** O domínio inteiro se couber. Se não couber, some o começo e fica o fim, que diz de quem é o site. */
export function Dominio({ children, className = '' }: { children: string; className?: string }) {
  const caixa = useRef<HTMLSpanElement>(null)
  const [cortado, setCortado] = useState(false)
  useLayoutEffect(() => {
    const el = caixa.current!
    const medir = () => setCortado(el.firstElementChild!.getBoundingClientRect().width > el.clientWidth + 0.5)
    medir()
    const olho = new ResizeObserver(medir)
    olho.observe(el)
    return () => olho.disconnect()
  }, [children])
  return (
    <span ref={caixa} dir="ltr" data-cortado={cortado || undefined} className={`dominio ${className}`}>
      <bdi>{children}</bdi>
    </span>
  )
}
