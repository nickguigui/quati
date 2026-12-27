// O tamanho da tela, os recortes e o que está aberto por cima.

import type { Config, Margens } from '../ponte/tipos'
import { config } from './config'
import { criarLoja } from './loja'

/** No Android, os sites ficam atrás da interface. No computador, na frente dela. */
export const SITES_NA_FRENTE = !/Android/i.test(navigator.userAgent)

/** O que a pessoa escolheu em Ajustes. */
type Arranjo = Pick<Config, 'barra' | 'organizacao'>
export type Tela = Arranjo & {
  margens: Margens
  largura: number
  altura: number
  deitado: boolean
  /** A barra saiu da frente da página, ou está saindo. Quem decide é a função `barra_some`. */
  escondida: boolean
  /** A página já ocupa o lugar dela: desde antes de a barra sair, até a barra voltar inteira. A página não muda de tamanho a cada quadro. */
  recolhida: boolean
}
export type Caixa = { x: number; y: number; largura: number; altura: number }

const DEITADO = matchMedia('(orientation: landscape), (min-width: 900px)')

const medir = () => ({ largura: innerWidth, altura: innerHeight, deitado: DEITADO.matches })
export const tela = criarLoja<Tela>({
  margens: { cima: 0, baixo: 0, esquerda: 0, direita: 0, teclado: 0 },
  ...medir(),
  barra: 'dividida',
  organizacao: 'classica',
  escondida: false,
  recolhida: false,
})

export function comecarTela() {
  addEventListener('resize', () => tela.mudar(medir()))
  DEITADO.addEventListener('change', () => tela.mudar(medir()))
  config.ouvir(() => {
    const { barra, organizacao } = config.ler()
    tela.mudar({ barra, organizacao })
  })
}

export function mudarMargens({ cima, baixo, esquerda, direita, teclado }: Margens) {
  tela.mudar({ margens: { cima, baixo, esquerda, direita, teclado } })
  const s = document.documentElement.style
  for (const [nome, valor] of Object.entries({ '--m-cima': cima, '--m-baixo': baixo, '--m-esq': esquerda, '--m-dir': direita, '--m-fundo': Math.max(baixo, teclado) })) {
    s.setProperty(nome, valor + 'px')
  }
}

type Alturas = { cima: number; baixo: number }
const NADA: Alturas = { cima: 0, baixo: 0 }

/** Se tudo fica em uma linha só: deitado, para sobrar altura, e na enxuta, que tem menos botões. */
export const umaLinha = ({ deitado, barra, organizacao }: Pick<Tela, 'deitado'> & Arranjo) => deitado || (organizacao === 'enxuta' && barra !== 'dividida')

/** Quanto a barra mede de cada lado, à vista ou não. Dividida só existe em pé: deitado, fica toda em cima. */
export function tamanhoDasBarras(t: Pick<Tela, 'deitado' | 'altura'> & Arranjo): Alturas {
  const linha = t.organizacao === 'enxuta' || (t.deitado && t.altura < 480) ? 56 : 64
  if (t.barra === 'dividida' && !t.deitado) return { cima: linha, baixo: linha }
  const tudo = umaLinha(t) ? linha : 112
  return t.barra === 'baixo' ? { cima: 0, baixo: tudo } : { cima: tudo, baixo: 0 }
}

/** Quanto a barra tira da página. */
export const alturaDasBarras = (t: Tela) => (t.recolhida ? NADA : tamanhoDasBarras(t))

/** Quanto da tela é da barra para o toque: ela já o recebe enquanto volta por cima da página. */
export const barrasAVista = (t: Tela) => (t.recolhida && t.escondida ? NADA : tamanhoDasBarras(t))

/** Onde o site aparece. Precisa dar o mesmo que o plugin calcula com `layout` e as margens. */
export function areaDaPagina(t: Tela): Caixa {
  const b = alturaDasBarras(t)
  const { cima, baixo, esquerda, direita, teclado } = t.margens
  const y = cima + b.cima
  return { x: esquerda, y, largura: t.largura - esquerda - direita, altura: Math.max(0, t.altura - y - Math.max(baixo, teclado) - b.baixo) }
}

// ------------------------------------------------------------- o que está aberto

/** As telas inteiras. `funcoes` e `ajustes` são do app; as outras são da função de mesmo nome. */
export type NomeDaTela = 'funcoes' | 'ajustes' | 'favoritos' | 'historico' | 'downloads' | 'player_html'
type Aberto = { menu: boolean; grade: boolean; tela: NomeDaTela | null; motorAntigo: boolean }

export const aberto = criarLoja<Aberto>({ menu: false, grade: false, tela: null, motorAntigo: false })
export const abrirTela = (nome: NomeDaTela) => aberto.mudar({ menu: false, tela: nome })
export const fecharTudo = () => aberto.mudar({ menu: false, grade: false, tela: null })

/** A primeira abertura guarda as barras, e as mostra no passo em que a pessoa as escolhe. */
export const abertura = criarLoja<{ escolheBarra: boolean }>({ escolheBarra: false })

/** Onde foi o último toque: é dali que as telas nascem. */
export const ultimoToque = { x: 0, y: 0 }
export function lembrarToques() {
  addEventListener('pointerdown', (e) => Object.assign(ultimoToque, { x: e.clientX, y: e.clientY }), { capture: true, passive: true })
}
