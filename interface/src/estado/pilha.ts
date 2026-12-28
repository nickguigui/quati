// O que o Voltar fecha, na ordem em que abriu.

import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from 'react'
import { criarLoja, usar } from './loja'

type Camada = { id: string; voltar: () => void; janela: boolean }
export const pilha = criarLoja<{ camadas: readonly Camada[] }>({ camadas: [] })

/** Fecha o que está mais por cima. Devolve se havia algo. */
export function fecharDeCima() {
  const topo = pilha.ler().camadas.at(-1)
  topo?.voltar()
  return !!topo
}

/**
 * Entra na pilha enquanto `aberta`. Uma `janela` toma a tela: o resto fica fora do alcance do toque,
 * do teclado e do leitor de tela. Devolve se há outra janela por cima desta.
 */
export function useCamada(aberta: boolean, voltar: () => void, janela = false) {
  const id = useId()
  const ultimo = useRef(voltar)
  useLayoutEffect(() => {
    ultimo.current = voltar
  })
  useLayoutEffect(() => {
    if (!aberta) return
    const camada: Camada = { id, voltar: () => ultimo.current(), janela }
    pilha.mudar({ camadas: [...pilha.ler().camadas, camada] })
    return () => pilha.mudar({ camadas: pilha.ler().camadas.filter((c) => c !== camada) })
  }, [aberta, id, janela])
  return usar(pilha, ({ camadas }) => {
    const minha = camadas.findIndex((c) => c.id === id)
    return minha >= 0 && camadas.slice(minha + 1).some((c) => c.janela)
  })
}

export const useTemJanela = () => usar(pilha, ({ camadas }) => camadas.some((c) => c.janela))

/** Leva o foco para dentro da janela ao abrir e devolve a quem estava com ele ao fechar. */
export function useFoco(aberta: boolean, alvo: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!aberta) return
    const antes = document.activeElement as HTMLElement | null
    const el = alvo.current
    if (el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>('[data-foco]') ?? el).focus({ preventScroll: true })
    return () => {
      // Espera a tela de trás voltar a aceitar foco.
      queueMicrotask(() => {
        const agora = document.activeElement
        if (antes?.isConnected && (!agora || agora === document.body || el?.contains(agora))) antes.focus({ preventScroll: true })
      })
    }
  }, [aberta, alvo])
}
