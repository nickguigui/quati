import type { FC, ReactNode } from 'react'
import type { Animacoes } from './preferencias'

/**
 * As peças de uma barra. Há dois conjuntos completos com o mesmo contrato, `vidro.tsx` e
 * `simples.tsx`, e a tela usa um ou outro por inteiro. Nunca os dois juntos.
 */
export type Acao = { nome: string; icone: ReactNode; aoTocar: () => void; desligada?: boolean }

export type ItemDoMenu =
  | { tipo: 'acao'; nome: string; icone?: ReactNode; aoEscolher: () => void; desligado?: boolean }
  | { tipo: 'marca'; nome: string; icone?: ReactNode; ligado: boolean; aoMudar: (ligado: boolean) => void; desligado?: boolean }
  | { tipo: 'escolha'; titulo: string; valor: string; opcoes: { valor: string; nome: string }[]; aoMudar: (valor: string) => void }
  | { tipo: 'linha' }

export type Lado = 'top' | 'bottom'

export type Pecas = {
  Campo: FC<{ valor: string; aoEnviar: (texto: string) => void }>
  Botoes: FC<{ nome: string; acoes: Acao[] }>
  Menu: FC<{ nome: string; lado: Lado; aberto: boolean; aoMudar: (aberto: boolean) => void; itens: ItemDoMenu[]; children: ReactNode }>
  Painel: FC<{ nome: string; aberto: boolean; aoMudar: (aberto: boolean) => void; icone: ReactNode; children: ReactNode }>
  Chave: FC<{ ligada: boolean; aoMudar: (ligada: boolean) => void; desligada?: boolean }>
  Opcoes: FC<{ nome: string; valor: Animacoes; opcoes: { valor: Animacoes; nome: string }[]; aoMudar: (valor: Animacoes) => void }>
}
