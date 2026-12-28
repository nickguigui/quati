import { useId, type ReactNode } from 'react'
import { Certo, Seta } from '../marca/icones'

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

const REDONDO = 'size-[22px] shrink-0 appearance-none rounded-full border-2 border-apagado outline-none checked:border-[7px] checked:border-destaque'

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
            className={`${REDONDO} mt-px self-start`}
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

type PropsDosCartoes<V> = { nome: string; valor: V; opcoes: (Opcao<V> & { desenho: ReactNode })[]; aoMudar: (valor: V) => void; largos?: boolean }

/** Uma escolha só, lado a lado, com um desenho em cima de cada nome. Os `largos` vão de dois em dois na tela estreita. */
export function Cartoes<V extends string>({ nome, valor, opcoes, aoMudar, largos }: PropsDosCartoes<V>) {
  return (
    <div role="radiogroup" aria-label={nome} className={largos ? 'grid grid-cols-2 gap-1 px-1.5 min-[600px]:grid-cols-4' : 'flex gap-1 px-1.5'}>
      {opcoes.map((o) => (
        <label
          key={o.valor}
          className={`troca-cor flex min-w-0 flex-1 cursor-pointer flex-col items-center rounded-item text-center has-checked:bg-destaque-suave has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 ${largos ? 'gap-1.5 px-2.5 py-2.5' : 'gap-2 px-2 py-3'}`}
        >
          {o.desenho}
          <span className={`flex max-w-full items-center ${largos ? 'gap-2 text-left' : 'flex-col gap-2'}`}>
            <input type="radio" name={nome} value={o.valor} checked={o.valor === valor} onChange={() => aoMudar(o.valor)} className={REDONDO} />
            <span className="max-w-full min-w-0">
              <span className="block text-botao font-semibold hyphens-auto">{o.nome}</span>
              {o.nota && <span className="mt-0.5 block text-nota text-quieto">{o.nota}</span>}
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}

type PropsDasPilulas<V> = { nome: string; valor: V | null; opcoes: { valor: V; nome: string }[]; aoMudar: (valor: V) => void; pares?: boolean }

/** Uma escolha só, em nomes curtos. O que não couber na linha desce; em `pares`, de dois em dois. */
export function Pilulas<V extends string>({ nome, valor, opcoes, aoMudar, pares }: PropsDasPilulas<V>) {
  return (
    <div role="radiogroup" aria-label={nome} className={`rounded-painel bg-campo p-1 ${pares ? 'grid grid-cols-2 min-[600px]:grid-cols-4' : 'flex flex-wrap'}`}>
      {opcoes.map((o) => (
        <label
          key={o.valor}
          className="troca-cor flex min-h-toque flex-auto cursor-pointer items-center justify-center rounded-[20px] px-2 text-center text-botao font-semibold has-checked:bg-superficie has-checked:shadow-marca has-focus-visible:outline-3 has-focus-visible:-outline-offset-3"
        >
          <input type="radio" name={nome} className="sr-only" checked={o.valor === valor} onChange={() => aoMudar(o.valor)} />
          {o.nome}
        </label>
      ))}
    </div>
  )
}

/** Leva a uma janela, e já diz o que está valendo. Sem `aoTocar`, só explica por que não leva. */
export function Porta({ icone, nome, nota, aoTocar }: { icone: ReactNode; nome: string; nota?: string; aoTocar?: () => void }) {
  const dentro = (
    <>
      <span className="grid size-6 shrink-0 place-items-center text-quieto">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold hyphens-auto">{nome}</span>
        {nota && <span className="block text-nota text-quieto">{nota}</span>}
      </span>
    </>
  )
  const linha = 'flex min-h-toque w-full items-center gap-3 px-borda py-2.5 text-left'
  if (!aoTocar) return <div className={`${linha} text-quieto`}>{dentro}</div>
  return (
    <button type="button" onClick={aoTocar} className={`${linha} foco-dentro rounded-item active:bg-tocado`}>
      {dentro}
      <Seta className="shrink-0 text-quieto" />
    </button>
  )
}

/** Uma parte de um `Grupo`. */
export const Parte = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="pb-4">
    <h3 className="px-borda pb-1 font-semibold">{titulo}</h3>
    {children}
  </section>
)

export const Grupo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="pt-5">
    <h2 className="px-borda pb-1.5 text-botao font-semibold text-quieto">{titulo}</h2>
    {children}
  </section>
)
