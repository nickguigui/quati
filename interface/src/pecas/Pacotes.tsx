import { funcoes } from '../estado/ligadas'
import { usar } from '../estado/loja'
import type { Funcao, Pacote } from '../ponte/tipos'
import { enumerar, useT, type Chave } from '../textos'

export const nomeDaFuncao = (id: string) => `f.${id}.nome` as Chave
export const notaDaFuncao = (id: string) => `f.${id}.nota` as Chave

const agoraDe = (l: readonly Funcao[], p: Pacote) => l.filter((f) => f.disponivel && f.pacotes.includes(p))
/** O que o pacote traz além do Simples e ainda não existe. */
const depoisDe = (l: readonly Funcao[], p: Pacote) => l.filter((f) => !f.disponivel && f.pacotes.includes(p) && !f.pacotes.includes('simples'))

/** O rabo mostra quanto cada pacote liga: anel cheio já funciona, anel vazado chega depois. */
export function Rabo({ pacote }: { pacote: Pacote }) {
  const lista = usar(funcoes, (f) => f.lista)
  return (
    <span aria-hidden className="flex gap-0.5">
      {agoraDe(lista, pacote).map(({ id }, i) => (
        <i key={id} className={`h-2.5 w-3 rounded-[4px] ${i % 2 ? 'bg-destaque' : 'bg-texto'}`} />
      ))}
      {depoisDe(lista, pacote).map(({ id }) => (
        <i key={id} className="h-2.5 w-3 rounded-[4px] border-[1.5px] border-quieto" />
      ))}
    </span>
  )
}

export function Previa({ pacote }: { pacote: Pacote }) {
  const t = useT()
  const lista = usar(funcoes, (f) => f.lista)
  const nomes = (l: Funcao[]) => enumerar(l.map((f) => t(nomeDaFuncao(f.id))))
  return (
    <span className="mt-1 block text-nota">
      {pacote === 'simples' ? (
        nomes(agoraDe(lista, pacote))
      ) : (
        <>
          {t('pacote.tudo_simples')} <span className="text-quieto">{t('pacote.depois')}</span> {nomes(depoisDe(lista, pacote))}
        </>
      )}
    </span>
  )
}
