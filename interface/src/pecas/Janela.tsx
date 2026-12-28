// Telas inteiras e diálogos. As duas prendem o foco: o resto da tela fica `inert` em `App.tsx`.

import { useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useDeferredValue, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { avisos } from '../estado/avisos'
import { useMovimento } from '../estado/config'
import { useFrente } from '../estado/frente'
import { usar } from '../estado/loja'
import { useCamada, useFoco } from '../estado/pilha'
import { ultimoToque } from '../estado/tela'
import { Voltar } from '../marca/icones'
import { useT } from '../textos'
import { usePainelDeVidro } from '../vidro/encaixe'
import { BotaoIcone } from './Botao'

/**
 * Ao fechar, o foco volta a quem abriu a janela. O item do menu que a abriu já sumiu, e o foco ficaria perdido no
 * começo da página: ele vai para o botão do menu. Vem depois do `useFoco`, que tenta primeiro. A pergunta de um site
 * não veio do menu: quem estava lendo a página ficaria com o foco na barra, e ela não sairia mais da frente.
 */
function useVoltaAoMenu(aberta: boolean, alvo: RefObject<HTMLElement | null>, doMenu: boolean) {
  useEffect(() => {
    if (!aberta || !doMenu) return
    const el = alvo.current
    return () =>
      queueMicrotask(() => {
        const perdido = () => {
          const agora = document.activeElement
          return !agora || agora === document.body || !!el?.contains(agora)
        }
        // Com um site aberto, o botão de vidro está guardado e não aceita o foco. O próximo é o da barra à vista.
        for (const botao of document.querySelectorAll<HTMLElement>('[data-abre-menu]')) if (perdido()) botao.focus({ preventScroll: true })
      })
  }, [aberta, alvo, doMenu])
}

function useJanela(aoFechar: () => void, doMenu = true) {
  const alvo = useRef<HTMLDivElement>(null)
  const presente = useIsPresent()
  const pronta = useFrente()
  const atras = useCamada(presente, aoFechar, true)
  useFoco(presente, alvo)
  useVoltaAoMenu(presente, alvo, doMenu)
  const movimento = useMovimento()
  const aviso = usar(avisos, (a) => a.altura)
  return { alvo, aviso, pronta, parada: atras || !presente, ...movimento }
}

const NO_VIDRO = 'inset-x-0 top-[calc(var(--m-cima)+8px)] bottom-[calc(var(--m-fundo)+8px)] mx-auto w-[calc(100%-16px-var(--m-esq)-var(--m-dir))] max-w-[576px] rounded-painel'

type PropsDaTela = { titulo: string; aoVoltar: () => void; acao?: ReactNode; emVidro?: boolean; children: ReactNode }

/** Ocupa tudo e nasce de onde foi o toque. `emVidro`: sobre a tela inicial de vidro, é um painel dele, com o conteúdo em uma placa lisa. */
export function TelaInteira({ titulo, aoVoltar, acao, emVidro = false, children }: PropsDaTela) {
  const t = useT()
  const pecas = usePainelDeVidro(emVidro)
  const { alvo, aviso, pronta, parada, move, entrar, sair } = useJanela(aoVoltar)
  // A moldura responde ao toque no primeiro quadro. O conteúdo entra em pedaços, enquanto ela ainda aparece.
  const cheia = useDeferredValue(true, false)
  const [transformOrigin] = useState(() => `${ultimoToque.x}px ${ultimoToque.y}px`)
  const fora = { opacity: 0, transform: `scale(${move ? 0.88 : 1})` }
  return (
    <m.div
      ref={alvo}
      data-glass-skip=""
      role="dialog"
      aria-modal
      aria-label={titulo}
      tabIndex={-1}
      inert={parada}
      style={{ transformOrigin, paddingBottom: aviso && `calc(var(--m-fundo) + ${aviso}px)` }}
      initial={fora}
      animate={pronta ? { opacity: 1, transform: 'scale(1)' } : fora}
      exit={{ ...fora, transition: sair }}
      transition={entrar}
      className={`fixed z-40 flex flex-col text-texto outline-none ${pecas ? NO_VIDRO : 'inset-0 bg-superficie pt-(--m-cima) pr-(--m-dir) pl-(--m-esq)'}`}
    >
      {pecas && <pecas.Fundo />}
      <header className="relative mx-auto flex w-full max-w-leitura items-center gap-1 px-1 pt-1">
        <BotaoIcone nome={t('geral.voltar')} onClick={aoVoltar}>
          <Voltar />
        </BotaoIcone>
        <h1 className="min-w-0 flex-1 truncate text-titulo font-semibold">{titulo}</h1>
        {acao}
      </header>
      <div className={`rola relative min-h-0 flex-1 ${pecas ? 'mx-2 mb-2 rounded-[20px] bg-superficie' : ''}`}>
        <div className={`mx-auto w-full max-w-leitura pt-1 ${pecas ? 'pb-6' : 'pb-[calc(var(--m-fundo)+24px)]'}`}>{cheia && children}</div>
      </div>
    </m.div>
  )
}

type PropsDoDialogo = { titulo: ReactNode; aoFechar: () => void; children?: ReactNode; botoes: ReactNode; urgente?: boolean }

export function Dialogo({ titulo, aoFechar, children, botoes, urgente }: PropsDoDialogo) {
  const id = useId()
  const { alvo, aviso, pronta, parada, move, entrar, sair } = useJanela(aoFechar, !urgente)
  const fora = { opacity: 0, transform: `scale(${move ? 0.86 : 1})` }
  // Fora da tela que o abriu: ela fica `inert`, e o diálogo não pode ficar junto.
  return createPortal(
    <div data-glass-skip="" className="fixed inset-0 z-50 flex items-center justify-center pt-[calc(var(--m-cima)+12px)] pr-[calc(var(--m-dir)+16px)] pb-[calc(var(--m-fundo)+12px)] pl-[calc(var(--m-esq)+16px)]">
      <m.div aria-hidden className="absolute inset-0 bg-veu" initial={{ opacity: 0 }} animate={{ opacity: pronta ? 1 : 0 }} exit={{ opacity: 0 }} transition={sair} onClick={aoFechar} />
      <m.div
        ref={alvo}
        role={urgente ? 'alertdialog' : 'dialog'}
        aria-modal
        aria-labelledby={id}
        tabIndex={-1}
        inert={parada}
        // Fica no meio: o que perde embaixo para o aviso, perde em cima também.
        style={{ maxHeight: `calc(100% - ${2 * aviso}px)` }}
        initial={fora}
        animate={pronta ? { opacity: 1, transform: 'scale(1)' } : fora}
        exit={{ ...fora, transition: sair }}
        transition={entrar}
        className="relative flex w-full max-w-[400px] flex-col rounded-painel bg-superficie p-2 text-texto shadow-barra outline-none"
      >
        <div className="rola min-h-0 px-3.5 pt-3 pb-2">
          <h2 id={id} className="text-titulo font-semibold">
            {titulo}
          </h2>
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-2 p-2">{botoes}</div>
      </m.div>
    </div>,
    document.body,
  )
}
