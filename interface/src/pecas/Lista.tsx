import type { ReactNode } from 'react'
import { aparar, maquina } from '../estado/endereco'
import { Botao } from './Botao'

/** O ícone do site ou, sem ele, a primeira letra do domínio. */
export function IconeDoSite({ url, icone, className = 'size-8' }: { url: string; icone?: string | null; className?: string }) {
  const letra = maquina(url).replace(/^www\./, '').charAt(0).toUpperCase()
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center overflow-hidden rounded-marca bg-campo text-botao font-bold text-quieto ${className}`}>
      {icone ? <img src={icone} alt="" className="size-[62%] object-contain" /> : letra}
    </span>
  )
}

/** Uma linha que abre algo, com botões ao lado. Título e endereço vêm de site: só texto. */
export function Linha({ icone, titulo, nota, aoTocar, desligada, children }: { icone: ReactNode; titulo: string; nota?: ReactNode; aoTocar: () => void; desligada?: boolean; children?: ReactNode }) {
  return (
    <li className="flex items-center border-b border-risco pr-1 last:border-0">
      <button type="button" aria-disabled={desligada} onClick={() => !desligada && aoTocar()} className="foco-dentro flex min-h-toque min-w-0 flex-1 items-center gap-3 rounded-item py-2.5 pl-borda text-left active:bg-tocado">
        {icone}
        <span className="min-w-0 flex-1">
          <bdi className="block truncate text-botao font-semibold">{aparar(titulo)}</bdi>
          {nota && <span className="block truncate text-nota text-quieto">{nota}</span>}
        </span>
      </button>
      {children}
    </li>
  )
}

export function Vazio({ icone, titulo, children, acao }: { icone: ReactNode; titulo: string; children?: ReactNode; acao?: { nome: string; aoTocar: () => void } }) {
  return (
    <div className="flex flex-col items-center px-8 pt-16 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-campo text-quieto [&>svg]:size-7">{icone}</span>
      <p className="mt-4 text-titulo font-semibold">{titulo}</p>
      {children && <p className="mt-1.5 max-w-[34ch] text-quieto">{children}</p>}
      {acao && (
        <Botao tipo="principal" className="mt-5" onClick={acao.aoTocar}>
          {acao.nome}
        </Botao>
      )}
    </div>
  )
}
