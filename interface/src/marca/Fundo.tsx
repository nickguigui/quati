import { config } from '../estado/config'
import { usar } from '../estado/loja'
import { arte } from './arte'
import { Faixas } from './Faixas'
import { Palco, type NoPalco } from './Palco'

/** O fundo da tela inicial do estilo em uso, com o nome no mesmo lugar em todos. Ocupa o elemento pai. */
export function Fundo(palco: NoPalco) {
  const estilo = usar(config, (c) => c.estilo)
  const Desenho = usar(arte, (a) => (a.de === estilo ? a.atual?.Desenho : undefined))
  if (estilo === 'vidro') return <Faixas {...palco} />
  return <Palco {...palco} className="bg-fundo text-texto" desenho={(medidas) => Desenho && <Desenho {...medidas} />} />
}
