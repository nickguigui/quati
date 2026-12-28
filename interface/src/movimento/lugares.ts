// Em uma lista de peças, uma sai e as outras vão para o lugar novo. É feito à mão, com `Element.animate`:
// a Motion mede e guarda cada peça da lista o tempo todo, e trinta cartões já engasgavam o celular.

import { movimento } from '../estado/config'
import { emQuadros, ESMAECER, MOLAS } from './molas'

const naTela = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight

/** Chame antes de tirar `saindo` da lista. Devolve o que chamar depois, com a lista já desenhada sem ela. */
export function guardarLugares(lista: HTMLElement, saindo: HTMLElement) {
  const { nivel, move } = movimento()
  if (nivel === 'desligadas') return () => {}
  // Sem a cópia de quem saiu há pouco, que ainda está sumindo.
  const antes = new Map([...lista.children].filter((e) => !(e as HTMLElement).inert).map((e) => [e, e.getBoundingClientRect()]))
  const de = antes.get(saindo)!
  const copia = saindo.cloneNode(true) as HTMLElement

  return () => {
    const depois = [...antes].filter(([e]) => e !== saindo && e.isConnected)
    // O que ainda deslizava de antes falsearia a medida.
    if (move) for (const [e] of depois) for (const a of e.getAnimations()) a.cancel()
    const lugares = move ? depois.map(([e, era]) => ({ e, era, agora: e.getBoundingClientRect() })) : []
    for (const { e, era, agora } of lugares) {
      const [x, y] = [era.x - agora.x, era.y - agora.y]
      if ((x || y) && (naTela(era) || naTela(agora))) e.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], emQuadros(MOLAS.fluida))
    }
    // Quem saiu some onde estava, por cima dos outros.
    const base = lista.getBoundingClientRect()
    copia.inert = true
    copia.ariaHidden = 'true'
    Object.assign(copia.style, { position: 'absolute', margin: '0', left: `${de.x - base.x}px`, top: `${de.y - base.y}px`, width: `${de.width}px`, height: `${de.height}px` })
    lista.append(copia)
    const some = copia.animate([{}, { opacity: 0, transform: move ? 'scale(0.8)' : 'none' }], { duration: ESMAECER.duration * 1000, fill: 'forwards' })
    some.onfinish = () => copia.remove()
  }
}
