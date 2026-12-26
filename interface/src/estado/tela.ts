// O tamanho da tela, os recortes e o que está aberto por cima.

import type { Margens } from '../ponte/tipos'
import { criarLoja } from './loja'

/** No Android, os sites ficam atrás da interface. No computador, na frente dela. */
export const SITES_NA_FRENTE = !/Android/i.test(navigator.userAgent)

export type Tela = { margens: Margens; largura: number; altura: number; deitado: boolean }
export type Caixa = { x: number; y: number; largura: number; altura: number }

const DEITADO = matchMedia('(orientation: landscape), (min-width: 900px)')

const medir = () => ({ largura: innerWidth, altura: innerHeight, deitado: DEITADO.matches })
export const tela = criarLoja<Tela>({ margens: { cima: 0, baixo: 0, esquerda: 0, direita: 0, teclado: 0 }, ...medir() })

export function comecarTela() {
  addEventListener('resize', () => tela.mudar(medir()))
  DEITADO.addEventListener('change', () => tela.mudar(medir()))
}

export function mudarMargens({ cima, baixo, esquerda, direita, teclado }: Margens) {
  tela.mudar({ margens: { cima, baixo, esquerda, direita, teclado } })
  const s = document.documentElement.style
  for (const [nome, valor] of Object.entries({ '--m-cima': cima, '--m-baixo': baixo, '--m-esq': esquerda, '--m-dir': direita, '--m-fundo': Math.max(baixo, teclado) })) {
    s.setProperty(nome, valor + 'px')
  }
}

/** Deitado, tudo fica em uma linha só, e mais fina se a tela for baixa. */
export const alturaDasBarras = ({ deitado, altura }: Tela) => (deitado ? { cima: altura < 480 ? 56 : 64, baixo: 0 } : { cima: 64, baixo: 64 })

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

/** Onde foi o último toque: é dali que as telas nascem. */
export const ultimoToque = { x: 0, y: 0 }
export function lembrarToques() {
  addEventListener('pointerdown', (e) => Object.assign(ultimoToque, { x: e.clientX, y: e.clientY }), { capture: true, passive: true })
}
