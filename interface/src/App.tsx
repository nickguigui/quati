import { AnimatePresence, domMax, LazyMotion } from 'motion/react'
import { useAnonimo } from './estado/abas'
import { Frente } from './estado/frente'
import { useModulos } from './estado/funcoes'
import { usar } from './estado/loja'
import { useTemJanela } from './estado/pilha'
import { aberto } from './estado/tela'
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
  const janela = useTemJanela()
  const anonimo = useAnonimo()
  const modulos = useModulos()
  return (
    <LazyMotion features={domMax} strict>
      {/* Com uma janela aberta, o que está atrás dela não recebe toque, foco nem leitor de tela. */}
      <div inert={janela} data-anonima={anonimo || undefined}>
        <Inicio />
        <PaginaComDefeito />
        <FotoParada />
        {modulos.map(({ id, NaPagina }) => NaPagina && <NaPagina key={id} />)}
        <Voo />
        <Barras />
        <Menu />
      </div>
      <Telas />
      <PrimeiraVez />
      <MotorAntigo />
      <Pedido />
      <Aviso />
      <Frente />
    </LazyMotion>
  )
}

function Telas() {
  const qual = usar(aberto, (a) => a.tela)
  const modulos = useModulos()
  const Tela = qual === 'funcoes' ? Funcoes : qual === 'ajustes' ? Ajustes : modulos.find((m) => m.id === qual)?.Tela
  return <AnimatePresence>{Tela && <Tela key={qual} />}</AnimatePresence>
}
