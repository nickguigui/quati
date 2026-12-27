import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { avisos, tirarAviso, type Aviso as TipoAviso } from '../estado/avisos'
import { useMovimento } from '../estado/config'
import { aparar } from '../estado/endereco'
import { usePeca } from '../estado/frente'
import { usar } from '../estado/loja'
import { useTemJanela } from '../estado/pilha'
import { tamanhoDasBarras, tela } from '../estado/tela'
import { Fechar } from '../marca/icones'
import { BotaoIcone } from '../pecas/Botao'
import { useT } from '../textos'

const TEMPO = 6000
/** Com um botão, a pessoa precisa de tempo para decidir. */
const TEMPO_COM_BOTAO = 10_000

export function Aviso() {
  const atual = usar(avisos, (a) => a.atual)
  // A região existe sempre: o leitor de tela só fala o que muda dentro dela.
  return (
    <div role="status" data-glass-skip="">
      <AnimatePresence>{atual && <Tira key={atual.id} aviso={atual} />}</AnimatePresence>
    </div>
  )
}

function Tira({ aviso }: { aviso: TipoAviso }) {
  const t = useT()
  const { move, entrar, sair } = useMovimento()
  const medidas = usar(tela, (e) => e)
  const presente = useIsPresent()
  // Uma janela cobre as barras, e o aviso desce para o lugar delas. O menu nasce no mesmo canto e passa na frente.
  const janela = useTemJanela()
  const caixa = useRef<HTMLDivElement>(null)
  usePeca(caixa, `${aviso.id} ${janela}`)
  useLayoutEffect(() => {
    if (!presente) return
    avisos.mudar({ altura: caixa.current!.offsetHeight })
    return () => avisos.mudar({ altura: 0 })
  }, [aviso, medidas, presente])
  useEffect(() => {
    if (aviso.fica) return
    const relogio = setTimeout(() => tirarAviso(aviso.id), aviso.acao ? TEMPO_COM_BOTAO : TEMPO)
    return () => clearTimeout(relogio)
  }, [aviso])

  const dados = aviso.dados && Object.fromEntries(Object.entries(aviso.dados).map(([c, v]) => [c, typeof v === 'string' ? aparar(v, 80) : v]))
  const fora = { opacity: 0, transform: `translateY(${move ? 24 : 0}px)` }
  return (
    // Quem é medido é a caixa parada, e não a peça que se move dentro dela.
    <div
      ref={caixa}
      className={`pointer-events-none fixed right-[calc(var(--m-dir)+8px)] left-[calc(var(--m-esq)+8px)] mx-auto max-w-[520px] py-2 ${janela ? 'z-60' : 'z-25'}`}
      style={{ bottom: `calc(var(--m-fundo) + ${janela ? 0 : tamanhoDasBarras(medidas).baixo}px)` }}
    >
      <m.div
        initial={fora}
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        exit={{ ...fora, transition: sair }}
        transition={entrar}
        className="pointer-events-auto flex items-center gap-1 rounded-painel bg-texto py-1 pr-1 pl-5 text-superficie"
      >
        <p className="min-w-0 flex-1 py-2.5 text-botao [overflow-wrap:anywhere]">{t(aviso.chave, dados)}</p>
        {aviso.acao && (
          <button
            type="button"
            className="aperta min-h-toque shrink-0 rounded-full px-3.5 text-botao font-bold underline underline-offset-4 focus-visible:outline-superficie"
            onClick={() => {
              tirarAviso(aviso.id)
              aviso.acao!.aoTocar()
            }}
          >
            {t(aviso.acao.chave)}
          </button>
        )}
        <BotaoIcone nome={t('geral.fechar')} className="focus-visible:outline-superficie" onClick={() => tirarAviso(aviso.id)}>
          <Fechar />
        </BotaoIcone>
      </m.div>
    </div>
  )
}
