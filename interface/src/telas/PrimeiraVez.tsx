import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { avisos } from '../estado/avisos'
import { config, mudarConfig, useMovimento } from '../estado/config'
import { useFrente } from '../estado/frente'
import { aplicarPacote, PACOTES, pacoteDe } from '../estado/funcoes'
import { funcoes } from '../estado/ligadas'
import { usar } from '../estado/loja'
import { useCamada, useFoco } from '../estado/pilha'
import { abertura, tamanhoDasBarras, tela } from '../estado/tela'
import { Voltar } from '../marca/icones'
import { useDeslizar } from '../movimento/deslizar'
import { MOLAS } from '../movimento/molas'
import { Botao } from '../pecas/Botao'
import { Opcoes, Parte, Pilulas } from '../pecas/Escolhas'
import { Folha } from '../pecas/Folha'
import { Previa, Rabo } from '../pecas/Pacotes'
import { useT } from '../textos'
import { Busca, Idiomas } from './Ajustes'
import { BARRAS, EscolhaDeEstilo, EscolhaDeTema, ORGANIZACOES } from './Aparencia'

const PASSOS = { idioma: Idiomas, estilo: EstiloETema, barra: BarraEOrganizacao, busca: Busca, pacotes: Pacotes }
const NOMES = Object.keys(PASSOS) as (keyof typeof PASSOS)[]
const SEM_BARRAS = { cima: 0, baixo: 0 }

export function PrimeiraVez() {
  const sim = usar(config, (c) => c.primeiraVez)
  return <AnimatePresence>{sim && <Passos />}</AnimatePresence>
}

/** Cinco passos, com tudo já escolhido e valendo na própria tela. Pular fica com o que está marcado. */
function Passos() {
  const t = useT()
  const presente = useIsPresent()
  const { move, entrar, sair } = useMovimento()
  const [{ n, sentido }, setPasso] = useState({ n: 0, sentido: 0 })
  const aviso = usar(avisos, (a) => a.altura)
  const alvo = useRef<HTMLDivElement>(null)
  const passo = NOMES[n]!
  const Dentro = PASSOS[passo]
  const ultimo = n === NOMES.length - 1
  const ir = (sentido: 1 | -1) => setPasso({ n: n + sentido, sentido })
  const acabar = () => void mudarConfig({ primeiraVez: false })
  useFrente()
  useCamada(presente && n > 0, () => ir(-1), true)
  useCamada(presente && n === 0, acabar, true)
  useFoco(presente, alvo)

  // As barras de verdade passam na frente da folha, que abre espaço para elas.
  const medidas = usar(tela, (e) => e)
  const barras = passo === 'barra' ? tamanhoDasBarras(medidas) : SEM_BARRAS
  // Em pé, a de cima cai sobre as faixas, onde fica o nome.
  const emCima = medidas.deitado ? barras.cima : 0
  // Vidro sobre uma folha lisa quase não aparece. Nesse estilo ela acaba antes, e as barras ficam sobre as faixas.
  const vidro = usar(config, (c) => c.estilo === 'vidro')
  const solta = vidro && barras.baixo ? `calc(var(--m-fundo) + ${barras.baixo}px)` : undefined
  const miolo = useRef<HTMLDivElement>(null)
  const pe = useRef<HTMLElement>(null)
  useDeslizar(miolo, -emCima, MOLAS.fluida)
  useDeslizar(pe, barras.baixo, MOLAS.fluida)
  useLayoutEffect(() => {
    abertura.mudar({ escolheBarra: passo === 'barra' })
    return () => abertura.mudar({ escolheBarra: false })
  }, [passo])

  return (
    // Indo embora, ela já não conta como fundo: as barras de vidro entram com as faixas atrás.
    <m.div ref={alvo} data-glass-skip={presente ? undefined : ''} role="dialog" aria-modal aria-label={t(`primeira.${passo}`)} tabIndex={-1} inert={!presente} exit={{ opacity: 0, transition: sair }} className="fixed inset-0 z-45 outline-none">
      <Folha alta semNome={(medidas.deitado ? barras.baixo : barras.cima) > 0} solta={solta}>
        <div className="mx-auto flex size-full max-w-leitura flex-col">
          <div ref={miolo} className="flex min-h-0 flex-1 flex-col" style={{ paddingTop: emCima }}>
            <div className="flex min-h-15 items-center justify-between gap-2 px-borda pt-3">
              <p className="flex gap-1">
                <span className="sr-only">{t('primeira.passo', { n: n + 1, total: NOMES.length })}</span>
                {NOMES.map((p, i) => (
                  <span key={p} aria-hidden className={`troca-cor h-2 w-5 rounded-full ${i <= n ? 'bg-destaque' : 'bg-campo'}`} />
                ))}
              </p>
              {!ultimo && (
                <Botao tipo="leve" className="-mr-4 px-4" onClick={acabar}>
                  {t('primeira.pular')}
                </Botao>
              )}
            </div>
            {/* A chave faz cada passo começar do alto. */}
            <div key={passo} className="rola min-h-0 flex-1 pb-3">
              <m.div initial={{ opacity: 0, transform: `translateX(${move ? sentido * 32 : 0}px)` }} animate={{ opacity: 1, transform: 'translateX(0px)' }} transition={entrar}>
                <Titulo passo={passo} focar={sentido !== 0} />
                <Dentro />
              </m.div>
            </div>
          </div>
          {/* O fundo dele, com sobra em cima, cobre as faixas enquanto a folha sobe. Deixa à vista o contorno dela. */}
          <footer
            ref={pe}
            className={`relative flex gap-2 border-t border-risco px-borda pt-3 before:absolute before:inset-x-px before:-top-20 before:bottom-px before:-z-1 before:bg-superficie ${solta ? 'before:rounded-b-painel' : ''}`}
            style={{ paddingBottom: solta ? 12 + aviso : `calc(var(--m-fundo) + ${12 + aviso + barras.baixo}px)` }}
          >
            {n > 0 && (
              <Botao aria-label={t('geral.voltar')} title={t('geral.voltar')} className="px-3!" onClick={() => ir(-1)}>
                <Voltar />
              </Botao>
            )}
            <Botao tipo="principal" className="grow" onClick={() => (ultimo ? acabar() : ir(1))}>
              {t(ultimo ? 'primeira.comecar' : 'primeira.continuar')}
            </Botao>
          </footer>
        </div>
      </Folha>
    </m.div>
  )
}

/** Ao trocar de passo, o foco vem para cá: o leitor de tela lê a pergunta, e a próxima tecla já anda pelas respostas. */
function Titulo({ passo, focar }: { passo: keyof typeof PASSOS; focar: boolean }) {
  const t = useT()
  const alvo = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focar) alvo.current!.focus({ preventScroll: true })
  }, [focar])
  return (
    <div className="px-borda pb-3">
      <h1 ref={alvo} tabIndex={-1} className="mt-1 text-cabeca font-bold text-balance outline-none hyphens-auto">
        {t(`primeira.${passo}`)}
      </h1>
      <p className="mt-1.5 text-quieto">{t(`primeira.${passo}_nota`)}</p>
    </div>
  )
}

function EstiloETema() {
  const t = useT()
  return (
    <>
      <EscolhaDeEstilo />
      <div className="pt-3">
        <Parte titulo={t('tema.titulo')}>
          <EscolhaDeTema />
        </Parte>
      </div>
    </>
  )
}

/** Sem desenhos: quem mostra são as barras de verdade, na mesma tela. */
function BarraEOrganizacao() {
  const t = useT()
  const { barra, organizacao } = usar(config, (c) => c)
  const deitado = usar(tela, (e) => e.deitado)
  return (
    <>
      <Parte titulo={t('aparencia.barra')}>
        <div className="px-borda">
          <Pilulas nome={t('aparencia.barra')} valor={barra} aoMudar={(barra) => void mudarConfig({ barra })} opcoes={BARRAS.map((b) => ({ valor: b, nome: t(`aparencia.${b}`) }))} />
          {deitado && <p className="mt-2 text-nota text-quieto">{t('aparencia.barra_nota')}</p>}
        </div>
      </Parte>
      <Parte titulo={t('aparencia.organizacao')}>
        <div className="px-borda">
          <Pilulas nome={t('aparencia.organizacao')} valor={organizacao} aoMudar={(organizacao) => void mudarConfig({ organizacao })} opcoes={ORGANIZACOES.map((o) => ({ valor: o, nome: t(`aparencia.${o}`) }))} />
          <p className="mt-2 text-nota text-quieto">{t(`aparencia.${organizacao}_nota`)}</p>
        </div>
      </Parte>
    </>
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
