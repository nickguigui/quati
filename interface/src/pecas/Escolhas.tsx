import { useId, type ReactNode } from 'react'
import { Certo } from '../marca/icones'

/** Uma linha com chave. A linha inteira aceita o toque. */
export function Chave({ nome, nota, ligada, aoMudar }: { nome: string; nota?: ReactNode; ligada: boolean; aoMudar: (ligada: boolean) => void }) {
  const id = useId()
  return (
    <label className="flex min-h-toque cursor-pointer items-center gap-4 rounded-item px-borda py-2.5 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3">
      <span className="min-w-0 flex-1">
        <span id={id} className="block font-semibold hyphens-auto">
          {nome}
        </span>
        {nota && (
          <span id={id + 'nota'} className="mt-0.5 block text-nota text-quieto">
            {nota}
          </span>
        )}
      </span>
      <input type="checkbox" role="switch" aria-labelledby={id} aria-describedby={nota ? id + 'nota' : undefined} checked={ligada} onChange={(e) => aoMudar(e.target.checked)} className="peer sr-only" />
      {/* Ligada, a bolinha muda de lado e ganha uma marca: não depende só da cor. */}
      <span aria-hidden className="troca-cor relative h-8 w-13 shrink-0 rounded-full bg-apagado peer-checked:bg-destaque peer-checked:[&>span]:translate-x-5">
        <span className="absolute top-1 left-1 grid size-6 place-items-center rounded-full bg-superficie text-destaque transition-transform [transition:transform_var(--mola-rapida)]">
          {ligada && <Certo className="size-4" />}
        </span>
      </span>
    </label>
  )
}

type Opcao<V> = { valor: V; nome: string; nota?: ReactNode; aoLado?: ReactNode; lang?: string }

/** Uma escolha só, em linhas: cabe qualquer idioma. */
export function Opcoes<V extends string>({ nome, valor, opcoes, aoMudar }: { nome: string; valor: V; opcoes: Opcao<V>[]; aoMudar: (valor: V) => void }) {
  return (
    <div role="radiogroup" aria-label={nome} className="px-1.5">
      {opcoes.map((o) => (
        <label
          key={o.valor}
          className="troca-cor flex min-h-toque cursor-pointer items-center gap-3 rounded-item px-3.5 py-2.5 has-checked:bg-destaque-suave has-focus-visible:outline-3 has-focus-visible:-outline-offset-3"
        >
          <input
            type="radio"
            name={nome}
            value={o.valor}
            checked={o.valor === valor}
            onChange={() => aoMudar(o.valor)}
            className="mt-px size-[22px] shrink-0 appearance-none self-start rounded-full border-2 border-apagado outline-none checked:border-[7px] checked:border-destaque"
          />
          <span className="min-w-0 flex-1">
            <span lang={o.lang} className="flex flex-wrap items-center justify-between gap-x-3 font-semibold">
              {o.nome}
              {o.aoLado}
            </span>
            {o.nota && <span className="mt-0.5 block text-nota text-quieto">{o.nota}</span>}
          </span>
        </label>
      ))}
    </div>
  )
}

export const Grupo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="pt-5">
    <h2 className="px-borda pb-1.5 text-botao font-semibold text-quieto">{titulo}</h2>
    {children}
  </section>
)
