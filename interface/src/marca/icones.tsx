// Os ícones do Qoto. Grade de 24, traço de 2,2 com pontas redondas, na cor do texto em volta.
// São enfeite para o leitor de tela: quem tem nome é o botão.

import type { ReactNode } from 'react'
import { useArte } from './arte'

type Props = { className?: string }

/** `nome` é o do desenho em quadradinhos, em `pixels.ts`, que entra no lugar deste quando o estilo tem um. */
const icone = (nome: string, desenho: ReactNode) =>
  function Icone({ className = '' }: Props) {
    const pixels = useArte((a) => a.pixels?.[nome])
    if (pixels)
      return (
        <svg aria-hidden data-pixel viewBox="0 0 11 11" className={`shrink-0 ${className}`} fill="currentColor" shapeRendering="crispEdges">
          <path d={pixels} />
        </svg>
      )
    return (
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        width={20}
        height={20}
        className={`shrink-0 ${className}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {desenho}
      </svg>
    )
  }

// Navegação
export const Voltar = icone('Voltar', <path d="M20 12H4.5M11 5l-7 7 7 7" />)
export const Avancar = icone('Avancar', <path d="M4 12h15.5M13 5l7 7-7 7" />)
export const Recarregar = icone('Recarregar', <path d="M20 5v5h-5M19.5 10A8 8 0 1 0 20 14" />)
export const Parar = icone('Parar', <><circle cx="12" cy="12" r="8.5" /><path d="m9.2 9.2 5.6 5.6m0-5.6-5.6 5.6" /></>)
export const Inicio = icone('Inicio', <path d="M4 11.5 12 4l8 7.5M6.5 10v10h11V10" />)
export const Buscar = icone('Buscar', <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20.5 20.5-5-5" /></>)
export const Fechar = icone('Fechar', <path d="m6 6 12 12M18 6 6 18" />)
/** Uma peça de vidro, com a luz no canto. Só aparece no estilo Vidro. */
export const Vidro = icone('Vidro', <><rect x="3.5" y="6.5" width="17" height="11" rx="5.5" /><path d="M7.2 11.2a2.2 2.2 0 0 1 1.7-1.6" /></>)
/** Três anéis que afinam, como o rabo. */
export const Menu = icone('Menu', <path d="M4 6.5h16M4 12h11.5M4 17.5h7" />)
export const Mais = icone('Mais', <path d="M12 4.5v15M4.5 12h15" />)
export const MaisOpcoes = icone('MaisOpcoes', <path strokeWidth={3.4} d="M12 5.2h.01M12 12h.01M12 18.8h.01" />)
export const Seta = icone('Seta', <path d="m9 5 7 7-7 7" />)
export const Certo = icone('Certo', <path d="m5 12.5 4.5 4.5L19 7.5" />)
export const AbrirFora = icone('AbrirFora', <path d="M14 4h6v6M20 4l-8.5 8.5M9.5 5.5H6.2A2.2 2.2 0 0 0 4 7.7v10.1A2.2 2.2 0 0 0 6.2 20h10.1a2.2 2.2 0 0 0 2.2-2.2v-3.3" />)

// Abas
const QUADRO = <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="5" />
export const NovaAba = icone('NovaAba', <>{QUADRO}<path d="M12 8.6v6.8M8.6 12h6.8" /></>)
/** A máscara da aba anônima. */
export const AbaAnonima = icone('AbaAnonima', <path d="M12 9.9C9 8 6 7.6 2.9 8.6c-.3 5.1 1.6 8.3 4.9 8.3 2 0 3.2-1.2 4.2-2.8 1 1.6 2.2 2.8 4.2 2.8 3.3 0 5.2-3.2 4.9-8.3C18 7.6 15 8 12 9.9ZM7.6 12.3h.01M16.4 12.3h.01" />)
/** Com `total`, mostra o número de abas. É texto de verdade, então a caixa cresce com a letra. */
export function Abas({ total, className = '' }: Props & { total?: number }) {
  if (total === undefined) return <Quadro className={className} />
  return (
    <span aria-hidden className={`inline-grid min-h-[22px] min-w-[22px] shrink-0 place-items-center rounded-marca border-2 border-current px-[3px] text-[0.75rem] leading-none font-bold tabular-nums ${className}`}>
      {total > 99 ? '99+' : total}
    </span>
  )
}
const Quadro = icone('Abas', QUADRO)

// Coisas guardadas
const ESTRELA = 'm12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8Z'
export const Favorito = icone('Favorito', <path d={ESTRELA} />)
export const FavoritoCheio = icone('FavoritoCheio', <path d={ESTRELA} fill="currentColor" />)
export const Historico = icone('Historico', <path d="M4.2 3.6v4.6h4.6M4.64 7.75A8.5 8.5 0 1 1 3.55 12.9M12 7.5V12l3.2 2" />)
export const Downloads = icone('Downloads', <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />)
export const Arquivo = icone('Arquivo', <path d="M13.5 3.5H7.7a2.2 2.2 0 0 0-2.2 2.2v12.6a2.2 2.2 0 0 0 2.2 2.2h8.6a2.2 2.2 0 0 0 2.2-2.2V8.5ZM13.5 3.5v5h5" />)
export const Pasta = icone('Pasta', <path d="M3.5 7.7a2.2 2.2 0 0 1 2.2-2.2h3.4l2.4 3h6.8a2.2 2.2 0 0 1 2.2 2.2v6.1a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2Z" />)
export const Apagar = icone('Apagar', <path d="M4 6.5h16M9 6.5V3.8h6v2.7M6 6.5l.9 11.9a2.2 2.2 0 0 0 2.2 2h5.8a2.2 2.2 0 0 0 2.2-2L18 6.5" />)

// O app
export const Ajustes = icone('Ajustes', <><path d="M3.5 8h7M17 8h3.5M3.5 16H7M13.5 16h7" /><circle cx="13.75" cy="8" r="2.9" /><circle cx="10.25" cy="16" r="2.9" /></>)
export const Funcoes = icone('Funcoes', <><rect x="3.5" y="3.8" width="17" height="7" rx="3.5" /><rect x="3.5" y="13.2" width="17" height="7" rx="3.5" /><path strokeWidth={2.8} d="M16.8 7.3h.01M7.2 16.7h.01" /></>)
export const Som = icone('Som', <path d="M4 9.7v4.6h3.4l4.4 3.9V5.8L7.4 9.7ZM15.4 9.3a4 4 0 0 1 0 5.4M18 6.6a7.8 7.8 0 0 1 0 10.8" />)
export const Idioma = icone('Idioma', <path d="M6.2 4.5h11.6A2.2 2.2 0 0 1 20 6.7v8.1a2.2 2.2 0 0 1-2.2 2.2h-6L8 20.5V17H6.2A2.2 2.2 0 0 1 4 14.8V6.7a2.2 2.2 0 0 1 2.2-2.2ZM9.2 13.5 12 7.7l2.8 5.8M10.3 11.7h3.4" />)
export const Lua = icone('Lua', <path d="M20 14.6A8.6 8.6 0 0 1 9.4 4a8.6 8.6 0 1 0 10.6 10.6Z" />)
export const Sol = icone('Sol', <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v1.7M12 19.5v1.7M2.8 12h1.7M19.5 12h1.7M5.5 5.5l1.2 1.2M17.3 17.3l1.2 1.2M18.5 5.5l-1.2 1.2M6.7 17.3l-1.2 1.2" /></>)
export const Ligado = icone('Ligado', <path stroke="none" fill="currentColor" fillRule="evenodd" d="M7.5 6h9a6 6 0 0 1 0 12h-9a6 6 0 0 1 0-12Zm9 3.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z" />)
export const Desligado = icone('Desligado', <><rect x="2.6" y="7.1" width="18.8" height="9.8" rx="4.9" /><circle cx="7.5" cy="12" r="1.9" fill="currentColor" stroke="none" /></>)

// Segurança e permissões
export const Cadeado = icone('Cadeado', <><rect x="5" y="10.5" width="14" height="9.7" rx="3" /><path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9" /></>)
export const SemCadeado = icone('SemCadeado', <><rect x="2.8" y="10.5" width="13" height="9.7" rx="3" /><path d="M12.8 10.5V7.6a4 4 0 0 1 8 0v1.7" /></>)
export const Aviso = icone('Aviso', <path d="M10.3 5 3.1 17.2a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 5a2 2 0 0 0-3.4 0ZM12 9.5v3.8M12 16.6h.01" />)
export const Camera = icone('Camera', <path d="M5.3 6.5h8.9a2.2 2.2 0 0 1 2.2 2.2v6.6a2.2 2.2 0 0 1-2.2 2.2H5.3a2.2 2.2 0 0 1-2.2-2.2V8.7a2.2 2.2 0 0 1 2.2-2.2ZM16.4 13.2l4.5 2.8V8l-4.5 2.8" />)
export const Microfone = icone('Microfone', <><rect x="9" y="3.3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.8" /></>)
export const Local = icone('Local', <><path d="M12 20.8c4.4-4.2 6.7-7.6 6.7-10.8a6.7 6.7 0 0 0-13.4 0c0 3.2 2.3 6.6 6.7 10.8Z" /><circle cx="12" cy="10" r="2.1" /></>)
