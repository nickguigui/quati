// O Voltar do Android. O histórico do navegador guarda um passo para cada coisa que o Voltar desfaz:
// a camada aberta e as páginas para trás. Nunca passa endereço: em file:// e content:// isso dá erro.

import { useCallback, useEffect, useRef } from 'react'
import { passosParaTras, type Navegacao, type Passo } from './navegacao'

const lido = () => (history.state as { passo?: number } | null)?.passo ?? 0

/**
 * Mantém o histórico com a mesma quantidade de passos que a tela tem. Os passos entram na hora, dentro
 * do toque: o Chrome pula, no Voltar, o que uma página acrescenta sozinha. Devolve o Voltar da barra,
 * que segue o mesmo caminho.
 */
export function useVoltar(nav: Navegacao, ir: (passo: Passo) => void) {
  const quer = passosParaTras(nav)
  const eu = useRef({ aqui: lido(), quer, alvo: -1, espera: 0, funciona: true }).current

  const acertar = () => {
    if (eu.alvo >= 0 || !eu.funciona) return
    try {
      while (eu.aqui < eu.quer) history.pushState({ passo: ++eu.aqui }, '')
    } catch {
      eu.funciona = false
      return
    }
    if (eu.aqui > eu.quer) {
      eu.alvo = eu.quer
      history.go(eu.quer - eu.aqui)
    }
  }

  useEffect(() => {
    eu.quer = quer
    clearTimeout(eu.espera)
    if (quer >= eu.aqui) acertar()
    // Fechou pelo toque. Espera um instante antes de tirar o passo: do menu para os ajustes, ele é o mesmo.
    else eu.espera = window.setTimeout(acertar, 250)
  })

  useEffect(() => {
    const aoAndar = () => {
      const passos = lido() - eu.aqui
      const nosso = lido() === eu.alvo
      eu.aqui = lido()
      eu.alvo = -1
      if (nosso) return acertar()
      clearTimeout(eu.espera)
      for (let i = 0; i < Math.abs(passos); i++) ir({ tipo: passos < 0 ? 'voltar' : 'avancar' })
      // Se a tela não tinha para onde ir, o histórico volta a ficar igual a ela.
      eu.espera = window.setTimeout(acertar, 250)
    }
    addEventListener('popstate', aoAndar)
    return () => removeEventListener('popstate', aoAndar)
  }, [])

  return useCallback(() => (eu.funciona && eu.aqui > 0 && eu.alvo < 0 ? history.back() : ir({ tipo: 'voltar' })), [eu, ir])
}
