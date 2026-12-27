// A tela inteira passa de um visual ao outro de uma vez: o de antes some por cima do novo.

import { flushSync } from 'react-dom'
import { movimento, mudarConfig } from '../estado/config'
import { artePronta } from '../marca/arte'
import type { Config } from '../ponte/tipos'

/** Letra e desenho vêm do próprio aparelho. Se demorarem mais do que isto, chegam depois da troca. */
const PACIENCIA = 200

/** Muda o estilo ou o tema. Sem movimento, ou em motor antigo, a troca é seca. */
export function trocarVisual(campos: Partial<Config>) {
  const trocar = () => flushSync(() => void mudarConfig(campos))
  if (!movimento().move || !document.startViewTransition) return trocar()
  const { ready, finished } = document.startViewTransition(async () => {
    trocar()
    // Ler a medida faz o motor pedir já a letra do estilo novo: ele não aparece com a letra do antigo.
    void document.body.offsetHeight
    await Promise.race([Promise.all([artePronta(), document.fonts.ready]), new Promise((ok) => setTimeout(ok, PACIENCIA))])
  })
  // Quem toca em outro estilo no meio da troca pula para o fim dela. Não é erro.
  for (const p of [ready, finished]) p.catch(() => {})
}
