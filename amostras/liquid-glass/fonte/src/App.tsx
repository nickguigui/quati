import { memo, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties, type RefObject } from 'react'
import * as I from './icones'
import { COMECO, abaAtiva, andar, paginaDaAba, type Camada, type Navegacao, type Pagina, type Passo } from './navegacao'
import type { ItemDoMenu, Pecas } from './pecas'
import { desenhaVidro, mudar, mudarTema, temVidro, useMidia, usePreferencias, type Animacoes } from './preferencias'
import { TONS, aneis, bordasDoRabo, type Tom } from './rabo'
import { simples } from './simples'
import { SITES, paginaDe, siteDe } from './sites'
import { vidro } from './vidro'
import { useVoltar } from './voltar'

const DEITADO = '(orientation: landscape), (min-width: 900px)'

export function App() {
  const preferencias = usePreferencias()
  const deitado = useMidia(DEITADO)
  const [nav, ir] = useReducer(andar, COMECO)
  const voltar = useVoltar(nav, ir)
  const pagina = paginaDaAba(abaAtiva(nav))
  const pecas = temVidro(preferencias) ? vidro : simples
  const palco = usePalco(pagina)
  const comum = { nav, ir, voltar, deitado }

  // Com o site aberto, a tela inicial para de existir para o toque, o leitor de tela e o vidro.
  const guardada = palco.assentado
  return (
    <>
      <div className="casa" inert={pagina !== 'inicio' || undefined} data-guardada={guardada || undefined}>
        {!guardada && <Barras P={pecas} {...comum} naVez={pagina === 'inicio'} parte="topo" />}
        <Inicio deitado={deitado} />
        {!guardada && !deitado && <Barras P={pecas} {...comum} naVez={pagina === 'inicio'} parte="baixo" />}
      </div>
      {palco.pagina && <Site palco={palco} pagina={palco.pagina} {...comum} naVez={pagina !== 'inicio'} />}
    </>
  )
}

// ── Tela inicial ─────────────────────────────────────────────────────────────

const medirTela = () => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight })

/** Só o nome e o fundo: o rabo do quati, que atravessa a tela e afina até a ponta. */
const Inicio = memo(function Inicio({ deitado }: { deitado: boolean }) {
  const [tela, setTela] = useState(medirTela)
  useLayoutEffect(() => {
    const medir = () => setTela((antes) => (antes.w === medirTela().w && antes.h === medirTela().h ? antes : medirTela()))
    medir()
    addEventListener('resize', medir)
    return () => removeEventListener('resize', medir)
  }, [])

  const { w: largura, h: altura } = tela
  const nome = deitado ? Math.min(300, Math.max(212, largura * 0.235)) : 178
  const rabo = bordasDoRabo(nome, deitado ? largura : altura, deitado ? 108 : 84)
  rabo[rabo.length - 1] += 200
  // Em pé, uma faixa a mais no alto, por trás da barra de endereço.
  const faixas = aneis({ largura, altura, bordas: [...(deitado ? [-400] : [-160, 44]), nome, ...rabo], deitado })
  const antes: Tom[] = deitado ? ['palha'] : ['ruivo', 'palha']

  return (
    <main className="inicio" style={{ height: altura }}>
      {faixas.map(({ caixa, forma }, i) => (
        <div key={i} aria-hidden className="faixa" data-tom={antes[i] ?? TONS[(i - antes.length) % TONS.length]} style={{ ...caixa, clipPath: `path("${forma}")` }} />
      ))}
      <header className="nome" style={deitado ? { width: nome } : { height: nome }}>
        <h1>
          <I.Marca />
        </h1>
      </header>
    </main>
  )
})

// ── Barras ───────────────────────────────────────────────────────────────────

type PropsDasBarras = {
  P: Pecas
  nav: Navegacao
  ir: (passo: Passo) => void
  voltar: () => void
  deitado: boolean
  /** Se esta é a barra em uso: enquanto o site abre, as duas aparecem, e só uma pode abrir menus. */
  naVez: boolean
  parte: 'topo' | 'baixo'
  recarregar?: () => void
}

/** Em pé: endereço em cima, botões embaixo. Deitado: tudo em uma linha, para sobrar altura. */
function Barras({ P, nav, ir, voltar, deitado, naVez, parte, recarregar }: PropsDasBarras) {
  const preferencias = usePreferencias()
  const aba = abaAtiva(nav)
  const pagina = paginaDaAba(aba)
  const noInicio = pagina === 'inicio'
  const lado = deitado ? 'bottom' : 'top'
  const camada = (qual: Camada) => ({ aberto: naVez && nav.camada === qual, aoMudar: (aberta: boolean) => ir({ tipo: 'camada', qual, aberta }) })

  const botoes = (
    <P.Botoes
      nome="Navegação"
      acoes={[
        { nome: 'Voltar', icone: <I.Voltar />, aoTocar: voltar, desligada: aba.posicao === 0 },
        { nome: 'Avançar', icone: <I.Avancar />, aoTocar: () => ir({ tipo: 'avancar' }), desligada: aba.posicao === aba.historico.length - 1 },
        { nome: 'Início', icone: <I.Inicio />, aoTocar: () => ir({ tipo: 'inicio' }) },
      ]}
    />
  )

  const nomeDaAba = (p: Pagina) => (p === 'inicio' ? 'Início' : siteDe(p).nome)
  const itensDasAbas: ItemDoMenu[] = [
    {
      tipo: 'escolha',
      titulo: 'Abas abertas',
      valor: String(nav.ativa),
      opcoes: nav.abas.map((a) => ({ valor: String(a.id), nome: nomeDaAba(paginaDaAba(a)) })),
      aoMudar: (id) => ir({ tipo: 'trocar', id: Number(id) }),
    },
    { tipo: 'linha' },
    { tipo: 'acao', nome: 'Nova aba', icone: <I.Mais />, aoEscolher: () => ir({ tipo: 'nova' }) },
    ...(nav.abas.length > 1 ? [{ tipo: 'acao', nome: 'Fechar esta aba', icone: <I.Fechar />, aoEscolher: () => ir({ tipo: 'fechar' }) } as const] : []),
  ]
  const itensDoMenu: ItemDoMenu[] = [
    { tipo: 'acao', nome: 'Nova aba', icone: <I.Mais />, aoEscolher: () => ir({ tipo: 'nova' }) },
    ...(recarregar ? [{ tipo: 'acao', nome: 'Recarregar', icone: <I.Recarregar />, aoEscolher: recarregar } as const] : []),
    { tipo: 'linha' },
    { tipo: 'marca', nome: 'Tema escuro', icone: <I.Lua />, ligado: preferencias.tema === 'escuro', aoMudar: mudarTema },
    {
      tipo: 'marca',
      nome: 'Versão simples',
      icone: <I.Simples />,
      ligado: !temVidro(preferencias),
      // Sem WebGL2 ou com as animações desligadas, só existe a versão simples.
      desligado: !desenhaVidro || preferencias.animacoes === 'desligadas',
      aoMudar: (simples) => {
        camada('menu').aoMudar(false)
        mudar({ vidro: !simples })
      },
    },
    // Espera o menu devolver o foco ao botão dele; senão o painel fecharia ao perder o foco.
    { tipo: 'acao', nome: 'Ajustes', icone: <I.Ajustes />, aoEscolher: () => setTimeout(() => ir({ tipo: 'camada', qual: 'ajustes', aberta: true }), 120) },
  ]

  const campo = <P.Campo valor={noInicio ? '' : siteDe(pagina).endereco} aoEnviar={(texto) => ir({ tipo: 'abrir', pagina: paginaDe(texto) })} />
  const abas = (
    <P.Menu nome={`Abas: ${nav.abas.length}`} lado={lado} {...camada('abas')} itens={itensDasAbas}>
      <span className="conta">{nav.abas.length}</span>
    </P.Menu>
  )
  const menu = (
    <P.Menu nome="Menu" lado={lado} {...camada('menu')} itens={itensDoMenu}>
      <I.Menu />
    </P.Menu>
  )
  const ajustes = (
    <P.Painel nome="Ajustes" {...camada('ajustes')} icone={<I.Ajustes />}>
      <LinhasDeAjustes P={P} />
    </P.Painel>
  )

  if (deitado)
    return (
      <div className="barra barra-topo">
        {botoes}
        {campo}
        {abas}
        {menu}
        {ajustes}
      </div>
    )
  if (parte === 'topo')
    return (
      <div className="barra barra-topo">
        {campo}
        {ajustes}
      </div>
    )
  return (
    <div className="barra barra-baixo">
      {botoes}
      {abas}
      {menu}
    </div>
  )
}

const ANIMACOES: { valor: Animacoes; nome: string }[] = [
  { valor: 'completas', nome: 'Completas' },
  { valor: 'reduzidas', nome: 'Reduzidas' },
  { valor: 'desligadas', nome: 'Desligadas' },
]

function LinhasDeAjustes({ P }: { P: Pecas }) {
  const p = usePreferencias()
  const semMovimento = p.animacoes === 'desligadas'
  return (
    <div className="ajustes">
      {/* A placa deixa o texto sobre cor lisa. As abas ficam fora dela: são vidro, e o vidro enxerga a página. */}
      <div className="placa">
        <label className="linha">
          <span>Tema escuro</span>
          <P.Chave ligada={p.tema === 'escuro'} aoMudar={mudarTema} />
        </label>
        <label className="linha">
          <span>
            Vidro
            <small>
              {!desenhaVidro ? 'Este navegador não consegue desenhar o vidro.' : semMovimento ? 'Volta quando as animações forem ligadas.' : 'Só na tela inicial. Sobre sites, a barra é simples.'}
            </small>
          </span>
          <P.Chave ligada={temVidro(p)} desligada={!desenhaVidro || semMovimento} aoMudar={(ligado) => mudar({ vidro: ligado })} />
        </label>
        <span aria-hidden className="linha">
          Animações
        </span>
      </div>
      <P.Opcoes nome="Animações" valor={p.animacoes} opcoes={ANIMACOES} aoMudar={(animacoes) => mudar({ animacoes })} />
    </div>
  )
}

// ── Site aberto ──────────────────────────────────────────────────────────────

type Palco = { pagina: Pagina | null; aberto: boolean; assentado: boolean; capa: RefObject<HTMLDivElement | null> }

/**
 * A página desce da barra de endereço, e volta para ela quando fecha. São transições de transform
 * e opacity: invertidas no meio, seguem de onde estão.
 */
function usePalco(pagina: Pagina): Palco {
  const emSite = pagina !== 'inicio'
  const [mostrada, setMostrada] = useState<Pagina | null>(emSite ? pagina : null)
  const [aberto, setAberto] = useState(false)
  const [assentado, setAssentado] = useState(false)
  const capa = useRef<HTMLDivElement>(null)
  if (emSite && mostrada !== pagina) setMostrada(pagina)

  const montada = mostrada !== null
  useLayoutEffect(() => {
    if (!montada) return
    // Lê a posição uma vez, para a transição ter de onde partir.
    capa.current?.getBoundingClientRect()
    setAberto(emSite)
    if (!emSite) setAssentado(false)
  }, [emSite, montada])

  useEffect(() => {
    if (!montada || aberto !== emSite) return
    let vale = true
    const quadro = requestAnimationFrame(async () => {
      const andando = capa.current?.getAnimations() ?? []
      await Promise.allSettled(andando.map((a) => a.finished))
      if (!vale) return
      if (aberto) setAssentado(true)
      else setMostrada(null)
    })
    return () => {
      vale = false
      cancelAnimationFrame(quadro)
    }
  }, [aberto, emSite, montada])

  return { pagina: mostrada, aberto, assentado: assentado && emSite, capa }
}

function Site({ palco, pagina, ...comum }: { palco: Palco; pagina: Pagina } & Omit<PropsDasBarras, 'P' | 'parte' | 'recarregar'>) {
  const { ir, deitado } = comum
  const site = siteDe(pagina)
  const [vez, setVez] = useState(0)
  const [recolhida, setRecolhida] = useState(false)
  const rolagem = useRef<HTMLDivElement>(null)
  const ultima = useRef(0)
  const recarregar = useCallback(() => setVez((v) => v + 1), [])

  // Página nova começa do alto, com as barras à vista.
  useLayoutEffect(() => {
    rolagem.current?.scrollTo(0, 0)
    ultima.current = 0
    setRecolhida(false)
  }, [pagina, vez])

  const aoRolar = () => {
    const el = rolagem.current!
    const y = Math.max(0, Math.min(el.scrollTop, el.scrollHeight - el.clientHeight))
    const passo = y - ultima.current
    if (y < 48) setRecolhida(false)
    else if (Math.abs(passo) > 8) setRecolhida(passo > 0)
    else return
    ultima.current = y
  }

  return (
    // `data-glass-skip`: o vidro da tela inicial não fotografa esta camada, que passa por cima dele.
    <div className="palco" data-glass-skip="" data-aberto={palco.aberto || undefined} data-recolhida={recolhida || undefined} data-deitado={deitado || undefined} inert={!palco.aberto || undefined}>
      <div ref={palco.capa} className="capa" data-tom={site.tom} />
      <div className="barras-do-site" onFocus={() => setRecolhida(false)}>
        <Barras P={simples} {...comum} parte="topo" recarregar={recarregar} />
        <div key={`${pagina}${vez}`} className="carga" aria-hidden />
      </div>
      <div ref={rolagem} className="rolagem" onScroll={aoRolar} tabIndex={-1}>
        <Pagina key={pagina} pagina={pagina} abrir={(id) => ir({ tipo: 'abrir', pagina: id })} />
      </div>
      {!deitado && (
        <div className="barras-do-site embaixo" onFocus={() => setRecolhida(false)}>
          <Barras P={simples} {...comum} parte="baixo" recarregar={recarregar} />
        </div>
      )}
    </div>
  )
}

const VIZINHO: Record<Tom, Tom> = { cafe: 'ruivo', ruivo: 'palha', palha: 'cafe', creme: 'palha' }

/** A página fictícia. É um site, não o navegador: letra e desenho próprios. */
function Pagina({ pagina, abrir }: { pagina: Pagina; abrir: (id: string) => void }) {
  const site = siteDe(pagina)
  const outros = SITES.filter((s) => s.id !== pagina)
  return (
    <article className="pagina" data-tom={site.tom}>
      <header>
        <svg aria-hidden viewBox="0 0 150 150">
          <circle data-tom={VIZINHO[site.tom]} cx="150" cy="0" r="146" />
          <circle data-tom={VIZINHO[VIZINHO[site.tom]]} cx="150" cy="0" r="104" />
          <circle data-tom={site.tom} cx="150" cy="0" r="62" />
        </svg>
        <p>{site.nome}</p>
        <h2>{site.titulo}</h2>
      </header>
      <div className="corpo">
        <p className="resumo">{site.resumo}</p>
        {site.lista && (
          <section>
            <h3>{site.lista.titulo}</h3>
            <dl>
              {site.lista.linhas.map(([a, b]) => (
                <div key={a}>
                  <dt>{a}</dt>
                  <dd>{b}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section>
          {site.texto.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </section>
        <section>
          <h3>Outras páginas</h3>
          <ul>
            {outros.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => abrir(s.id)}>
                  {s.titulo}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <footer>Página inventada para esta amostra.</footer>
      </div>
    </article>
  )
}
