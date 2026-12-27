import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { abas, useAnonimo } from '../estado/abas'
import { config, useMovimento } from '../estado/config'
import { useModulo } from '../estado/funcoes'
import { usar } from '../estado/loja'
import { Faixas } from '../marca/Faixas'
import { AbaAnonima } from '../marca/icones'
import { Marca } from '../marca/Marca'
import { voo } from '../movimento/voo'
import { useFaixas } from '../pecas/Folha'
import { useT } from '../textos'

/** Fica atrás de tudo enquanto a página cresce por cima, e só então sai. */
export function Inicio() {
  const noInicio = usar(abas, (e) => e.vista === 'inicio')
  const nasceuDaqui = usar(voo, (v) => !!v.voo?.doInicio && v.voo.subindo)
  return <AnimatePresence initial={false}>{(noInicio || nasceuDaqui) && <Fundo />}</AnimatePresence>
}

function Fundo() {
  const anonimo = useAnonimo()
  const modo = usar(config, (c) => c.modo)
  const Player = useModulo('player_html')?.Inicio
  const { move, entrar, sair } = useMovimento()
  return (
    <m.main
      className="fixed inset-0 z-0 overflow-hidden"
      initial={{ opacity: 0, transform: `scale(${move ? 0.96 : 1})` }}
      animate={{ opacity: 1, transform: 'scale(1)' }}
      exit={{ opacity: 0, transition: sair }}
      transition={entrar}
    >
      {anonimo ? <Anonimo /> : modo === 'player' && Player ? <Player /> : <Comum />}
    </m.main>
  )
}

function Comum() {
  const { deitado, margens, barras, faixas } = useFaixas()
  return (
    <Faixas {...faixas}>
      {/* Deitado, o nome fica no pé da tela, onde pode haver uma barra. */}
      <h1 style={{ paddingBottom: deitado && barras.baixo ? barras.baixo + margens.baixo : 0 }}>
        <Marca />
      </h1>
    </Faixas>
  )
}

function Anonimo() {
  const t = useT()
  return (
    <div className="grid size-full place-items-center bg-fundo px-8 text-texto">
      <div className="max-w-[34ch]">
        <AbaAnonima className="size-12 text-destaque" />
        <h1 className="mt-4 text-cabeca font-bold">{t('anonima.titulo')}</h1>
        <p className="mt-2 text-quieto">{t('anonima.explica')}</p>
      </div>
    </div>
  )
}
