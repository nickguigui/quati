// As peças de vidro. Só usam os componentes de `components/liquid-glass`, que não são alterados: aqui entram
// propriedades previstas e classes de tamanho. O que elas mostram e fazem vem das telas do app.

import './vidro.css'
import { useCallback, useLayoutEffect, useState } from 'react'
import { usar } from '../estado/loja'
import { useCamada } from '../estado/pilha'
import { aberto, tela } from '../estado/tela'
import { GlassCard } from './components/liquid-glass/glass-card'
import { GlassInput } from './components/liquid-glass/glass-input'
import { GlassLayer } from './components/liquid-glass/glass-layer'
import { GlassMenu, GlassMenuCheckboxItem, GlassMenuContent, GlassMenuItem, GlassMenuSeparator, GlassMenuTrigger } from './components/liquid-glass/glass-menu'
import { SURFACE_CARD } from './components/liquid-glass/glass-popup'
import { DEFAULT_SURFACE } from './components/liquid-glass/glass-surface'
import { Simbolo } from './simbolo'
import { cena, useVidroAVista, type Lugar, type Pecas } from './encaixe'

const fechar = () => aberto.mudar({ menu: false })
/** Do botão ao menu, e do menu à borda da tela. */
const VAO = 8

/** O corpo é o mesmo do `GlassButtonGroup`, sem a barra de ferramentas dele: cada botão continua com a própria parada do Tab. */
const Corpo = ({ parado = false }) => <GlassLayer material="clear" surface={DEFAULT_SURFACE} swell={!parado} />

export const vidro: Pecas = {
  Capsula: ({ role, className = '', children }) => (
    <div data-glass-host="" role={role} className={`q-capsula ${className}`}>
      <Corpo />
      {children}
    </div>
  ),

  Campo: ({ aoMudar, sinal, limpar, ...resto }) => (
    // O toque em limpar não tira o foco do campo: o teclado continua aberto.
    <div className="contents" onPointerDownCapture={(e) => (e.target as Element).closest('[data-glass-drop]') && e.preventDefault()}>
      <GlassInput size="lg" className="q-campo w-full" start={sinal} clearLabel={limpar} onValueChange={aoMudar} {...resto} />
    </div>
  ),

  Menu({ nome, children }) {
    const ensaio = usar(cena, (c) => c.ensaio)
    // Escondido, o menu do ensaio não prende a tela nem leva o foco.
    const escondido = usar(cena, (c) => c.fase === 'montando')
    const naVez = useVidroAVista()
    const sim = usar(aberto, (a) => a.menu) && naVez
    useCamada(sim, fechar)
    const [raiz, setRaiz] = useState<HTMLElement | null>(null)
    const [caixa, setCaixa] = useState<HTMLElement | null>(null)
    const receber = useCallback((el: HTMLElement | null) => {
      setCaixa(el)
      setRaiz(el?.closest<HTMLElement>('[data-vidro]') ?? null)
    }, [])
    const lugar = useLugar(caixa)
    return (
      <div ref={receber} className="relative size-12 shrink-0">
        <GlassMenu tempo="quick" modal={escondido ? false : undefined} container={raiz ?? undefined} open={sim || ensaio} onOpenChange={(menu) => naVez && aberto.mudar({ menu })}>
          <GlassMenuTrigger aria-label={nome} title={nome} data-abre-menu="" className="w-12 px-0">
            <Simbolo aberto={false} />
          </GlassMenuTrigger>
          {raiz && lugar && (
            <GlassMenuContent
              keepMounted
              finalFocus={escondido ? 'none' : undefined}
              side={lugar.paraCima ? 'top' : 'bottom'}
              align="end"
              sideOffset={VAO}
              collisionPadding={VAO}
              className="q-menu min-w-60"
            >
              {children(lugar)}
            </GlassMenuContent>
          )}
        </GlassMenu>
        {/* O corpo do botão vira o menu e deixa o lugar vazio. Esta gota fica nele, com a logo. */}
        <span aria-hidden data-glass-host="" data-glass-skip="" data-aberto={sim || undefined} className="q-gota">
          <Corpo parado />
          <Simbolo aberto={sim} />
        </span>
      </div>
    )
  },

  Item({ nome, icone, marcado, desligado, soIcone, aoTocar }) {
    const comum = { value: nome, label: nome, disabled: desligado, title: soIcone ? nome : undefined, 'aria-label': soIcone ? nome : undefined, className: soIcone ? 'q-item q-so-icone' : 'q-item' }
    const dentro = (
      <>
        {icone}
        {!soIcone && <span className="q-nome">{nome}</span>}
      </>
    )
    if (marcado === undefined)
      return (
        <GlassMenuItem {...comum} onSelect={aoTocar}>
          {dentro}
        </GlassMenuItem>
      )
    return (
      <GlassMenuCheckboxItem {...comum} checked={marcado} closeOnSelect onCheckedChange={aoTocar}>
        {dentro}
      </GlassMenuCheckboxItem>
    )
  },

  Risco: () => <GlassMenuSeparator />,

  Fundo: () => (
    <div data-vidro="" aria-hidden className="contents">
      <GlassCard {...SURFACE_CARD} className="q-fundo" />
    </div>
  ),
}

/** O menu abre para o lado em que há mais tela. */
function useLugar(caixa: HTMLElement | null) {
  const medidas = usar(tela, (e) => e)
  const [lugar, setLugar] = useState<Lugar | null>(null)
  useLayoutEffect(() => {
    if (!caixa) return
    const { altura, margens } = medidas
    const { top, bottom } = caixa.getBoundingClientRect()
    const paraCima = top > altura - bottom
    const espaco = (paraCima ? top - margens.cima : altura - bottom - Math.max(margens.baixo, margens.teclado)) - 2 * VAO
    setLugar((antes) => (antes?.paraCima === paraCima && antes.espaco === espaco ? antes : { paraCima, espaco }))
  }, [caixa, medidas])
  return lugar
}
