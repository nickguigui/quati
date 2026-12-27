// Se há um dedo na tela. O vidro só troca com ela parada.

import { marcos } from './medir'

const dedos = new Set<number>()
const TOQUES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown', 'wheel', 'popstate'] as const

export const semDedos = () => !dedos.size

function sentir(e: Event) {
  // Ao soltar o botão do menu com mouse ou caneta, o kit refaz o aperto, com o mesmo `pointerId`. Ninguém solta esse
  // aperto depois, e a tela pareceria tocada para sempre.
  if (!e.isTrusted) return
  // O relógio do evento, porque a espera na fila também conta como travada.
  marcos.toque = Math.min(e.timeStamp, performance.now())
  if (e.type === 'pointerdown') dedos.add((e as PointerEvent).pointerId)
  else if (e.type === 'pointerup' || e.type === 'pointercancel') dedos.delete((e as PointerEvent).pointerId)
}

export function sentirToques() {
  marcos.toque = performance.now()
  for (const tipo of TOQUES) addEventListener(tipo, sentir, { capture: true, passive: true })
  return () => {
    dedos.clear()
    for (const tipo of TOQUES) removeEventListener(tipo, sentir, { capture: true })
  }
}
