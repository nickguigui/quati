import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type RefObject } from 'react'
import * as I from './icones'
import { COMECO, abaAtiva, andar, paginaDaAba, type Camada, type Navegacao, type Pagina, type Passo } from './navegacao'
import type { ItemDoMenu, Pecas } from './pecas'
import { Chave, Opcoes } from './controles'
import { Fichas, Mesa } from './estudio'
import { copiar, momento, relatorio } from './medidas'
import { pecasDeVidro } from './motor'
import { escolherEstilo, estiloQuerido, mudar, mudarTema, useMidia, usePreferencias, type Animacoes, type Preferencias } from './preferencias'
import { TONS, aneis, bordasDoRabo, type Tom } from './rabo'
import { estudio as pecasDoEstudio, simples } from './simples'
import { SITES, nomeDaAba, paginaDe, siteDe } from './sites'
import { useVoltar } from './voltar'

const DEITADO = '(orientation: landscape), (min-width: 900px)'

export function App() {
  const { fase, aviso, ensaio } = usePreferencias()
  const deitado = useMidia(DEITADO)
  const [nav, ir] = useReducer(andar, COMECO)
  const voltar = useVoltar(nav, ir)
  const pagina = paginaDaAba(abaAtiva(nav))
  const palco = usePalco(pagina)
  const comum = { nav, ir, voltar, deitado }

  useMomentos(nav, palco.aberto)

  // Com o site aberto, a tela inicial para de existir para o toque e o leitor de tela, e não é
  // pintada. Ela não é desmontada: refazer o vidro no meio da volta travaria a animação.
  const casa = { ...comum, naVez: pagina === 'inicio' }
  const estudio = fase === 'estudio'
  const vidro = fase === 'vidro' || fase === 'montando' ? pecasDeVidro() : null
  return (
    <>
      <div className="casa" inert={pagina !== 'inicio' || undefined} data-guardada={palco.assentado || undefined}>
        {fase !== 'vidro' && <Conjunto key={estudio ? 'estudio' : 'simples'} P={estudio ? pecasDoEstudio : simples} {...casa} />}
        {estudio && ensaio && <Conjunto key="ensaio" P={pecasDoEstudio} {...casa} oculto />}
        {vidro && <Conjunto key="vidro" P={vidro} {...casa} naVez={casa.naVez && fase === 'vidro'} oculto={fase === 'montando'} />}
        {estudio ? <Mesa /> : <Inicio deitado={deitado} />}
      </div>
      {palco.pagina && <Site palco={palco} pagina={palco.pagina} {...comum} naVez={pagina !== 'inicio'} />}
      {nav.camada === 'medidas' && <Medidas fechar={() => ir({ tipo: 'camada', qual: 'medidas', aberta: false })} />}
      <Aviso texto={aviso} />
    </>
  )
}

/**
 * As barras da tela inicial em um dos estilos. Enquanto o vidro é desenhado pela primeira vez, o
 * conjunto dele fica escondido, sem toque, e o vidro não enxerga as barras simples que estão no lugar.
 * No Estúdio, o escondido é uma cópia que só existe durante o ensaio.
 */
function Conjunto({ oculto, ...barras }: Omit<PropsDasBarras, 'parte'>) {
  return (
    <div className="conjunto" data-oculto={oculto || undefined} inert={oculto || undefined} data-glass-skip={barras.P === simples ? '' : undefined}>
      <Barras {...barras} oculto={oculto} parte="topo" />
      {!barras.deitado && <Barras {...barras} oculto={oculto} parte="baixo" />}
    </div>
  )
}

/** Mede os quadros de cada animação: abrir e fechar menu, abas e ajustes, e abrir e fechar um site. */
function useMomentos({ camada }: Navegacao, aberto: boolean) {
  const antes = useRef({ camada, aberto })
  useEffect(() => {
    const era = antes.current
    antes.current = { camada, aberto }
    const nome = era.aberto !== aberto ? 'site' : era.camada !== camada ? (camada ?? era.camada) : null
    if (nome && nome !== 'medidas') void momento(nome)
  }, [camada, aberto])
}

/** Recado curto, que some sozinho. O leitor de tela também lê. */
function Aviso({ texto }: { texto: string }) {
  useEffect(() => {
    if (!texto) return
    const some = setTimeout(() => mudar({ aviso: '' }), 7000)
    return () => clearTimeout(some)
  }, [texto])
  const ultimo = useRef('')
  if (texto) ultimo.current = texto
  return (
    <div className="aviso" role="status" data-visivel={!!texto || undefined}>
      <p aria-hidden={!texto}>{ultimo.current}</p>
    </div>
  )
}

/** Só aparece quando o navegador não deixa copiar: o texto fica pronto para a pessoa selecionar. */
function Medidas({ fechar }: { fechar: () => void }) {
  const [texto] = useState(relatorio)
  const caixa = useRef<HTMLTextAreaElement>(null)
  useEffect(() => caixa.current?.select(), [])
  return (
    <section role="dialog" aria-label="Medidas" className="s-solta medidas" data-glass-skip="" onKeyDown={(e) => e.key === 'Escape' && fechar()}>
      <h2>Copie este texto</h2>
      <textarea ref={caixa} readOnly value={texto} rows={12} aria-label="Medidas" onFocus={(e) => e.target.select()} />
      <button type="button" onClick={fechar}>
        Fechar
      </button>
    </section>
  )
}

// ── Tela inicial ─────────────────────────────────────────────────────────────

const medirTela = () => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight })

/** Só o nome e o fundo: o rabo listrado, que atravessa a tela e afina até a ponta. */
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
  oculto?: boolean
  parte: 'topo' | 'baixo'
  recarregar?: () => void
}

/**
 * Em pé: endereço em cima, botões embaixo. Deitado: tudo em uma linha, para sobrar altura. No Estúdio em
 * pé, as abas são fichas no alto, e o campo fica no meio da tela inicial e abaixo das fichas nos sites.
 */
function Barras({ P, nav, ir, voltar, deitado, naVez, oculto, parte, recarregar }: PropsDasBarras) {
  const preferencias = usePreferencias()
  const { abas, ativa } = nav
  const aba = abaAtiva(nav)
  const pagina = paginaDaAba(aba)
  const estudio = preferencias.fase === 'estudio'
  const lado = deitado ? 'bottom' : 'top'
  const abre = (qual: Camada) => (oculto ? !!preferencias.ensaio?.includes(qual) : naVez && nav.camada === qual)
  const aoAbrir = useMemo(() => {
    // No ensaio, ninguém abriu nada: o que o menu escondido avisa não vale.
    const abrir = (qual: Camada) => (aberta: boolean) => oculto || ir({ tipo: 'camada', qual, aberta })
    return { abas: abrir('abas'), menu: abrir('menu'), ajustes: abrir('ajustes') }
  }, [ir, oculto])

  // Cada peça só é refeita quando algo dela muda. Abrir o menu não passa pelo campo nem pelos botões.
  const noFim = aba.posicao === aba.historico.length - 1
  const noComeco = aba.posicao === 0
  const inicioAceso = estudio && pagina === 'inicio'
  const botoes = useMemo(
    () => (
      <P.Botoes
        nome="Navegação"
        acoes={[
          { nome: 'Voltar', icone: <I.Voltar />, aoTocar: voltar, desligada: noComeco },
          { nome: 'Avançar', icone: <I.Avancar />, aoTocar: () => ir({ tipo: 'avancar' }), desligada: noFim },
          { nome: 'Início', icone: <I.Inicio />, aoTocar: () => ir({ tipo: 'inicio' }), atual: inicioAceso },
        ]}
      />
    ),
    [P, ir, voltar, noComeco, noFim, inicioAceso],
  )
  const campo = useMemo(
    () => <P.Campo valor={pagina === 'inicio' ? '' : siteDe(pagina).endereco} aoEnviar={(texto) => ir({ tipo: 'abrir', pagina: paginaDe(texto) })} />,
    [P, ir, pagina],
  )

  const abasAbertas = abre('abas')
  const menuDeAbas = useMemo(() => {
    const itens: ItemDoMenu[] = [
      {
        tipo: 'escolha',
        titulo: 'Abas abertas',
        valor: String(ativa),
        opcoes: abas.map((a) => ({ valor: String(a.id), nome: nomeDaAba(a) })),
        aoMudar: (id) => ir({ tipo: 'trocar', id: Number(id) }),
      },
      { tipo: 'linha' },
      { tipo: 'acao', nome: 'Nova aba', icone: <I.Mais />, aoEscolher: () => ir({ tipo: 'nova' }) },
      ...(abas.length > 1 ? [{ tipo: 'acao', nome: 'Fechar esta aba', icone: <I.Fechar />, aoEscolher: () => ir({ tipo: 'fechar' }) } as const] : []),
    ]
    return (
      <P.Menu nome={`Abas: ${abas.length}`} lado={lado} aberto={abasAbertas} aoMudar={aoAbrir.abas} escondido={oculto} itens={itens}>
        <span className="conta">{abas.length}</span>
      </P.Menu>
    )
  }, [P, ir, lado, abas, ativa, abasAbertas, aoAbrir, oculto])

  const menuAberto = abre('menu')
  const escuro = preferencias.tema === 'escuro'
  const estilo = estiloQuerido(preferencias)
  const semVidro = soSimples(preferencias)
  const menu = useMemo(() => {
    const itens: ItemDoMenu[] = [
      { tipo: 'acao', nome: 'Nova aba', icone: <I.Mais />, aoEscolher: () => ir({ tipo: 'nova' }) },
      ...(recarregar ? [{ tipo: 'acao', nome: 'Recarregar', icone: <I.Recarregar />, aoEscolher: recarregar } as const] : []),
      { tipo: 'linha' },
      { tipo: 'marca', nome: 'Tema escuro', icone: <I.Lua />, ligado: escuro, aoMudar: mudarTema },
      {
        tipo: 'marca',
        nome: 'Versão simples',
        icone: <I.Simples />,
        ligado: estilo === 'simples',
        desligado: semVidro && estilo === 'simples',
        aoMudar: (simples) => {
          // O estilo só troca com o menu já fechado.
          aoAbrir.menu(false)
          escolherEstilo(simples ? 'simples' : 'vidro')
        },
      },
      {
        // Ligar uma marca apaga a outra. Ao desligar esta, volta o estilo de antes.
        tipo: 'marca',
        nome: 'Estilo Estúdio',
        icone: <I.Estudio />,
        ligado: estilo === 'estudio',
        aoMudar: (ligado) => {
          aoAbrir.menu(false)
          mudar({ estudio: ligado })
        },
      },
      // Espera o menu devolver o foco ao botão dele; senão o painel fecharia ao perder o foco.
      { tipo: 'acao', nome: 'Ajustes', icone: <I.Ajustes />, aoEscolher: () => setTimeout(() => aoAbrir.ajustes(true), 120) },
      {
        tipo: 'acao',
        nome: 'Copiar medidas',
        icone: <I.Copiar />,
        aoEscolher: async () => {
          if (await copiar(relatorio())) mudar({ aviso: 'Medidas copiadas.' })
          else ir({ tipo: 'camada', qual: 'medidas', aberta: true })
        },
      },
    ]
    return (
      <P.Menu nome="Menu" lado={lado} aberto={menuAberto} aoMudar={aoAbrir.menu} escondido={oculto} itens={itens}>
        <I.Menu />
      </P.Menu>
    )
  }, [P, ir, lado, recarregar, escuro, estilo, semVidro, menuAberto, aoAbrir, oculto])

  const ajustesAbertos = abre('ajustes')
  const ajustes = useMemo(
    () => (
      <P.Painel nome="Ajustes" aberto={ajustesAbertos} aoMudar={aoAbrir.ajustes} escondido={oculto} icone={<I.Ajustes />}>
        <LinhasDeAjustes fechar={() => aoAbrir.ajustes(false)} />
      </P.Painel>
    ),
    [P, ajustesAbertos, aoAbrir, oculto],
  )

  if (deitado)
    return (
      <div className="barra barra-topo">
        {botoes}
        {campo}
        {menuDeAbas}
        {menu}
        {ajustes}
      </div>
    )
  if (estudio)
    return parte === 'topo' ? (
      <>
        <div className="barra barra-topo">
          <Fichas abas={abas} ativa={ativa} ir={ir} />
          {ajustes}
        </div>
        <div className="e-campo">{campo}</div>
      </>
    ) : (
      <div className="barra barra-baixo">
        {botoes}
        {menu}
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
      {menuDeAbas}
      {menu}
    </div>
  )
}

const ANIMACOES: { valor: Animacoes; nome: string }[] = [
  { valor: 'completas', nome: 'Completas' },
  { valor: 'reduzidas', nome: 'Reduzidas' },
  { valor: 'desligadas', nome: 'Desligadas' },
]

/** Sem WebGL2 ou com as animações desligadas, só existe a versão simples. */
const soSimples = (p: Preferencias) => p.semVidro === 'webgl2' || p.animacoes === 'desligadas'

function LinhasDeAjustes({ fechar }: { fechar: () => void }) {
  const p = usePreferencias()
  const estilo = estiloQuerido(p)
  const nota =
    p.semVidro === 'webgl2'
      ? 'Este navegador não consegue desenhar o vidro.'
      : p.animacoes === 'desligadas'
        ? 'Volta quando as animações forem ligadas.'
        : p.troca
          ? 'Estava lento neste celular.'
          : 'Só na tela inicial. Sobre sites, a barra é simples.'
  return (
    // No vidro, a placa deixa o texto e os controles sobre cor lisa.
    <div className="ajustes placa">
      <label className="linha">
        <span>Tema escuro</span>
        <Chave ligada={p.tema === 'escuro'} aoMudar={mudarTema} />
      </label>
      <label className="linha">
        <span>
          Vidro
          <small>{nota}</small>
        </span>
        <Chave
          ligada={estilo === 'vidro'}
          desligada={soSimples(p)}
          aoMudar={(ligado) => {
            // Saindo do Estúdio, a tela toda muda, e só com o painel já fechado.
            if (estilo === 'estudio') fechar()
            escolherEstilo(ligado ? 'vidro' : 'simples')
          }}
        />
      </label>
      <span aria-hidden className="linha">
        Animações
      </span>
      <Opcoes nome="Animações" valor={p.animacoes} opcoes={ANIMACOES} aoMudar={(animacoes) => mudar({ animacoes })} />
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
  const P = usePreferencias().fase === 'estudio' ? pecasDoEstudio : simples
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
        <Barras P={P} {...comum} parte="topo" recarregar={recarregar} />
        <div key={`${pagina}${vez}`} className="carga" aria-hidden />
      </div>
      <div ref={rolagem} className="rolagem" onScroll={aoRolar} tabIndex={-1}>
        <Pagina key={pagina} pagina={pagina} abrir={(id) => ir({ tipo: 'abrir', pagina: id })} />
      </div>
      {!deitado && (
        <div className="barras-do-site embaixo" onFocus={() => setRecolhida(false)}>
          <Barras P={P} {...comum} parte="baixo" recarregar={recarregar} />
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
