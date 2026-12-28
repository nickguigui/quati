// Cada estilo em miniatura, para escolher sem abrir os quatro: fundo, cor, canto, contorno e letra. O "Aa" já é
// desenho, tirado das fontes: ler as de um estilo que não está em uso custaria tempo ao abrir a tela.

import { useId, type ReactNode } from 'react'
import { config } from '../estado/config'
import { usar } from '../estado/loja'
import { useEscuro } from '../estado/tema'
import type { Estilo } from '../ponte/tipos'
import { legivel } from './cor'
import { CORES, type Cores } from './coresDosEstilos'

const LARGURA = 148
const ALTURA = 72

export function DesenhoDoEstilo({ estilo }: { estilo: Estilo }) {
  const recorte = useId()
  const escuro = useEscuro()
  const escolhida = usar(config, (c) => c.destaque)
  const cores = CORES[estilo][escuro ? 'escuro' : 'claro']
  // Sem ser por escolha da pessoa, o desenho é o do vidro: é o que o estilo mostra quando o aparelho dá conta.
  const simples = usar(config, (c) => c.vidro === 'simples')
  // A cor da pessoa vale em todos, com a claridade acertada para os fundos de cada um.
  const destaque = escolhida === 'padrao' ? cores.destaque : legivel(escolhida, [cores.superficie, cores.campo, cores.fundo])
  const { Motivo, Letra, Peca } = PARTES[estilo]
  return (
    <svg aria-hidden viewBox={`0 0 ${LARGURA} ${ALTURA}`} className="w-full max-w-[164px] shrink-0">
      <clipPath id={recorte}>
        <rect width={LARGURA} height={ALTURA} rx={10} />
      </clipPath>
      <g clipPath={`url(#${recorte})`}>
        <rect width={LARGURA} height={ALTURA} fill={cores.fundo} />
        <Motivo {...cores} />
        <g transform="translate(10 32)">
          <Letra cor={cores.texto} />
        </g>
        <Peca {...cores} x={8} largura={98} translucida={!simples} />
        <Peca {...cores} x={112} largura={28} superficie={destaque} campo={destaque} contorno={estilo === 'console' && !escuro ? cores.texto : destaque} />
      </g>
      <rect x={0.5} y={0.5} width={LARGURA - 1} height={ALTURA - 1} rx={9.5} fill="none" className="stroke-contorno" />
    </svg>
  )
}

type PropsDaPeca = Cores & { x: number; largura: number; translucida?: boolean }
type Partes = { Motivo: (c: Cores) => ReactNode; Letra: (p: { cor: string }) => ReactNode; Peca: (p: PropsDaPeca) => ReactNode }

/** Onde fica a barra do desenho. */
const Y = 49
const ALTO = 16

/** Um desenho em letras: cada uma é um tom, e o ponto final é vazio. */
function lerMapa(mapa: string, risco: (x: number, y: number) => string) {
  const tons: Record<string, string> = {}
  mapa.trim().split('\n').forEach((linha, y) => [...linha].forEach((tom, x) => tom !== '.' && (tons[tom] = (tons[tom] ?? '') + risco(x, y))))
  return tons
}

/** t: contorno, c: corpo, s: sombra, a: anel e língua. */
const COBRA = lerMapa(
  `
..tttttttttttttttttttt
.tcccctaatccccccctaatc
tccccctaatccccccctaatc
tccsssttttssssssstttts
tccttttttttttttttttttt
taat..................
taatttttttttttttt.....
tccccctaatccccccctt...
tccccctaatccccttccct..
.tssssttttssssttssstaa
..tttttttttttttttttt..`,
  (x, y) => `M${x} ${y}h1v1h-1z`,
)
/** O tamanho do ponto faz a cor. v: vermelho. */
const RABO = lerMapa(
  `
,,,,,,,,,,,,,,
,,,mGGmmGGGmmG
,mGGGmmmGGGmmG
,GGmm,,,,,,,,,
,mmvvmm,,,,,,,
,,mvvvmmGGm,,,
,,,mvmmmGGGmm,
,,,,,,,,,mmGG,`,
  (x, y) => `M${x * 6} ${y * 6}h0`,
)
const AA_DE_PONTOS = lerMapa(
  `
..#........
.#.#.......
#...#..###.
#...#.....#
#####..####
#...#.#...#
#...#..####`,
  (x, y) => `M${x * 3.4} ${y * 3.4}h0`,
)

const AA_ONEST = 'M0 0 8.3 -21.2H13.1L21.3 0H16.7L15.4 -3.6H6L4.6 0ZM7.3 -7.5H14L10.7 -16.7ZM27.4 .2Q26.3 .2 25.3 -.1Q24.3 -.4 23.5 -1Q22.8 -1.6 22.3 -2.5Q21.8 -3.3 21.8 -4.6Q21.8 -6.2 22.5 -7.2Q23.2 -8.1 24.3 -8.6Q25.4 -9.1 26.8 -9.3Q28.3 -9.5 29.8 -9.5H32.1Q32.1 -10.4 31.8 -11.1Q31.5 -11.7 30.9 -12.1Q30.2 -12.5 29.3 -12.5Q28.6 -12.5 28 -12.3Q27.5 -12.2 27.1 -11.9Q26.7 -11.5 26.6 -11.1H22.3Q22.5 -12.4 23.2 -13.3Q23.8 -14.3 24.8 -14.9Q25.8 -15.5 27 -15.8Q28.1 -16.1 29.4 -16.1Q31.7 -16.1 33.2 -15.2Q34.7 -14.3 35.4 -12.6Q36.1 -10.9 36.1 -8.5V0H32.4L32.3 -2Q31.6 -1 30.6 -.5Q29.7 0 28.8 .1Q27.9 .2 27.4 .2ZM28.4 -3.1Q29.4 -3.1 30.3 -3.5Q31.1 -4 31.6 -4.7Q32.2 -5.4 32.2 -6.3V-6.7H28.6Q28.2 -6.7 27.7 -6.6Q27.3 -6.6 26.9 -6.4Q26.5 -6.2 26.2 -5.9Q26 -5.5 26 -4.9Q26 -4.3 26.3 -3.9Q26.7 -3.5 27.2 -3.3Q27.7 -3.1 28.4 -3.1Z'
const AA_LEXEND = 'M0 0 7.7 -19.6H11.8L19.5 0H14.7L10.9 -10Q10.7 -10.5 10.5 -11.2Q10.3 -11.9 10 -12.6Q9.8 -13.3 9.6 -14Q9.4 -14.7 9.3 -15.3L10.1 -15.3Q9.9 -14.6 9.7 -13.9Q9.5 -13.2 9.3 -12.6Q9.1 -11.9 8.9 -11.3Q8.6 -10.6 8.4 -9.9L4.7 0ZM3.7 -3.7 5.1 -7.3H14.2L15.6 -3.7ZM26.3 .3Q24.5 .3 23 -.7Q21.5 -1.7 20.7 -3.5Q19.8 -5.2 19.8 -7.5Q19.8 -9.7 20.7 -11.5Q21.5 -13.2 23 -14.2Q24.5 -15.2 26.5 -15.2Q27.5 -15.2 28.4 -14.9Q29.3 -14.6 30 -14Q30.7 -13.5 31.1 -12.8Q31.6 -12 31.8 -11.2L30.9 -11.3V-14.9H35.4V0H30.8V-3.6L31.8 -3.6Q31.6 -2.8 31.1 -2.1Q30.6 -1.4 29.9 -.9Q29.2 -.4 28.3 0Q27.4 .3 26.3 .3ZM27.6 -3.5Q28.6 -3.5 29.4 -4Q30.1 -4.5 30.5 -5.4Q31 -6.3 31 -7.5Q31 -8.6 30.5 -9.5Q30.1 -10.4 29.4 -10.9Q28.6 -11.4 27.6 -11.4Q26.6 -11.4 25.8 -10.9Q25.1 -10.4 24.7 -9.5Q24.3 -8.6 24.3 -7.5Q24.3 -6.3 24.7 -5.4Q25.1 -4.5 25.8 -4Q26.6 -3.5 27.6 -3.5Z'

const Onest = ({ cor }: { cor: string }) => <path fill={cor} d={AA_ONEST} />

/** As faixas aparecem através dela, e a luz pega a borda em cima e embaixo. */
function Vidro({ x, largura, cor }: { x: number; largura: number; cor: string }) {
  const luz = useId()
  return (
    <>
      <linearGradient id={luz} x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0.25" />
        <stop offset="1" stopColor="#fff" stopOpacity="0.7" />
      </linearGradient>
      <rect x={x + 0.5} y={Y + 0.5} width={largura - 1} height={ALTO - 1} rx={7.5} fill={cor} fillOpacity={0.5} stroke={`url(#${luz})`} />
    </>
  )
}

/** Por onde passa o rabo do Estúdio. */
const CURVA = 'M152 8C112 4 70 8 72 24S128 24 128 44S104 56 92 56'

const PARTES: Record<Estilo, Partes> = {
  vidro: {
    Motivo: ({ palha, cafe, creme, ruivo }) => (
      <>
        <rect width={LARGURA} height={ALTURA} fill={palha} />
        {[cafe, creme, ruivo, palha].map((cor, i) => (
          <path key={i} fill={cor} d={`M0 ${40 + i * 13}Q${70 + i * 6} ${38 + i * 14} ${LARGURA} ${4 + i * 16}V${ALTURA}H0z`} />
        ))}
      </>
    ),
    Letra: Onest,
    Peca: ({ x, largura, superficie, texto, contorno, translucida }) =>
      translucida ? (
        <Vidro x={x} largura={largura} cor={superficie} />
      ) : (
        <>
          <rect x={x} y={Y + 2} width={largura} height={ALTO} rx={8} fill={texto} opacity={0.14} />
          <rect x={x + 0.5} y={Y + 0.5} width={largura - 1} height={ALTO - 1} rx={7.5} fill={superficie} stroke={contorno} />
        </>
      ),
  },
  console: {
    Motivo: ({ cafe, palha, ruivo, anel }) => (
      <g transform="translate(61 3) scale(4)" shapeRendering="crispEdges">
        <path fill={cafe} d={COBRA.t} />
        <path fill={palha} d={COBRA.c} />
        <path fill={ruivo} d={COBRA.s} />
        <path fill={anel} d={COBRA.a} />
      </g>
    ),
    Letra: ({ cor }) => <path fill={cor} d={AA_LEXEND} />,
    // Canto em degrau, contorno cheio e a borda de baixo mais grossa, como uma tecla.
    Peca: ({ x, largura, superficie, contorno, campo }) => (
      <>
        <path fill={contorno} d={degrau(x, Y, largura, ALTO, 2)} />
        <path fill={superficie} d={degrau(x + 1.5, Y + 1.5, largura - 3, ALTO - 3, 1.5)} />
        <rect x={x + 3} y={Y + ALTO - 4} width={largura - 6} height={2.5} fill={campo} />
      </>
    ),
  },
  pontos: {
    Motivo: ({ palha, ruivo, anel }) => (
      <g transform="translate(64 5)" fill="none" strokeLinecap="round">
        <path stroke={palha} strokeWidth={1.2} d={RABO[',']} />
        <path stroke={ruivo} strokeWidth={2.4} d={RABO.m} />
        <path stroke={ruivo} strokeWidth={5} d={RABO.G} />
        <path stroke={anel} strokeWidth={5} d={RABO.v} />
      </g>
    ),
    Letra: ({ cor }) => <path transform="translate(1.5 -21.5)" stroke={cor} strokeWidth={3} strokeLinecap="square" d={AA_DE_PONTOS['#']} />,
    Peca: ({ x, largura, superficie, contorno }) => <rect x={x + 0.5} y={Y + 0.5} width={largura - 1} height={ALTO - 1} rx={7.5} fill={superficie} stroke={contorno} />,
  },
  estudio: {
    Motivo: ({ cafe, creme, ruivo, anel, superficie, texto }) => (
      <g fill="none">
        <path stroke={ruivo} strokeWidth={0.75} d="M0 40.5H148M62.5 0V72" />
        <path stroke={cafe} strokeWidth={17} d={CURVA} />
        <path stroke={creme} strokeWidth={15.5} d={CURVA} />
        <path stroke={ruivo} strokeWidth={15.5} strokeDasharray="8 8" d={CURVA} />
        <path stroke={anel} strokeWidth={15.5} strokeDasharray="0 103 15 400" d={CURVA} />
        <g stroke={texto} fill={superficie} strokeWidth={0.9}>
          <path fill="none" d="M83.5 13.5h22v24h-22z" />
          <path d="M82 12h3v3h-3zM104 12h3v3h-3zM82 36h3v3h-3zM104 36h3v3h-3z" />
        </g>
      </g>
    ),
    Letra: Onest,
    Peca: ({ x, largura, superficie, texto, contorno }) => (
      <>
        <rect x={x} y={Y + 1.5} width={largura} height={ALTO} rx={5} fill={texto} opacity={0.14} />
        <rect x={x + 0.5} y={Y + 0.5} width={largura - 1} height={ALTO - 1} rx={4.5} fill={superficie} stroke={contorno} />
      </>
    ),
  },
}

const degrau = (x: number, y: number, l: number, a: number, d: number) => `M${x + d} ${y}h${l - 2 * d}v${d}h${d}v${a - 2 * d}h${-d}v${d}h${2 * d - l}v${-d}h${-d}v${2 * d - a}h${d}z`
