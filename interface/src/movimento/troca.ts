// A tela inteira passa de um visual ao outro de uma vez: o de antes some por cima do novo.

import { flushSync } from 'react-dom'
import { movimento, mudarConfig } from '../estado/config'
import { artePronta } from '../marca/arte'
import type { Config } from '../ponte/tipos'

/** Letra e desenho vêm do próprio aparelho. Se demorarem mais do que isto, chegam depois da troca. */
const PACIENCIA = 200

/** Muda o estilo ou o tema. */
export const trocarVisual = (campos: Partial<Config>) => void trocarTela(() => void mudarConfig(campos))

/** `mudar` muda a tela de uma vez. Sem movimento, ou em motor antigo, a troca é seca. Termina quando a tela já mudou. */
export async function trocarTela(mudar: () => void) {
  const trocar = () => flushSync(mudar)
  if (!movimento().move || !document.startViewTransition) return trocar()
  const troca = document.startViewTransition(async () => {
    trocar()
    // Ler a medida faz o motor pedir já a letra do estilo novo: ele não aparece com a letra do antigo.
    void document.body.offsetHeight
    await Promise.race([Promise.all([artePronta(), document.fonts.ready]), new Promise((ok) => setTimeout(ok, PACIENCIA))])
  })
  // Enquanto ela dura, o motor entrega o toque ao `<html>`, e não ao que a pessoa vê: a troca acaba ali, e ele segue adiante.
  const repassar = (e: MouseEvent) => {
    if (e.target !== document.documentElement) return
    troca.skipTransition()
    const { clientX, clientY } = e
    document.elementFromPoint(clientX, clientY)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY }))
  }
  addEventListener('click', repassar, { capture: true })
  // Interromper não é erro.
  troca.ready.catch(() => {})
  troca.finished.catch(() => {}).then(() => removeEventListener('click', repassar, { capture: true }))
  await troca.updateCallbackDone
}
