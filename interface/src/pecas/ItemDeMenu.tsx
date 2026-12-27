import type { ReactNode } from 'react'
import { aberto } from '../estado/tela'
import { usePecas } from '../vidro/encaixe'

export function ItemDeMenu({ icone, nome, marcado, aoTocar }: { icone: ReactNode; nome: string; marcado?: boolean; aoTocar: () => void }) {
  const pecas = usePecas()
  if (pecas) return <pecas.Item icone={icone} nome={nome} marcado={marcado} aoTocar={aoTocar} />
  return (
    <button
      type="button"
      role={marcado === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={marcado}
      tabIndex={-1}
      onClick={() => {
        aberto.mudar({ menu: false })
        aoTocar()
      }}
      className="foco-dentro flex min-h-toque w-full items-center gap-3 rounded-item py-2 pr-5 pl-3.5 text-left text-botao font-semibold outline-none hover:bg-tocado focus:bg-tocado active:bg-tocado"
    >
      {icone}
      <span className="min-w-0 flex-1">{nome}</span>
    </button>
  )
}
