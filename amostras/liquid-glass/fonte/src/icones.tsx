import type { ReactNode } from 'react'
import { raboDoLogo } from './rabo'

const Icone = ({ children }: { children: ReactNode }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)

export const Voltar = () => <Icone><path d="M20 12H4.5M11 5l-7 7 7 7" /></Icone>
export const Avancar = () => <Icone><path d="M4 12h15.5M13 5l7 7-7 7" /></Icone>
export const Inicio = () => <Icone><path d="M4 11.5 12 4l8 7.5M6.5 10v10h11V10" /></Icone>
export const Lupa = () => <Icone><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20.5 20.5-5-5" /></Icone>
export const Mais = () => <Icone><path d="M12 4.5v15M4.5 12h15" /></Icone>
export const Fechar = () => <Icone><path d="m6 6 12 12M18 6 6 18" /></Icone>
export const Recarregar = () => <Icone><path d="M20 5v5h-5" /><path d="M19.5 10A8 8 0 1 0 20 14" /></Icone>
export const Lua = () => <Icone><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" /></Icone>
export const Copiar = () => <Icone><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5" /><path d="M15.5 8.5V6.5A2.5 2.5 0 0 0 13 4H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2" /></Icone>
/** Uma cápsula lisa, sem brilho. */
export const Simples = () => <Icone><rect x="3" y="7.5" width="18" height="9" rx="4.5" /></Icone>
export const Certo = () => <Icone><path d="m5 12.5 4.5 4.5L19 7.5" /></Icone>
export const Ajustes = () => <Icone><path d="M3.5 8h7M17 8h3.5M3.5 16H7M13.5 16h7" /><circle cx="13.75" cy="8" r="2.9" /><circle cx="10.25" cy="16" r="2.9" /></Icone>
/** Três anéis que afinam, como o rabo. */
export const Menu = () => <Icone><path d="M4 6.5h16M4 12h11.5M4 17.5h7" /></Icone>

const RABO = raboDoLogo([[37, 43], [58, 104], [142, 84], [216, 74]], 17, 8, 13)

/** O nome: o Q é o logo, e a cauda do Q é o rabo com anéis, que passa por baixo de "uati". */
export function Marca() {
  return (
    <span className="marca" role="img" aria-label="Quati">
      <svg aria-hidden viewBox="0 0 222 96">
        <circle cx="31" cy="35" r="22" fill="none" stroke="currentColor" strokeWidth="14" />
        {RABO.map((d, i) => (
          <path key={i} d={d} className={(RABO.length - 1 - i) % 2 ? 'anel-claro' : 'anel-escuro'} />
        ))}
      </svg>
      <span aria-hidden>uati</span>
    </span>
  )
}
