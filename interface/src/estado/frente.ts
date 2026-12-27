// Quem está por cima de quem, e de quem é cada toque.
//
// Android: a interface cobre os sites e é transparente onde eles aparecem. `areas` diz onde o toque
// é dela. Um erro ali rouba toques do site, ou perde os da interface.
// Computador: o site fica na frente. Para algo aparecer por cima dele, entra uma foto da página e o
// site se esconde.

import { useIsPresent } from 'motion/react'
import { useEffect, useId, useLayoutEffect, type RefObject } from 'react'
import { SUMIU } from '../movimento/molas'
import { paginas } from '../ponte/paginas'
import type { Retangulo } from '../ponte/tipos'
import { abaAtual, abas, estaAnonimo, motorEmDia, segurarSite, sincronizar, siteNoMotor } from './abas'
import { avisos } from './avisos'
import { soOMaisNovo } from './fila'
import { indicador } from './indicador'
import { criarLoja, usar } from './loja'
import { aberto, alturaDasBarras, barrasAVista, SITES_NA_FRENTE, tela } from './tela'
import { estaEscuro, useEscuro } from './tema'

type Frente = {
  /** O que está aberto por cima da página. */
  donos: readonly string[]
  /** Peças soltas sobre a página, que não a cobrem inteira: o aviso. */
  pecas: Readonly<Record<string, Retangulo>>
  /** Só no computador: a página parada, enquanto o site está escondido. */
  foto: string | null
  /** De que aba é a foto. A pessoa pode trocar de aba com o site escondido. */
  dona: number
  /** Se o que abrir por cima vai aparecer. */
  pronta: boolean
}
export const frente = criarLoja<Frente>({ donos: [], pecas: {}, foto: null, dona: 0, pronta: !SITES_NA_FRENTE })

/** Quanto se espera pela foto. Uma página ocupada pode nunca responder. */
const ESPERA_DA_FOTO = 250

const quadro = () => new Promise<void>((ok) => requestAnimationFrame(() => ok()))
const desenhou = async () => {
  await quadro()
  await quadro()
}

let coberta = false
const cobrir = soOMaisNovo(async (quer: boolean) => {
  if (quer === coberta) return
  if (quer) {
    if (siteNoMotor()) {
      const dona = abas.ler().atual
      let relogio = 0
      const resposta = await Promise.race([
        paginas.menuAbrir('foto').catch(() => null),
        new Promise<null>((ok) => (relogio = window.setTimeout(() => ok(null), ESPERA_DA_FOTO))),
      ])
      clearTimeout(relogio)
      frente.mudar({ foto: resposta?.foto?.startsWith('data:image/jpeg') ? resposta.foto : null, dona })
      // O site só some com a foto já desenhada, para não piscar.
      await desenhou()
      await paginas.menuAbrir('foto-pronta').catch(() => {})
    }
    coberta = true
    frente.mudar({ pronta: true })
  } else {
    // Primeiro a aba certa; depois o motor a mostra. Ao contrário, a anterior piscaria.
    await motorEmDia()
    // Algo abriu nesse meio tempo: o site nem chega a voltar.
    if (frente.ler().donos.length) return
    // Antes de o site voltar: o que abrir daqui em diante espera ele se esconder de novo, e não aparece por baixo dele.
    frente.mudar({ pronta: false })
    await paginas.menuFechar().catch(() => {})
    coberta = false
    await desenhou()
    if (!frente.ler().donos.length) frente.mudar({ foto: null })
  }
})

function pedir(id: string) {
  const { donos } = frente.ler()
  if (donos.includes(id)) return
  frente.mudar({ donos: [...donos, id] })
  if (SITES_NA_FRENTE) void cobrir(true)
}
function soltar(id: string) {
  const { donos } = frente.ler()
  if (!donos.includes(id)) return
  frente.mudar({ donos: donos.filter((d) => d !== id) })
  if (!SITES_NA_FRENTE || donos.length > 1) return
  sincronizar()
  void cobrir(false)
}

/**
 * Para tudo que cobre a página. Devolve se já dá para aparecer. No Android, o toque volta para o site
 * assim que a peça começa a sair; no computador, o site a cobriria, então só volta quando ela sumiu.
 */
export function useFrente() {
  const id = useId()
  const presente = useIsPresent()
  useLayoutEffect(() => {
    if (presente) return pedir(id)
    if (!SITES_NA_FRENTE) return soltar(id)
    const relogio = setTimeout(() => soltar(id), SUMIU)
    return () => clearTimeout(relogio)
  }, [id, presente])
  useEffect(() => () => soltar(id), [id])
  return usar(frente, (f) => f.pronta)
}

/** Para uma peça que fica sobre a página sem cobri-la. `alvo` não pode ser o elemento que se move. */
export function usePeca(alvo: RefObject<HTMLElement | null>, chave: unknown) {
  const id = useId()
  const presente = useIsPresent()
  const medidas = usar(tela, (t) => t)
  useLayoutEffect(() => {
    const el = alvo.current
    if (!el || !presente) return
    const { x, y, width, height } = el.getBoundingClientRect()
    frente.mudar({ pecas: { ...frente.ler().pecas, [id]: [x, y, width, height] } })
    return () => {
      const { [id]: _, ...resto } = frente.ler().pecas
      frente.mudar({ pecas: resto })
    }
  }, [alvo, chave, id, medidas, presente])
}

// ---------------------------------------------------------- o que o plugin precisa saber

const mandarAreas = soOMaisNovo((r: Retangulo[]) => paginas.areas(r))
const mandarLayout = soOMaisNovo(({ cima, baixo }: { cima: number; baixo: number }) => paginas.layout(cima, baixo))
let emDia: Promise<unknown> = Promise.resolve()
/** Termina quando o motor já pôs a página no lugar novo. */
export const layoutEmDia = () => emDia
let ultimas = ''
let ultimoLayout = ''

/** Se a pessoa está vendo o site, e não algo da interface no lugar dele. */
export function siteAVista() {
  const aba = abaAtual()
  return abas.ler().vista === 'pagina' && !!aba && !aba.erro && !aba.caida
}

const mandarBarra = soOMaisNovo((escura: boolean) => paginas.barraDoSistema(escura))
let ultimaBarra: boolean | null = null

/** O relógio do Android fica por cima da interface, e só ela sabe a cor que está atrás dele. */
function acertarBarra() {
  // A aba anônima é escura nos dois temas. As telas inteiras a cobrem, e seguem o tema do app.
  const escura = estaEscuro() || (estaAnonimo(abas.ler()) && !aberto.ler().tela)
  if (escura === ultimaBarra) return
  ultimaBarra = escura
  void mandarBarra(escura)
}

const mandarMiniatura = soOMaisNovo((sim: boolean) => paginas.esconderMiniatura(sim))
let ultimaMiniatura: boolean | null = null

/** A lista de apps recentes guarda uma foto da tela, e o que é anônimo não pode ficar nela. */
function acertarMiniatura() {
  const { grade, tela } = aberto.ler()
  const e = abas.ler()
  const sim = estaAnonimo(e) || (grade && e.lista.some((a) => a.anonima)) || (tela === 'downloads' && indicador.ler().anonima) || !!avisos.ler().atual?.anonimo
  if (sim === ultimaMiniatura) return
  ultimaMiniatura = sim
  void mandarMiniatura(sim)
}

const TELA_TODA: Retangulo[] = [[0, 0, 10000, 10000]]

function acertar() {
  const { donos, pecas } = frente.ler()
  const t = tela.ler()
  const barras = alturaDasBarras(t)
  const soltas = Object.values(pecas)
  // No computador, uma peça embaixo não tem como ficar sobre o site: ele cede o lugar.
  const baixo = Math.max(barras.baixo, ...(SITES_NA_FRENTE ? soltas.map(([, y]) => t.altura - y) : []))

  // No Android, a tela fica transparente para o site aparecer. É daqui que `base.css` sabe.
  document.documentElement.toggleAttribute('data-site', !SITES_NA_FRENTE && abas.ler().vista === 'pagina')

  const layout = JSON.stringify([barras.cima, baixo])
  if (layout !== ultimoLayout) {
    ultimoLayout = layout
    emDia = Promise.all([emDia, mandarLayout({ cima: barras.cima, baixo })])
  }
  if (SITES_NA_FRENTE) return
  acertarBarra()
  acertarMiniatura()

  const { margens: m, largura, altura } = t
  const vistas = barrasAVista(t)
  const topo = m.cima + vistas.cima
  const fundo = Math.max(m.baixo, m.teclado) + vistas.baixo
  const retangulos: Retangulo[] =
    donos.length || !siteAVista()
      ? TELA_TODA
      : [...(topo ? [[0, 0, largura, topo] as Retangulo] : []), ...(fundo ? [[0, altura - fundo, largura, fundo] as Retangulo] : []), ...soltas]
  const areas = JSON.stringify(retangulos)
  if (areas === ultimas) return
  ultimas = areas
  void mandarAreas(retangulos)
}

if (SITES_NA_FRENTE) segurarSite(() => frente.ler().donos.length > 0)

/**
 * Avisa o plugin depois que a tela mudou, e não no meio: ali o que vai cobrir a página ainda não entrou
 * na lista. Precisa ser a última peça da tela.
 */
export function Frente() {
  usar(tela, (t) => t)
  usar(abas, (e) => e)
  usar(frente, (f) => f)
  usar(aberto, (a) => a.tela)
  usar(aberto, (a) => a.grade)
  usar(indicador, (i) => i.anonima)
  useEscuro()
  usar(avisos, (a) => !!a.atual?.anonimo)
  useLayoutEffect(acertar)
  return null
}
