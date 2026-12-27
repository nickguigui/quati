import type { ReactNode } from 'react'
import { usar } from '../estado/loja'
import { alturaDasBarras, tela } from '../estado/tela'
import { Fundo } from '../marca/Fundo'
import { Marca } from '../marca/Marca'

/** `Faixas` conta com uma barra de 64 em cima. Com outra, o nome acompanha. */
export function useFaixas() {
  const t = usar(tela, (e) => e)
  const barras = alturaDasBarras(t)
  return { ...t, barras, faixas: { deitado: t.deitado, margens: { ...t.margens, cima: t.margens.cima + barras.cima - 64 } } }
}

type PropsDaFolha = { alta?: boolean; semNome?: boolean; solta?: string; children: ReactNode }

/**
 * As faixas da tela inicial com uma folha por cima. `alta` cobre o lugar da barra de endereço. `semNome` dá lugar ao
 * que passa na frente. `solta` é a altura em que a folha acaba, para as faixas aparecerem embaixo dela.
 */
export function Folha({ alta, semNome, solta, children }: PropsDaFolha) {
  const { deitado, margens, largura, barras, faixas } = useFaixas()
  // As faixas põem o nome a 178 do topo, e a folha começa logo depois dele. Sem a barra, as duas sobem.
  const cima = alta ? margens.cima - 52 : faixas.margens.cima
  const nome = margens.esquerda + Math.min(300, Math.max(212, largura * 0.235))
  return (
    <div className="relative size-full overflow-hidden text-texto">
      <div className="absolute inset-x-0 bottom-0" style={{ top: alta && !deitado ? -52 : 0 }}>
        <Fundo {...(alta ? { deitado, margens } : faixas)}>
          <Marca className={`troca-cor ${semNome ? 'opacity-0' : ''}`} />
        </Fundo>
      </div>
      <div
        className={`absolute isolate bg-superficie shadow-barra ${deitado ? 'right-0 rounded-l-painel' : `inset-x-0 mx-auto max-w-leitura ${solta ? 'rounded-painel' : 'rounded-t-painel'}`}`}
        style={deitado ? { bottom: solta ?? 0, left: nome, top: alta ? 0 : margens.cima + barras.cima + 8, paddingTop: alta ? margens.cima : 0, paddingRight: margens.direita } : { top: cima + 184, bottom: solta ?? 0 }}
      >
        {children}
      </div>
    </div>
  )
}
