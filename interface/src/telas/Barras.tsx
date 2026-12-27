import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { inicio, voltar } from '../acoes'
import { avancar, useAbaAtual, useAbaNaTela } from '../estado/abas'
import { useMovimento } from '../estado/config'
import { useModulo } from '../estado/funcoes'
import { indicador } from '../estado/indicador'
import { usar } from '../estado/loja'
import { aberto, tamanhoDasBarras, tela, umaLinha, type Tela } from '../estado/tela'
import * as I from '../marca/icones'
import { emQuadros, MOLAS } from '../movimento/molas'
import { BotaoIcone } from '../pecas/Botao'
import { SimboloDoMenu } from '../pecas/SimboloDoMenu'
import { useT } from '../textos'
import { Campo } from './Campo'

/**
 * Quem está em cada borda sai de `barra` e `organizacao`. Ao trocar, as barras de antes saem pela borda
 * delas e as novas entram pela sua. As páginas nem ficam sabendo: só `layout` muda.
 */
export function Barras() {
  const { barra, organizacao } = usar(tela, (e) => e)
  return (
    <>
      <AnimatePresence initial={false}>
        <Jogo key={`${barra} ${organizacao}`} barra={barra} organizacao={organizacao} />
      </AnimatePresence>
      <Beiradas />
    </>
  )
}

function Jogo({ barra, organizacao }: Pick<Tela, 'barra' | 'organizacao'>) {
  const { deitado, altura, largura } = usar(tela, (e) => e)
  const arranjo = { deitado, altura, barra, organizacao }
  const tamanho = tamanhoDasBarras(arranjo)
  const junta = umaLinha(arranjo)
  const enxuta = organizacao === 'enxuta'
  // Tudo em uma linha, na largura de um celular: quem digita fica com ela inteira.
  const curto = junta && largura < 480
  const doCampo = barra === 'baixo' ? 'baixo' : 'cima'
  // Na tela inicial, as peças flutuam sobre as faixas. Sobre um site, a barra é inteira.
  const solto = !useAbaNaTela()
  const capsula = `troca-cor flex rounded-full ${solto ? 'bg-superficie shadow-barra' : ''}`
  const linha = `mx-auto flex min-h-0 w-full flex-1 items-center ${solto ? 'gap-2 px-borda' : 'gap-1 px-2'}`
  // Uma sobre a outra, as duas linhas têm a mesma largura.
  const largo = junta || barra === 'dividida' ? 'max-w-barra' : 'max-w-leitura'
  const botoes = !junta && (
    <div className={`${linha} max-w-leitura justify-end`}>
      <Navegar className={`${enxuta ? '' : `${capsula} justify-around`} flex-1`} enxuta={enxuta} />
      <Lado capsula={capsula} />
    </div>
  )
  return (
    <>
      <Borda lado={doCampo} altura={tamanho[doCampo]} solto={solto} carga={<Carga />}>
        {/* O campo fica sempre no mesmo lugar da árvore: girar o aparelho não pode apagar o que se digita. */}
        <div className={`${linha} ${largo} ${curto ? 'has-[input:focus]:*:not-data-campo:hidden' : ''}`}>
          {junta && <Navegar className={capsula} enxuta={enxuta} />}
          <Campo solto={solto} enxuta={enxuta} curto={curto} />
          {junta && <Lado capsula={capsula} />}
        </div>
        {barra !== 'dividida' && botoes}
      </Borda>
      {barra === 'dividida' && botoes && (
        <Borda lado="baixo" altura={tamanho.baixo} solto={solto}>
          {botoes}
        </Borda>
      )}
    </>
  )
}

type PropsDaBorda = { lado: 'cima' | 'baixo'; altura: number; solto: boolean; carga?: ReactNode; children: ReactNode }

/** Uma barra presa na borda da tela. Entra e sai por ela, e desce até o fim: atrás do teclado e dos gestos também é barra. */
function Borda({ lado, altura, solto, carga, children }: PropsDaBorda) {
  const presente = useIsPresent()
  const escondida = usar(tela, (e) => e.escondida)
  // Sumir e voltar ao rolar usam a mola curta: a página só acerta o tamanho quando ela para.
  const rolando = usar(tela, (e) => e.escondida || e.recolhida)
  const { move, entrar, sair } = useMovimento()
  const alvo = useRef<HTMLDivElement>(null)
  useSubir(alvo, lado === 'baixo')
  const cima = lado === 'cima'
  const dentro = { opacity: 1, transform: 'translateY(0%)' }
  const fora = { opacity: move ? 1 : 0, transform: `translateY(${!move ? 0 : cima ? -100 : 100}%)` }
  return (
    <div ref={alvo} inert={!presente} data-barra={presente ? lado : undefined} className={`fixed inset-x-0 z-20 ${cima ? 'top-0' : 'bottom-0'}`}>
      <m.div
        initial={fora}
        animate={escondida ? fora : dentro}
        exit={{ ...fora, transition: sair }}
        transition={rolando ? sair : entrar}
        onAnimationComplete={() => presente && tela.mudar({ recolhida: tela.ler().escondida })}
        className={`relative pr-(--m-dir) pl-(--m-esq) ${cima ? 'pt-(--m-cima)' : 'pb-(--m-fundo)'} ${solto ? '' : 'bg-superficie'}`}
      >
        <div className="flex flex-col" style={{ height: altura }}>
          {children}
        </div>
        {!solto && (
          <div aria-hidden className={`absolute inset-x-0 flex ${cima ? 'bottom-0 items-end' : 'top-0 items-start'}`}>
            <div className="h-px flex-1 bg-contorno" />
            {carga}
          </div>
        )}
      </m.div>
    </div>
  )
}

/** O teclado muda a margem de uma vez só. A barra vai do lugar antigo ao novo com mola, junto com ele. */
function useSubir(alvo: RefObject<HTMLElement | null>, embaixo: boolean) {
  const fundo = usar(tela, ({ margens: { baixo, teclado } }) => Math.max(baixo, teclado))
  const { move } = useMovimento()
  const antes = useRef(fundo)
  useLayoutEffect(() => {
    const falta = fundo - antes.current
    antes.current = fundo
    if (falta && move && embaixo) alvo.current!.animate({ transform: [`translateY(${falta}px)`, 'translateY(0px)'] }, emQuadros(MOLAS.seca))
  }, [alvo, embaixo, fundo, move])
}

/**
 * O que o site não alcança: o recorte da câmera, o relógio e a faixa dos gestos. Sem isto, ali apareceria
 * o fundo do sistema. O lugar das barras também fica pintado até a página crescer sobre ele.
 */
function Beiradas() {
  const t = usar(tela, (e) => e)
  const barras = tamanhoDasBarras(t)
  if (!useAbaNaTela()) return null
  const vaga = `troca-cor inset-x-0 z-10 ${t.recolhida ? 'opacity-0' : ''}`
  return (
    <div aria-hidden className="pointer-events-none *:fixed *:bg-superficie">
      <div className="inset-y-0 left-0 z-10 w-(--m-esq)" />
      <div className="inset-y-0 right-0 z-10 w-(--m-dir)" />
      <div className="inset-x-0 bottom-0 z-10 h-(--m-fundo)" />
      <div className={`${vaga} top-(--m-cima)`} style={{ height: barras.cima }} />
      <div className={`${vaga} bottom-(--m-fundo)`} style={{ height: barras.baixo }} />
      {/* Por cima da barra: ela some por trás do relógio e dos gestos. */}
      <div className="inset-x-0 top-0 z-21 h-(--m-cima)" />
      <div className="inset-x-0 bottom-0 z-21 h-(--m-baixo)" />
    </div>
  )
}

/** Da tela inicial, Avançar leva de volta à página. */
export function usePodeAvancar() {
  const aba = useAbaNaTela()
  const guardada = useAbaAtual()
  return aba ? aba.podeAvancar : !!guardada
}

/** A enxuta só traz o Voltar, e só quando há de onde voltar. Os outros vão para o menu. */
function Navegar({ enxuta, className }: { enxuta: boolean; className: string }) {
  const t = useT()
  const aba = useAbaNaTela()
  const podeAvancar = usePodeAvancar()
  if (enxuta && !aba) return null
  return (
    <nav className={className}>
      <BotaoIcone nome={t('barra.voltar')} aria-disabled={!aba} onClick={() => aba && void voltar()}>
        <I.Voltar />
      </BotaoIcone>
      {!enxuta && (
        <>
          <BotaoIcone nome={t('barra.avancar')} aria-disabled={!podeAvancar} onClick={() => podeAvancar && avancar()}>
            <I.Avancar />
          </BotaoIcone>
          <BotaoIcone nome={t('barra.inicio')} aria-disabled={!aba} onClick={() => aba && inicio()}>
            <I.Inicio />
          </BotaoIcone>
        </>
      )}
    </nav>
  )
}

function Lado({ capsula }: { capsula: string }) {
  const BotaoDeAbas = useModulo('abas')?.NaBarra
  return (
    <>
      {BotaoDeAbas && (
        <div className={capsula}>
          <BotaoDeAbas />
        </div>
      )}
      <div className={`${capsula} relative`}>
        <BotaoDoMenu />
        <Anel />
      </div>
    </>
  )
}

function BotaoDoMenu() {
  const t = useT()
  const menu = usar(aberto, (a) => a.menu)
  return (
    <BotaoIcone nome={t('barra.menu')} data-abre-menu={useIsPresent() || undefined} aria-haspopup="menu" aria-expanded={menu} onClick={() => aberto.mudar({ menu: !menu })}>
      <SimboloDoMenu aberto={menu} />
    </BotaoIcone>
  )
}

/** Em volta do botão do menu, quanto falta dos downloads. */
function Anel() {
  const quanto = usar(indicador, (i) => i.baixando)
  if (quanto === null) return null
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="pointer-events-none absolute inset-0 -rotate-90 text-destaque" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
      <circle cx="24" cy="24" r="21" className="opacity-25" />
      <circle cx="24" cy="24" r="21" pathLength={100} strokeDasharray={`${Math.max(4, quanto * 100)} 100`} />
    </svg>
  )
}

/** Os anéis do rabo entram pela esquerda conforme a página chega. */
function Carga() {
  const aba = useAbaNaTela()
  const { move, entrar, sair } = useMovimento()
  if (!aba) return null
  return (
    <div className="absolute inset-x-0 h-[5px] overflow-hidden">
      <m.div
        key={aba.id}
        className="aneis size-full rounded-r-full"
        initial={{ transform: 'translateX(-100%)', opacity: 0 }}
        animate={aba.carregando ? { transform: `translateX(${(Math.max(0.08, aba.progresso) - 1) * 100}%)`, opacity: 1 } : { transform: 'translateX(0%)', opacity: 0 }}
        transition={move ? entrar : { ...sair, transform: { duration: 0 } }}
      />
    </div>
  )
}

