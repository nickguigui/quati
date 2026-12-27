import { useId, type ReactNode } from 'react'
import { tamanhoDasBarras, umaLinha, type Tela } from '../estado/tela'

const LARGURA = 60
const ALTURA = 92
const ESCALA = 8

/** Um celular pequeno com as barras no lugar. As medidas saem da mesma conta que as de verdade. */
export function Desenho(arranjo: Pick<Tela, 'barra' | 'organizacao'>) {
  const recorte = useId()
  const emPe = { ...arranjo, deitado: false, altura: 740 }
  const { cima, baixo } = tamanhoDasBarras(emPe)
  const junta = umaLinha(emPe)
  const [alto, fundo] = [cima / ESCALA, ALTURA - baixo / ESCALA]
  // Em cada borda pode haver uma linha ou duas. A do endereço vem sempre antes.
  const linha = (junta || arranjo.barra === 'dividida' ? cima || baixo : 56) / ESCALA
  const doEndereco = (arranjo.barra === 'baixo' ? fundo : 0) + linha / 2
  const dosBotoes = junta ? doEndereco : arranjo.barra === 'cima' ? linha * 1.5 : ALTURA - linha / 2
  const pontos = [...(arranjo.organizacao === 'classica' ? [8, 18, 28] : [8]), 44, 53]
  return (
    <svg aria-hidden viewBox={`-1 -1 ${LARGURA + 2} ${ALTURA + 2}`} width={LARGURA + 2} className="shrink-0">
      <clipPath id={recorte}>
        <rect width={LARGURA} height={ALTURA} rx={8} />
      </clipPath>
      <g clipPath={`url(#${recorte})`}>
        <rect width={LARGURA} height={ALTURA} className="fill-campo" />
        {[14, 26, 32, 38, 50, 56, 62, 74].map((y, i) => (
          <rect key={y} x={8} y={y + 4} width={i % 3 === 1 ? 44 : i % 3 === 2 ? 38 : 26} height={2.4} rx={1.2} className="fill-apagado opacity-45" />
        ))}
        <Faixa y={alto - ALTURA} />
        <Faixa y={fundo} />
        <Move y={doEndereco}>
          <rect x={junta ? 14 : 5} y={-2.2} width={junta ? 24 : 50} height={4.4} rx={2.2} className="fill-destaque" />
        </Move>
        <Move y={dosBotoes}>
          {pontos.map((x) => (
            <circle key={x} cx={x} r={1.7} className="fill-texto" />
          ))}
        </Move>
      </g>
      <rect width={LARGURA} height={ALTURA} rx={8} fill="none" strokeWidth={1.5} className="stroke-apagado" />
    </svg>
  )
}

/** Troca de lugar com mola, como a barra de verdade. */
const Move = ({ y, children }: { y: number; children: ReactNode }) => (
  <g className="[transition:transform_var(--mola)]" style={{ transform: `translateY(${y}px)` }}>
    {children}
  </g>
)
/** A barra. Do tamanho do celular, para só o lugar dela mudar. */
const Faixa = ({ y }: { y: number }) => (
  <Move y={y}>
    <rect width={LARGURA} height={ALTURA} className="fill-superficie" />
  </Move>
)
