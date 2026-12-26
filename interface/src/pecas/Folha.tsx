import type { ReactNode } from 'react'
import { usar } from '../estado/loja'
import { tela } from '../estado/tela'
import { Faixas } from '../marca/Faixas'
import { Marca } from '../marca/Marca'

/** As faixas da tela inicial com uma folha por cima. `alta` cobre o lugar da barra de endereço. */
export function Folha({ alta, children }: { alta?: boolean; children: ReactNode }) {
  const { deitado, margens, largura } = usar(tela, (e) => e)
  // As faixas põem o nome a 178 do topo, e a folha começa logo depois dele. Sem a barra, as duas sobem.
  const sobe = alta && !deitado ? 52 : 0
  const nome = margens.esquerda + Math.min(300, Math.max(212, largura * 0.235))
  return (
    <div className="relative size-full overflow-hidden text-texto">
      <div className="absolute inset-x-0 bottom-0" style={{ top: -sobe }}>
        <Faixas deitado={deitado} margens={margens}>
          <Marca />
        </Faixas>
      </div>
      <div
        className={`absolute bottom-0 bg-superficie shadow-barra ${deitado ? 'right-0 rounded-l-painel' : 'inset-x-0 mx-auto max-w-leitura rounded-t-painel'}`}
        style={deitado ? { left: nome, top: alta ? 0 : margens.cima + 72, paddingTop: alta ? margens.cima : 0, paddingRight: margens.direita } : { top: margens.cima + 184 - sobe }}
      >
        {children}
      </div>
    </div>
  )
}
