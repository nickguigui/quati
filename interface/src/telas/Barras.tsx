import * as m from 'motion/react-m'
import { inicio, voltar } from '../acoes'
import { avancar, useAbaAtual, useAbaNaTela } from '../estado/abas'
import { useMovimento } from '../estado/config'
import { useModulo } from '../estado/funcoes'
import { indicador } from '../estado/indicador'
import { usar } from '../estado/loja'
import { aberto, alturaDasBarras, tela } from '../estado/tela'
import * as I from '../marca/icones'
import { BotaoIcone } from '../pecas/Botao'
import { SimboloDoMenu } from '../pecas/SimboloDoMenu'
import { useT } from '../textos'
import { Campo } from './Campo'

/** Em pé: endereço em cima, botões embaixo. Deitado: tudo em uma linha, para sobrar altura. */
export function Barras() {
  const { deitado, largura, altura, margens } = usar(tela, (e) => e)
  const barras = alturaDasBarras({ deitado, largura, altura, margens })
  // Na tela inicial, as peças flutuam sobre as faixas. Sobre um site, a barra é inteira.
  const solto = !useAbaNaTela()
  const fundo = solto ? '' : 'bg-superficie'
  const capsula = `troca-cor flex rounded-full ${solto ? 'bg-superficie shadow-barra' : ''}`

  return (
    <>
      <div className={`fixed inset-x-0 top-0 z-20 pt-(--m-cima) pr-(--m-dir) pl-(--m-esq) ${fundo}`}>
        <div className={`mx-auto flex w-full max-w-barra items-center ${solto ? 'gap-2 px-borda' : 'gap-1 px-2'}`} style={{ height: barras.cima }}>
          {deitado && (
            <nav className={capsula}>
              <Navegar />
            </nav>
          )}
          <Campo solto={solto} />
          {deitado && <Lado capsula={capsula} />}
        </div>
        {!solto && (
          <>
            <div className="absolute inset-x-0 bottom-0 h-px bg-contorno" />
            <Carga />
          </>
        )}
      </div>
      {!solto && <Beiradas />}
      {!deitado && (
        // Desce até a borda: atrás do teclado e dos gestos também é barra.
        <div className={`fixed inset-x-0 bottom-0 z-20 pr-(--m-dir) pb-(--m-fundo) pl-(--m-esq) ${fundo}`}>
          {!solto && <div className="absolute inset-x-0 top-0 h-px bg-contorno" />}
          <div className={`mx-auto flex w-full max-w-leitura items-center ${solto ? 'gap-2 px-borda' : 'gap-1 px-2'}`} style={{ height: barras.baixo }}>
            <nav className={`${capsula} flex-1 justify-around`}>
              <Navegar />
            </nav>
            <Lado capsula={capsula} />
          </div>
        </div>
      )}
    </>
  )
}

/** O site não chega ao recorte da câmera nem à faixa dos gestos. Sem isto, ali apareceria o fundo do sistema. */
function Beiradas() {
  return (
    <div aria-hidden className="pointer-events-none *:fixed *:bottom-0 *:z-10 *:bg-superficie">
      <div className="top-0 left-0 w-(--m-esq)" />
      <div className="top-0 right-0 w-(--m-dir)" />
      <div className="inset-x-0 h-(--m-fundo)" />
    </div>
  )
}

function Navegar() {
  const t = useT()
  const aba = useAbaNaTela()
  const guardada = useAbaAtual()
  const podeAvancar = aba ? aba.podeAvancar : !!guardada
  return (
    <>
      <BotaoIcone nome={t('barra.voltar')} aria-disabled={!aba} onClick={() => aba && void voltar()}>
        <I.Voltar />
      </BotaoIcone>
      <BotaoIcone nome={t('barra.avancar')} aria-disabled={!podeAvancar} onClick={() => podeAvancar && avancar()}>
        <I.Avancar />
      </BotaoIcone>
      <BotaoIcone nome={t('barra.inicio')} aria-disabled={!aba} onClick={() => aba && inicio()}>
        <I.Inicio />
      </BotaoIcone>
    </>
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
    <BotaoIcone nome={t('barra.menu')} data-abre-menu aria-haspopup="menu" aria-expanded={menu} onClick={() => aberto.mudar({ menu: !menu })}>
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
    <div aria-hidden className="absolute inset-x-0 bottom-0 h-[5px] overflow-hidden">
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

