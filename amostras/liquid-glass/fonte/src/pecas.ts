import type { FC, ReactNode } from 'react'

/**
 * As peças de uma barra. Há dois conjuntos completos com o mesmo contrato, `vidro.tsx` e
 * `simples.tsx`, e a tela usa um ou outro por inteiro. Nunca os dois juntos. O estilo Estúdio usa
 * o simples, com outras medidas, cores e lugares.
 */
export type Acao = { nome: string; icone: ReactNode; aoTocar: () => void; desligada?: boolean; atual?: boolean }

export type ItemDoMenu =
  | { tipo: 'acao'; nome: string; icone?: ReactNode; aoEscolher: () => void; desligado?: boolean }
  | { tipo: 'marca'; nome: string; icone?: ReactNode; ligado: boolean; aoMudar: (ligado: boolean) => void; desligado?: boolean }
  | { tipo: 'escolha'; titulo: string; valor: string; opcoes: { valor: string; nome: string }[]; aoMudar: (valor: string) => void }
  | { tipo: 'linha' }

export type Lado = 'top' | 'bottom'

/** Menu e painel. `escondido`: está no ensaio. Não segura o toque da pessoa nem leva o foco para um botão à vista. */
type Solta = { nome: string; aberto: boolean; aoMudar: (aberto: boolean) => void; escondido?: boolean; children: ReactNode }

export type Pecas = {
  Campo: FC<{ valor: string; aoEnviar: (texto: string) => void }>
  Botoes: FC<{ nome: string; acoes: Acao[] }>
  Menu: FC<Solta & { lado: Lado; itens: ItemDoMenu[] }>
  Painel: FC<Solta & { icone: ReactNode }>
}
