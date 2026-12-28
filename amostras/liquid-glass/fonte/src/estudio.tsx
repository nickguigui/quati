// O estilo Estúdio: uma mesa de trabalho. Os botões, o menu e o painel são os do conjunto simples, com
// outra roupa (`estilo.css`). O que só existe aqui são as abas em fichas e a tela inicial.

import { memo, useEffect, useRef } from 'react'
import { Fechar, Mais, MarcaEmAneis } from './icones'
import type { Navegacao, Passo } from './navegacao'
import { nomeDaAba } from './sites'

/** As abas abertas, lado a lado no alto da tela. */
export const Fichas = memo(function Fichas({ abas, ativa, ir }: Pick<Navegacao, 'abas' | 'ativa'> & { ir: (passo: Passo) => void }) {
  const faixa = useRef<HTMLElement>(null)
  useEffect(() => {
    const [f, atual] = [faixa.current, faixa.current?.querySelector<HTMLElement>('[data-atual]')]
    if (f && atual) f.scrollLeft = atual.offsetLeft - (f.clientWidth - atual.offsetWidth) / 2
  }, [ativa, abas.length])
  return (
    <nav ref={faixa} aria-label="Abas" className="e-fichas">
      {abas.map((a) => {
        const atual = a.id === ativa
        return (
          <div key={a.id} className="e-ficha" data-atual={atual || undefined}>
            <button type="button" aria-current={atual ? 'page' : undefined} onClick={() => atual || ir({ tipo: 'trocar', id: a.id })}>
              <span>{nomeDaAba(a)}</span>
            </button>
            {atual && abas.length > 1 && (
              <button type="button" aria-label="Fechar esta aba" onClick={() => ir({ tipo: 'fechar' })}>
                <Fechar />
              </button>
            )}
          </div>
        )
      })}
      <button type="button" aria-label="Nova aba" className="s-redondo" onClick={() => ir({ tipo: 'nova' })}>
        <Mais />
      </button>
    </nav>
  )
})

/** A tela inicial: o nome é a arte sobre a mesa, preso às linhas-guia que também alinham o campo. */
export const Mesa = memo(() => (
  <main className="mesa">
    <div className="arte">
      {['alto', 'base', 'esquerda', 'direita'].map((lado) => (
        <span key={lado} aria-hidden className="guia" data-lado={lado} />
      ))}
      <h1>
        <MarcaEmAneis />
      </h1>
    </div>
  </main>
))
