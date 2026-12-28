import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { Fragment, useRef, useState, type KeyboardEvent } from 'react'
import { inicio } from '../acoes'
import { avancar, recarregar, useAbaNaTela } from '../estado/abas'
import { config, mudarConfig, useMovimento } from '../estado/config'
import { useFrente } from '../estado/frente'
import { useModulos } from '../estado/funcoes'
import { usar } from '../estado/loja'
import { useCamada, useFoco } from '../estado/pilha'
import { aberto, abrirTela, tela } from '../estado/tela'
import { useEscuro } from '../estado/tema'
import { Ajustes, Avancar, Funcoes, Inicio, Lua, Recarregar, Sol, Vidro } from '../marca/icones'
import { caixaDe } from '../movimento/voo'
import { BotaoIcone } from '../pecas/Botao'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { useT } from '../textos'
import { usarVidro, usePecas, useVidroAVista, vidroLigado } from '../vidro/encaixe'
import { usePodeAvancar } from './Barras'

export function Menu() {
  // No vidro, o menu nasce do corpo do botão, e quem o abre é a barra.
  const vidro = useVidroAVista()
  const sim = usar(aberto, (a) => a.menu)
  return <AnimatePresence>{sim && !vidro && <Solto />}</AnimatePresence>
}

const fechar = () => aberto.mudar({ menu: false })

/** Entre riscos: o que abre aba, os favoritos sozinhos e o resto do que foi guardado. */
const GRUPO: Partial<Record<string, number>> = { abas: 0, anonima: 0, favoritos: 1 }

/** Quantas linhas cada função põe no menu, se não for uma só. */
const LINHAS: Partial<Record<string, number>> = { favoritos: 2 }
const LINHA = 48
const RISCO = 9
/** Uma coluna mais estreita que isto quebraria quase todo nome. */
const COLUNA = 200

/** Nasce do botão e volta para ele. Reaberto no meio do caminho, segue de onde está. */
function Solto() {
  const t = useT()
  const presente = useIsPresent()
  const pronta = useFrente()
  const { move, entrar, sair } = useMovimento()
  const { largura, altura, margens } = usar(tela, (e) => e)
  const alvo = useRef<HTMLDivElement>(null)
  useCamada(presente, fechar)
  useFoco(presente, alvo)

  const [botao] = useState(() => caixaDe(document.querySelector('[data-abre-menu]')) ?? { x: largura - 56, y: 0, largura: 48, altura: 48 })
  const direita = Math.max(8, largura - botao.x - botao.largura)
  const fim = botao.y + botao.altura
  // Abre para o lado em que há mais tela.
  const paraCima = botao.y > altura - fim
  const lugar = paraCima ? { bottom: altura - botao.y + 6 } : { top: fim + 6 }
  const espaco = paraCima ? botao.y - margens.cima - 14 : altura - fim - Math.max(margens.baixo, margens.teclado) - 14
  const transformOrigin = `calc(100% - ${botao.largura / 2}px) ${paraCima ? 'calc(100% + 28px)' : '-28px'}`
  const fora = { opacity: 0, transform: `scale(${move ? 0.3 : 1})` }

  return (
    <>
      <div aria-hidden className={`fixed inset-0 z-10 ${presente ? '' : 'pointer-events-none'}`} onClick={fechar} />
      <m.div
        ref={alvo}
        role="menu"
        aria-label={t('barra.menu')}
        tabIndex={-1}
        onKeyDown={andar}
        style={{ right: direita, ...lugar, maxHeight: espaco, transformOrigin }}
        initial={fora}
        animate={pronta ? { opacity: 1, transform: 'scale(1)' } : fora}
        exit={{ ...fora, transition: sair }}
        transition={entrar}
        className={`rola fixed z-30 w-max max-w-[calc(100vw-16px)] min-w-60 rounded-painel bg-superficie p-1.5 text-texto shadow-barra outline-none ${presente ? '' : 'pointer-events-none'}`}
      >
        <Itens paraCima={paraCima} espaco={espaco} />
      </m.div>
    </>
  )
}

/** O que há no menu, em quantas colunas couber. O mesmo no liso e no vidro. */
export function Itens({ paraCima, espaco }: { paraCima: boolean; espaco: number }) {
  const t = useT()
  const largura = usar(tela, (e) => e.largura)
  const modulos = useModulos()
  const enxuta = usar(config, (c) => c.organizacao === 'enxuta')
  const escuro = useEscuro()
  const { ligado, pode } = usar(vidroLigado, (v) => v)
  const grupos = [
    ...[0, 1, 2].map((n) => modulos.filter(({ id }) => (GRUPO[id] ?? 2) === n).flatMap(({ id, NoMenu }) => (NoMenu ? [<NoMenu key={id} />] : []))),
    // Diz para onde vai, e não onde está: assim não precisa de marca de ligado.
    [
      <ItemDeMenu key="tema" icone={escuro ? <Sol /> : <Lua />} nome={t(escuro ? 'tema.usar_claro' : 'tema.usar_escuro')} aoTocar={() => void mudarConfig({ tema: escuro ? 'claro' : 'escuro' })} />,
      ...(pode ? [<ItemDeMenu key="vidro" icone={<Vidro />} nome={t(ligado ? 'vidro.usar_simples' : 'vidro.usar')} aoTocar={() => (ligado ? void mudarConfig({ vidro: 'simples' }) : usarVidro())} />] : []),
    ],
    [
      <ItemDeMenu key="funcoes" icone={<Funcoes />} nome={t('funcoes.titulo')} aoTocar={() => abrirTela('funcoes')} />,
      <ItemDeMenu key="ajustes" icone={<Ajustes />} nome={t('ajustes.titulo')} aoTocar={() => abrirTela('ajustes')} />,
    ],
  ].filter((g) => g.length)
  const fila = enxuta && <Fila paraCima={paraCima} />
  const cabe = espaco - 12 - (fila ? LINHA + RISCO : 0)
  const maximo = Math.min(3, Math.floor((largura - 16) / COLUNA))
  // Com o celular deitado não cabe em uma coluna, e o corte escondia Funções e Ajustes sem avisar.
  const colunas: (typeof grupos)[] = []
  let alto = Infinity
  for (const grupo of grupos) {
    const mais = RISCO + LINHA * grupo.reduce((n, { key }) => n + (LINHAS[key!] ?? 1), 0)
    if (alto + mais - RISCO > cabe && colunas.length < Math.max(1, maximo)) {
      colunas.push([])
      alto = 0
    }
    colunas.at(-1)!.push(grupo)
    alto += mais
  }

  return (
    <>
      {!paraCima && fila}
      <div className="flex">
        {colunas.map((coluna, c) => (
          <div key={c} className="min-w-0 flex-auto">
            {coluna.map((grupo, i) => (
              <Fragment key={grupo[0]!.key}>
                {i > 0 && <Risco />}
                {grupo}
              </Fragment>
            ))}
          </div>
        ))}
      </div>
      {paraCima && fila}
    </>
  )
}

/** O que a barra enxuta não mostra. Fica do lado do botão, perto do dedo. */
function Fila({ paraCima }: { paraCima: boolean }) {
  const t = useT()
  const pecas = usePecas()
  const naTela = useAbaNaTela()
  const aba = pecas ? undefined : naTela
  const podeAvancar = usePodeAvancar()
  if (!aba && !podeAvancar) return null
  const itens = [
    { nome: t('barra.avancar'), icone: <Avancar />, pode: podeAvancar, aoTocar: avancar },
    { nome: t('endereco.recarregar'), icone: <Recarregar />, pode: !!aba, aoTocar: recarregar },
    { nome: t('barra.inicio'), icone: <Inicio />, pode: !!aba, aoTocar: inicio },
  ]
  return (
    <>
      {paraCima && <Risco />}
      <div role="group" className="flex justify-around">
        {itens.map(({ nome, icone, pode, aoTocar }) => pecas ? (
          <pecas.Item key={nome} soIcone nome={nome} icone={icone} desligado={!pode} aoTocar={aoTocar} />
        ) : (
          <BotaoIcone
            key={nome}
            nome={nome}
            role="menuitem"
            tabIndex={-1}
            aria-disabled={!pode}
            className="outline-none hover:bg-tocado focus:bg-tocado active:bg-tocado"
            onClick={() => {
              if (!pode) return
              fechar()
              aoTocar()
            }}
          >
            {icone}
          </BotaoIcone>
        ))}
      </div>
      {!paraCima && <Risco />}
    </>
  )
}

function Risco() {
  const pecas = usePecas()
  return pecas ? <pecas.Risco /> : <div role="separator" className="mx-3.5 my-1 h-px bg-risco" />
}

function andar(e: KeyboardEvent<HTMLElement>) {
  if (e.key === 'Tab') return fechar()
  const itens = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^=menuitem]')]
  const i = itens.indexOf(document.activeElement as HTMLElement)
  const para = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key]
  if (para === undefined) return
  e.preventDefault()
  itens.at(para % itens.length)?.focus()
}
