// O botão do menu dentro do vidro: os três pontinhos que se enrolam e viram a logo. O caminho é o de `marca/cobra.ts`,
// o mesmo do botão simples. Aqui ele é pintado numa tela pequena, porque mexer em um SVG a cada quadro obriga o
// navegador a refazer as contas da página, e o vidro já mede a página nesse mesmo quadro.

import { animate, motionValue } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMovimento } from '../estado/config'
import { useEscuro } from '../estado/tema'
import { CABECA, LINGUA, OLHO, OLHOS, preparar, VAO, VAO_DA_CABECA, type Quadro } from '../marca/cobra'
import { MOLAS } from '../movimento/molas'

/** O desenho vive em uma grade de 24, que ocupa 28 px. Ele passa da borda ao se enrolar, e a tela tem essa sobra. */
const PONTO = 28 / 24
const SOBRA = 6
const LADO = Math.ceil((24 + 2 * SOBRA) * PONTO)

let quadro: ReturnType<typeof preparar> | undefined
let formas: Record<'cabeca' | 'vao' | 'lingua', Path2D> | undefined

type Tintas = { texto: string; palha: string; anel: string }

function pintar(c: CanvasRenderingContext2D, q: Quadro, { texto, palha, anel }: Tintas) {
  const f = (formas ??= { cabeca: new Path2D(CABECA), vao: new Path2D(VAO_DA_CABECA), lingua: new Path2D(LINGUA) })
  const encher = (cor: string, caminho: string) => {
    c.fillStyle = cor
    c.fill(new Path2D(caminho))
  }
  // `cabeca` vem escrita como o `transform` de um SVG: lugar, giro e tamanho.
  const [x = 0, y = 0, giro = 0, tamanho = 0] = q.cabeca.startsWith('translate') ? q.cabeca.match(/-?[\d.]+/g)!.map(Number) : []
  const naCabeca = (desenhar: () => void) => {
    if (!tamanho) return
    c.save()
    c.translate(x, y)
    c.rotate((giro * Math.PI) / 180)
    c.scale(tamanho, tamanho)
    desenhar()
    c.restore()
  }
  const k = c.canvas.width / (LADO / PONTO)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, c.canvas.width, c.canvas.height)
  c.setTransform(k, 0, 0, k, SOBRA * k, SOBRA * k)
  encher(texto, q.corpo)
  encher(palha, q.fio)
  encher(anel, q.anel)
  // O vão entre as partes é recortado, e mostra o vidro.
  c.globalCompositeOperation = 'destination-out'
  c.lineWidth = VAO * 2
  c.stroke(new Path2D(q.vao))
  naCabeca(() => c.stroke(f.vao))
  c.globalCompositeOperation = 'source-over'
  encher(texto, q.corpoCima)
  encher(palha, q.fioCima)
  encher(anel, q.anelCima)
  naCabeca(() => {
    c.save()
    c.translate((q.lingua - 1) * 4, 0)
    c.strokeStyle = anel
    c.lineWidth = 0.75
    c.lineCap = c.lineJoin = 'round'
    c.stroke(f.lingua)
    c.restore()
    c.fillStyle = texto
    c.fill(f.cabeca)
    c.fillStyle = palha
    for (const [ox, oy] of OLHOS) {
      c.beginPath()
      c.arc(ox, oy, OLHO, 0, 7)
      c.fill()
    }
  })
}

export function Simbolo({ aberto }: { aberto: boolean }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const { move } = useMovimento()
  const escuro = useEscuro()
  const [p] = useState(() => motionValue(aberto ? 1 : 0))
  useLayoutEffect(() => {
    const el = tela.current!
    const c = el.getContext('2d')!
    el.width = el.height = LADO * Math.min(devicePixelRatio, 3)
    const estilo = getComputedStyle(el)
    const tintas = { texto: estilo.color, palha: estilo.getPropertyValue('--color-palha'), anel: estilo.getPropertyValue('--color-anel') }
    const mostrar = (v: number) => pintar(c, (quadro ??= preparar())(v), tintas)
    mostrar(p.get())
    return p.on('change', mostrar)
  }, [p, escuro])
  useEffect(() => animate(p, aberto ? 1 : 0, !move ? { duration: 0 } : aberto ? MOLAS.enrolar : MOLAS.desenrolar).stop, [aberto, move, p])
  return <canvas ref={tela} aria-hidden data-glass-skip="" className="q-simbolo" />
}
