import { AnimatePresence, domAnimation, LazyMotion } from 'motion/react'
import type { ReactNode } from 'react'
import { useAnonimo } from './estado/abas'
import { Frente } from './estado/frente'
import { useModulos } from './estado/funcoes'
import { usar } from './estado/loja'
import { useTemJanela } from './estado/pilha'
import { aberto } from './estado/tela'
import { Destaque } from './pecas/Destaque'
import { Ajustes } from './telas/Ajustes'
import { Aviso } from './telas/Aviso'
import { Barras } from './telas/Barras'
import { Funcoes } from './telas/Funcoes'
import { Inicio } from './telas/Inicio'
import { Menu } from './telas/Menu'
import { MotorAntigo } from './telas/MotorAntigo'
import { FotoParada, PaginaComDefeito, Voo } from './telas/Pagina'
import { Pedido } from './telas/Pedido'
import { PrimeiraVez } from './telas/PrimeiraVez'

export function App() {
  const modulos = useModulos()
  return (
    <LazyMotion features={domAnimation} strict>
      <Destaque />
      <Atras>
        <Inicio />
        <PaginaComDefeito />
        <FotoParada />
        {modulos.map(({ id, NaPagina }) => NaPagina && <NaPagina key={id} />)}
        <Voo />
        <Barras />
        <Menu />
      </Atras>
      <Telas />
      <PrimeiraVez />
      <MotorAntigo />
      <Pedido />
      <Aviso />
      <Frente />
    </LazyMotion>
  )
}

/**
 * Com uma janela aberta, o que está atrás dela não recebe toque, foco nem leitor de tela.
 * A altura é para o vidro: ele não fotografa o que não tem tamanho.
 */
function Atras({ children }: { children: ReactNode }) {
  return (
    <div className="h-full" inert={useTemJanela()} data-anonima={useAnonimo() || undefined}>
      {children}
    </div>
  )
}

function Telas() {
  const qual = usar(aberto, (a) => a.tela)
  const modulos = useModulos()
  const Tela = qual === 'funcoes' ? Funcoes : qual === 'ajustes' ? Ajustes : modulos.find((m) => m.id === qual)?.Tela
  return <AnimatePresence>{Tela && <Tela key={qual} />}</AnimatePresence>
}
