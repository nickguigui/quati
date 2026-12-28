import { useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef } from 'react'
import { abaNova, abrirAba, chegarNaGrade, fecharGrade } from '../../acoes'
import { abas, fechar, type Aba } from '../../estado/abas'
import { useMovimento } from '../../estado/config'
import { aparar, maquina } from '../../estado/endereco'
import { fotos } from '../../estado/fotos'
import { useFrente } from '../../estado/frente'
import { avisos } from '../../estado/avisos'
import { usar } from '../../estado/loja'
import { useCamada, useFoco } from '../../estado/pilha'
import { aberto, alturaDasBarras, areaDaPagina, tela } from '../../estado/tela'
import { AbaAnonima, Fechar, Mais } from '../../marca/icones'
import { guardarLugares } from '../../movimento/lugares'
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

  // No primeiro quadro vão só os contornos. O que há dentro dos cartões entra em pedaços, enquanto a grade ainda aparece.
  const cheia = useDeferredValue(true, false)

  useLayoutEffect(() => {
    if (!pronta) return
    alvo.current?.querySelector('[data-atual]')?.scrollIntoView({ block: 'nearest' })
    // A página encolhe a partir do quadro seguinte: montar as duas coisas no mesmo dava um tranco.
    const quadro = requestAnimationFrame(chegarNaGrade)
    return () => cancelAnimationFrame(quadro)
  }, [pronta])

  const cartoes = useRef<HTMLUListElement>(null)
  const arrumar = useRef<(() => void) | null>(null)
  const tirar = useCallback((id: number, cartao: HTMLElement) => {
    arrumar.current = guardarLugares(cartoes.current!, cartao)
    fechar(id)
  }, [])
  useLayoutEffect(() => {
    arrumar.current?.()
    arrumar.current = null
  }, [lista])

  useEffect(() => {
    if (!lista.length) aberto.mudar({ grade: false })
  }, [lista.length])

  const aviso = usar(avisos, (a) => a.altura)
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
      data-glass-skip=""
      style={{
        visibility: coberta ? 'hidden' : 'visible',
        paddingTop: `calc(var(--m-cima) + ${barras.cima}px)`,
        paddingBottom: `calc(var(--m-fundo) + ${barras.baixo + aviso}px)`,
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
        <ul ref={cartoes} className="relative grid grid-cols-[repeat(auto-fill,minmax(min(152px,100%),1fr))] gap-3 pb-4 deitado:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {lista.map((aba) => (
            <Cartao key={aba.id} aba={aba} atual={aba.id === atual} formato={Math.min(1.35, Math.max(0.6, altura / largura))} cheio={cheia} aoFechar={tirar} />
          ))}
        </ul>
      </div>
    </m.div>
  )
}

/** Só se redesenha se a aba dele mudar: com trinta abas, redesenhar todas a cada toque engasga o celular. */
const Cartao = memo(function Cartao({ cheio, ...resto }: PropsDoCartao & { cheio: boolean }) {
  const { aba, atual, formato } = resto
  return (
    <li
      data-anonima={aba.anonima || undefined}
      data-atual={atual || undefined}
      // Fora da tela, o cartão só guarda o lugar dele. O tamanho é o de um cartão no celular.
      style={{ contentVisibility: 'auto', containIntrinsicSize: `auto 160px auto ${Math.round(160 * formato + 48)}px` }}
      className={`relative overflow-hidden rounded-item bg-superficie text-texto ${atual ? 'outline-3 outline-destaque' : ''}`}
    >
      {cheio ? (
        <Dentro {...resto} />
      ) : (
        <>
          <div data-cartao={aba.id} className="bg-campo" style={{ aspectRatio: 1 / formato }} />
          <div className="min-h-toque" />
        </>
      )}
    </li>
  )
})

type PropsDoCartao = { aba: Aba; atual: boolean; formato: number; aoFechar: (id: number, cartao: HTMLElement) => void }

function Dentro({ aba, atual, formato, aoFechar }: PropsDoCartao) {
  const t = useT()
  const foto = usar(fotos, (f) => f.de.get(aba.id))
  const titulo = aparar(aba.arquivo || aba.titulo || maquina(aba.url) || t('abas.sem_titulo'), 120)
  const dorme = !aba.nativa && aba.arquivo === null && !aba.carregando && !aba.caida
  const nome = [titulo, aba.anonima && t('anonima.marca'), dorme && t('abas.dormindo'), atual && t('abas.atual')].filter(Boolean).join('. ')
  return (
    <>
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
      <BotaoIcone nome={t('abas.fechar', { titulo })} className="absolute! top-0 right-0" onClick={(e) => aoFechar(aba.id, e.currentTarget.closest('li')!)}>
        <span className="grid size-8 place-items-center rounded-full bg-superficie shadow-marca">
          <Fechar />
        </span>
      </BotaoIcone>
    </>
  )
}
