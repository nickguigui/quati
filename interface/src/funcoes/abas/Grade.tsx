import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { abaNova, abrirAba, chegarNaGrade, fecharGrade } from '../../acoes'
import { abas, fechar, type Aba } from '../../estado/abas'
import { useMovimento } from '../../estado/config'
import { aparar, maquina } from '../../estado/endereco'
import { fotos } from '../../estado/fotos'
import { useFrente } from '../../estado/frente'
import { usar } from '../../estado/loja'
import { useCamada, useFoco } from '../../estado/pilha'
import { aberto, alturaDasBarras, areaDaPagina, tela } from '../../estado/tela'
import { AbaAnonima, Fechar, Mais } from '../../marca/icones'
import { Botao, BotaoIcone } from '../../pecas/Botao'
import { IconeDoSite } from '../../pecas/Lista'
import { useT } from '../../textos'

export function Grade() {
  const t = useT()
  const presente = useIsPresent()
  const pronta = useFrente()
  const { lista, atual, vista } = usar(abas, (e) => e)
  const medidas = usar(tela, (e) => e)
  const { move, entrar, sair } = useMovimento()
  const alvo = useRef<HTMLDivElement>(null)
  useCamada(presente, fecharGrade)
  useFoco(presente, alvo)

  useLayoutEffect(() => {
    if (!pronta) return
    alvo.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    chegarNaGrade()
  }, [pronta])

  useEffect(() => {
    if (!lista.length) aberto.mudar({ grade: false })
  }, [lista.length])

  const barras = alturaDasBarras(medidas)
  const { largura, altura } = areaDaPagina(medidas)
  // A página já chegou no lugar dela: a grade some de uma vez, para não aparecer através da foto.
  const coberta = !presente && move && vista === 'pagina'
  return (
    <m.div
      ref={alvo}
      role="region"
      aria-label={t('abas.titulo', { n: lista.length })}
      tabIndex={-1}
      inert={!presente}
      initial={{ opacity: 0 }}
      animate={{ opacity: pronta ? 1 : 0 }}
      exit={{ opacity: 0, transition: sair }}
      transition={entrar}
      style={{
        visibility: coberta ? 'hidden' : 'visible',
        paddingTop: `calc(var(--m-cima) + ${barras.cima}px)`,
        paddingBottom: `calc(var(--m-fundo) + ${barras.baixo}px)`,
        // Rola até a aba da vez sem deixá-la atrás das barras.
        scrollPadding: `calc(var(--m-cima) + ${barras.cima + 64}px) 0 calc(var(--m-fundo) + ${barras.baixo + 16}px)`,
      }}
      className="rola fixed inset-0 z-8 bg-fundo text-texto outline-none"
    >
      <div className="mx-auto w-full max-w-barra pr-[calc(var(--m-dir)+16px)] pl-[calc(var(--m-esq)+16px)]">
        <div className="flex min-h-14 items-center justify-between gap-3 py-2">
          <h1 className="text-titulo font-semibold">{t('abas.titulo', { n: lista.length })}</h1>
          <Botao className="bg-superficie" onClick={() => abaNova()}>
            <Mais />
            {t('abas.nova')}
          </Botao>
        </div>
        <m.ul layoutScroll className="grid grid-cols-[repeat(auto-fill,minmax(min(152px,100%),1fr))] gap-3 pb-4 deitado:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          <AnimatePresence mode="popLayout" initial={false}>
            {lista.map((aba) => (
              <Cartao key={aba.id} aba={aba} atual={aba.id === atual} formato={Math.min(1.35, Math.max(0.6, altura / largura))} />
            ))}
          </AnimatePresence>
        </m.ul>
      </div>
    </m.div>
  )
}

function Cartao({ aba, atual, formato, ref }: { aba: Aba; atual: boolean; formato: number; ref?: React.Ref<HTMLLIElement> }) {
  const t = useT()
  const { move, entrar, sair } = useMovimento()
  const foto = usar(fotos, (f) => f.de.get(aba.id))
  const titulo = aparar(aba.arquivo || aba.titulo || maquina(aba.url) || t('abas.sem_titulo'), 120)
  const dorme = !aba.nativa && aba.arquivo === null && !aba.carregando && !aba.caida
  const nome = [titulo, aba.anonima && t('anonima.marca'), dorme && t('abas.dormindo'), atual && t('abas.atual')].filter(Boolean).join('. ')
  return (
    <m.li
      ref={ref}
      layout={move ? 'position' : false}
      exit={{ opacity: 0, scale: move ? 0.8 : 1, transition: sair }}
      transition={entrar}
      data-anonima={aba.anonima || undefined}
      className={`relative overflow-hidden rounded-item bg-superficie text-texto ${atual ? 'outline-3 outline-destaque' : ''}`}
    >
      <button type="button" aria-label={nome} aria-current={atual || undefined} onClick={() => abrirAba(aba.id)} className="aperta-pouco foco-dentro block w-full rounded-item text-left">
        <span data-cartao={aba.id} className="block overflow-hidden rounded-t-item bg-campo" style={{ aspectRatio: 1 / formato }}>
          {foto ? (
            <img alt="" src={foto} decoding="async" className="size-full object-cover object-left-top" />
          ) : (
            <span className="flex size-full flex-col items-center justify-center gap-2 px-3 text-center text-nota text-quieto">
              <IconeDoSite url={aba.url} icone={aba.icone} className="size-12 bg-superficie text-titulo" />
              <bdi className="line-clamp-2 [overflow-wrap:anywhere]">{dorme ? t('abas.dormindo') : aba.arquivo === null && maquina(aba.url)}</bdi>
            </span>
          )}
        </span>
        <span className="flex min-h-toque items-center gap-2 px-3">
          {aba.anonima ? <AbaAnonima className="shrink-0" /> : <IconeDoSite url={aba.url} icone={aba.icone} className="size-6 text-nota" />}
          <bdi className="min-w-0 flex-1 truncate text-nota font-semibold">{titulo}</bdi>
        </span>
      </button>
      {/* Fica sobre a foto: o fundo próprio garante que dá para ver. */}
      <BotaoIcone nome={t('abas.fechar', { titulo })} className="absolute! top-0 right-0" onClick={() => fechar(aba.id)}>
        <span className="grid size-8 place-items-center rounded-full bg-superficie shadow-marca">
          <Fechar />
        </span>
      </BotaoIcone>
    </m.li>
  )
}
