import type { Modulo } from '../estado/funcoes'
import { SITES_NA_FRENTE } from '../estado/tela'

/** Em milissegundos: um estalo, e não um zumbido. */
const TOQUE = 12
const RESPONDE = 'button:not([aria-disabled=true]), label'

export default {
  ligar() {
    // Só no celular. No computador, a função aparece sem chave.
    if (SITES_NA_FRENTE || !navigator.vibrate) return () => {}
    const sentir = (e: MouseEvent) => {
      const alvo = e.target as Element
      // `label` repete o clique no `input` dela: esse segundo não vem do dedo.
      if (alvo.tagName !== 'INPUT' && alvo.closest(RESPONDE)) navigator.vibrate(TOQUE)
    }
    addEventListener('click', sentir, { capture: true, passive: true })
    return () => removeEventListener('click', sentir, { capture: true })
  },
} satisfies Modulo
