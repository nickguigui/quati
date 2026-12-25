import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }

/** Só ícone. O nome é obrigatório: é ele que o leitor de tela fala. */
export function BotaoIcone({ nome, children, className = '', ...resto }: Props & { nome: string; children: ReactNode }) {
  return (
    <button type="button" aria-label={nome} title={nome} className={`foco-dentro grid size-toque shrink-0 place-items-center rounded-full aria-disabled:text-apagado ${className}`} {...resto}>
      <span className="aperta grid place-items-center">{children}</span>
    </button>
  )
}

const TIPOS = {
  principal: 'bg-destaque text-sobre-destaque',
  comum: 'bg-campo text-texto',
  perigo: 'bg-perigo text-sobre-perigo',
  leve: 'text-texto',
}

export function Botao({ tipo = 'comum', className = '', ...resto }: Props & { tipo?: keyof typeof TIPOS }) {
  return <button type="button" className={`aperta inline-flex min-h-toque items-center justify-center gap-2 rounded-full px-5 py-2 text-botao font-semibold disabled:opacity-50 ${TIPOS[tipo]} ${className}`} {...resto} />
}
