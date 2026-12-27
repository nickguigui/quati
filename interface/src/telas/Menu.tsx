import { AnimatePresence, useIsPresent } from 'motion/react'
import * as m from 'motion/react-m'
import { Fragment, useRef, useState, type KeyboardEvent } from 'react'
import { mudarConfig, useMovimento } from '../estado/config'
import { useFrente } from '../estado/frente'
import { useModulos } from '../estado/funcoes'
import { usar } from '../estado/loja'
import { useCamada, useFoco } from '../estado/pilha'
import { aberto, abrirTela, tela } from '../estado/tela'
import { useEscuro } from '../estado/tema'
import { Ajustes, Funcoes, Lua, Sol } from '../marca/icones'
import { caixaDe } from '../movimento/voo'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { useT } from '../textos'

export function Menu() {
  const sim = usar(aberto, (a) => a.menu)
  return <AnimatePresence>{sim && <Solto />}</AnimatePresence>
}

const fechar = () => aberto.mudar({ menu: false })

/** Entre riscos: o que abre aba, os favoritos sozinhos e o resto do que foi guardado. */
const GRUPO: Partial<Record<string, number>> = { abas: 0, anonima: 0, favoritos: 1 }

/** Abaixo desta altura, o menu inteiro não cabe em uma coluna. */
const BAIXO = 500

/** Nasce do botão e volta para ele. Reaberto no meio do caminho, segue de onde está. */
function Solto() {
  const t = useT()
  const presente = useIsPresent()
  const pronta = useFrente()
  const { move, entrar, sair } = useMovimento()
  const { largura, altura, deitado } = usar(tela, (e) => e)
  const alvo = useRef<HTMLDivElement>(null)
  const modulos = useModulos()
  const escuro = useEscuro()
  useCamada(presente, fechar)
  useFoco(presente, alvo)

  const [botao] = useState(() => caixaDe(document.querySelector('[data-abre-menu]')) ?? { x: largura - 56, y: 0, largura: 48, altura: 48 })
  const direita = Math.max(8, largura - botao.x - botao.largura)
  const lugar = deitado ? { top: botao.y + botao.altura + 6 } : { bottom: altura - botao.y + 6 }
  const espaco = deitado ? altura - botao.y - botao.altura - 14 : botao.y - 14
  const transformOrigin = `calc(100% - ${botao.largura / 2}px) ${deitado ? '-28px' : 'calc(100% + 28px)'}`
  const fora = { opacity: 0, transform: `scale(${move ? 0.3 : 1})` }

  const grupos = [
    ...[0, 1, 2].map((n) => modulos.filter(({ id }) => (GRUPO[id] ?? 2) === n).flatMap(({ id, NoMenu }) => (NoMenu ? [<NoMenu key={id} />] : []))),
    // Diz para onde vai, e não onde está: assim não precisa de marca de ligado.
    [<ItemDeMenu key="tema" icone={escuro ? <Sol /> : <Lua />} nome={t(escuro ? 'tema.usar_claro' : 'tema.usar_escuro')} aoTocar={() => void mudarConfig({ tema: escuro ? 'claro' : 'escuro' })} />],
    [
      <ItemDeMenu key="funcoes" icone={<Funcoes />} nome={t('funcoes.titulo')} aoTocar={() => abrirTela('funcoes')} />,
      <ItemDeMenu key="ajustes" icone={<Ajustes />} nome={t('ajustes.titulo')} aoTocar={() => abrirTela('ajustes')} />,
    ],
  ].filter((g) => g.length)
  // Com o celular deitado não cabe em pé, e o corte escondia Funções e Ajustes sem avisar.
  const meio = espaco < BAIXO ? Math.ceil(grupos.length / 2) : grupos.length
  const colunas = [grupos.slice(0, meio), grupos.slice(meio)].filter((c) => c.length)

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
      </m.div>
    </>
  )
}

const Risco = () => <div role="separator" className="mx-3.5 my-1 h-px bg-risco" />

function andar(e: KeyboardEvent<HTMLElement>) {
  if (e.key === 'Tab') return fechar()
  const itens = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^=menuitem]')]
  const i = itens.indexOf(document.activeElement as HTMLElement)
  const para = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key]
  if (para === undefined) return
  e.preventDefault()
  itens.at(para % itens.length)?.focus()
}
