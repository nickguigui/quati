import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useRef, useState } from 'react'
import { avisos } from '../estado/avisos'
import { config, mudarConfig, useMovimento } from '../estado/config'
import { useFrente } from '../estado/frente'
import { aplicarPacote, PACOTES, pacoteDe } from '../estado/funcoes'
import { funcoes } from '../estado/ligadas'
import { usar } from '../estado/loja'
import { useCamada, useFoco } from '../estado/pilha'
import { Botao } from '../pecas/Botao'
import { Opcoes } from '../pecas/Escolhas'
import { Folha } from '../pecas/Folha'
import { Previa, Rabo } from '../pecas/Pacotes'
import { useT } from '../textos'
import { Busca, Idiomas } from './Ajustes'

const PASSOS = ['idioma', 'busca', 'pacotes'] as const

export function PrimeiraVez() {
  const sim = usar(config, (c) => c.primeiraVez)
  return <AnimatePresence>{sim && <Passos />}</AnimatePresence>
}

/** Três passos, com tudo já escolhido. Pular leva ao próximo com o que está marcado. */
function Passos() {
  const t = useT()
  const presente = useIsPresent()
  const { move, entrar, sair } = useMovimento()
  const [n, setN] = useState(0)
  const aviso = usar(avisos, (a) => a.altura)
  const alvo = useRef<HTMLDivElement>(null)
  const passo = PASSOS[n]!
  const acabar = () => void mudarConfig({ primeiraVez: false })
  const seguir = () => (n < PASSOS.length - 1 ? setN(n + 1) : acabar())
  useFrente()
  useCamada(presente && n > 0, () => setN(n - 1), true)
  useCamada(presente && n === 0, acabar, true)
  useFoco(presente, alvo)
  return (
    <m.div ref={alvo} role="dialog" aria-modal aria-label={t(`primeira.${passo}`)} tabIndex={-1} inert={!presente} exit={{ opacity: 0, transition: sair }} className="fixed inset-0 z-45 outline-none">
      <Folha alta>
        <div className="flex size-full flex-col">
          <div className="rola min-h-0 flex-1 px-borda pt-5 pb-2">
            <p className="flex items-center gap-1 text-nota text-quieto">
              {PASSOS.map((p, i) => (
                <span key={p} aria-hidden className={`troca-cor h-2 w-7 rounded-full ${i <= n ? 'bg-destaque' : 'bg-campo'}`} />
              ))}
              <span className="ml-2">{t('primeira.passo', { n: n + 1, total: PASSOS.length })}</span>
            </p>
            <m.div key={passo} initial={{ opacity: 0, transform: `translateX(${move && n ? 32 : 0}px)` }} animate={{ opacity: 1, transform: 'translateX(0px)' }} transition={entrar}>
              <h1 className="mt-4 text-cabeca font-bold text-balance hyphens-auto">{t(`primeira.${passo}`)}</h1>
              <p className="mt-2 text-quieto">{t(`primeira.${passo}_nota`)}</p>
              <div className="-mx-3 mt-4">
                {passo === 'idioma' && <Idiomas />}
                {passo === 'busca' && <Busca />}
                {passo === 'pacotes' && <Pacotes />}
              </div>
            </m.div>
          </div>
          <footer className="flex flex-wrap justify-between gap-2 border-t border-risco px-borda pt-3" style={{ paddingBottom: `calc(var(--m-fundo) + ${12 + aviso}px)` }}>
            <Botao tipo="leve" className="-ml-2" onClick={seguir}>
              {t('primeira.pular')}
            </Botao>
            <Botao tipo="principal" className="grow" onClick={seguir}>
              {t(n === PASSOS.length - 1 ? 'primeira.comecar' : 'primeira.continuar')}
            </Botao>
          </footer>
        </div>
      </Folha>
    </m.div>
  )
}

function Pacotes() {
  const t = useT()
  const valor = pacoteDe(usar(funcoes, (f) => f.lista)) ?? 'simples'
  return (
    <Opcoes
      nome={t('funcoes.pacotes')}
      valor={valor}
      aoMudar={(p) => void aplicarPacote(p)}
      opcoes={PACOTES.map((p) => ({
        valor: p,
        nome: t(`pacote.${p}`),
        aoLado: <Rabo pacote={p} />,
        nota: (
          <>
            {t(`pacote.${p}_nota`)}
            <Previa pacote={p} />
          </>
        ),
      }))}
    />
  )
}
