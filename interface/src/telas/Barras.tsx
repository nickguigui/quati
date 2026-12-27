import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { inicio, voltar } from '../acoes'
import { avancar, useAbaAtual, useAbaNaTela } from '../estado/abas'
import { config, useMovimento } from '../estado/config'
import { useModulo } from '../estado/funcoes'
import { indicador } from '../estado/indicador'
import { usar } from '../estado/loja'
import { aberto, abertura, alturaDasBarras, tamanhoDasBarras, tela, umaLinha, type Tela } from '../estado/tela'
import * as I from '../marca/icones'
import { useDeslizar } from '../movimento/deslizar'
import { BotaoIcone } from '../pecas/Botao'
import { SimboloDoMenu } from '../pecas/SimboloDoMenu'
import { useT } from '../textos'
import { ConjuntoDeVidro, usePecas, useVidroAVista } from '../vidro/encaixe'
import { Campo } from './Campo'
import { Itens } from './Menu'

/**
 * Quem está em cada borda sai de `barra` e `organizacao`. Ao trocar, as barras de antes saem pela borda
 * delas e as novas entram pela sua. As páginas nem ficam sabendo: só `layout` muda.
 */
export function Barras() {
  const { barra, organizacao } = usar(tela, (e) => e)
  const vidro = useVidroAVista()
  // De volta à tela inicial com a barra dos sites ainda fora: ela sai de cena sem ter dito que voltou.
  const recolhida = usar(tela, (e) => e.recolhida && !e.escondida)
  useLayoutEffect(() => {
    if (vidro && recolhida) tela.mudar({ recolhida: false })
  }, [vidro, recolhida])
  const jogo = (
    <AnimatePresence initial={false}>
      <Jogo key={`${barra} ${organizacao}`} barra={barra} organizacao={organizacao} />
    </AnimatePresence>
  )
  return (
    <>
      {!vidro && jogo}
      <ConjuntoDeVidro>{jogo}</ConjuntoDeVidro>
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
  const aba = useAbaNaTela()
  const pecas = usePecas()
  const solto = !!pecas || !aba
  // No vidro, quem tem fundo e sombra é a peça.
  const capsula = pecas ? 'flex' : `troca-cor flex rounded-full ${solto ? 'bg-superficie shadow-barra' : ''}`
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
  // O vidro chega por cima desta barra, e não pode mostrar ela atrás dele.
  const simples = !usePecas()
  // Quem sai da frente ao rolar é a barra dos sites, e ela é sempre simples.
  const escondida = usar(tela, (e) => simples && e.escondida)
  // Sumir e voltar ao rolar usam a mola curta: a página só acerta o tamanho quando ela para.
  const rolando = usar(tela, (e) => simples && (e.escondida || e.recolhida))
  // Na primeira abertura, ela só aparece no passo em que a pessoa escolhe onde ela fica, e passa na frente dele.
  const primeira = usar(config, (c) => c.primeiraVez)
  const escolhendo = usar(abertura, (a) => a.escolheBarra)
  const longe = escondida || (primeira && !escolhendo)
  const { move, entrar, sair } = useMovimento()
  const alvo = useRef<HTMLDivElement>(null)
  // O teclado muda a margem de uma vez só: a barra sobe junto com ele.
  useDeslizar(alvo, usar(tela, ({ margens: { baixo, teclado } }) => (lado === 'baixo' ? Math.max(baixo, teclado) : 0)))
  const cima = lado === 'cima'
  const dentro = { opacity: 1, transform: 'translateY(0%)' }
  // Solta, ela leva a sombra junto, que passa da borda dela.
  const longa = solto ? 150 : 100
  const fora = { opacity: move ? 1 : 0, transform: `translateY(${!move ? 0 : cima ? -longa : longa}%)` }
  return (
    <div ref={alvo} inert={!presente} data-barra={presente ? lado : undefined} data-glass-skip={simples ? '' : undefined} className={`fixed inset-x-0 ${primeira || escolhendo ? 'z-46' : 'z-20'} ${cima ? 'top-0' : 'bottom-0'}`}>
      <m.div
        initial={fora}
        animate={longe ? fora : dentro}
        exit={{ ...fora, transition: sair }}
        transition={rolando ? sair : entrar}
        onAnimationComplete={() => presente && simples && tela.mudar({ recolhida: tela.ler().escondida })}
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

/**
 * O que o site não alcança: o recorte da câmera, o relógio e a faixa dos gestos. Sem isto, ali apareceria
 * o fundo do sistema. O lugar das barras também é pintado, para quando elas trocam de lado.
 */
function Beiradas() {
  const t = usar(tela, (e) => e)
  const barras = alturaDasBarras(t)
  if (!useAbaNaTela()) return null
  return (
    <div aria-hidden className="pointer-events-none *:fixed *:bg-superficie">
      <div className="inset-y-0 left-0 z-10 w-(--m-esq)" />
      <div className="inset-y-0 right-0 z-10 w-(--m-dir)" />
      <div className="inset-x-0 bottom-0 z-10 h-(--m-fundo)" />
      <div className="inset-x-0 top-(--m-cima) z-10" style={{ height: barras.cima }} />
      <div className="inset-x-0 bottom-(--m-fundo) z-10" style={{ height: barras.baixo }} />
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
  const naTela = useAbaNaTela()
  const aba = usePecas() ? undefined : naTela
  const podeAvancar = usePodeAvancar()
  if (enxuta && !aba) return null
  return (
    <Capsula role="navigation" className={className}>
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
    </Capsula>
  )
}

function Lado({ capsula }: { capsula: string }) {
  const t = useT()
  const pecas = usePecas()
  const BotaoDeAbas = useModulo('abas')?.NaBarra
  return (
    <>
      {BotaoDeAbas && (
        <Capsula className={capsula}>
          <BotaoDeAbas />
        </Capsula>
      )}
      <div className={`${pecas ? '' : capsula} relative`}>
        {pecas ? (
          <pecas.Menu nome={t('barra.menu')}>{(lugar) => <Itens {...lugar} />}</pecas.Menu>
        ) : (
          <BotaoDoMenu />
        )}
        <Anel />
      </div>
    </>
  )
}

/** De vidro na tela inicial, e lisa no resto. */
function Capsula({ role, className, children }: { role?: 'navigation'; className: string; children: ReactNode }) {
  const pecas = usePecas()
  if (pecas)
    return (
      <pecas.Capsula role={role} className={className}>
        {children}
      </pecas.Capsula>
    )
  const Caixa = role ? 'nav' : 'div'
  return <Caixa className={className}>{children}</Caixa>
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

