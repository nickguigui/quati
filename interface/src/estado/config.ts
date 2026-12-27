import { levarAoCss, MOVIMENTOS, type Movimento } from '../movimento/molas'
import { app } from '../ponte/app'
import type { Animacoes, Config } from '../ponte/tipos'
import { trocarIdioma } from '../textos'
import { avisarErro } from './avisos'
import { criarFila } from './fila'
import { criarLoja, usar } from './loja'
import { aplicarTema } from './tema'

const DE_FABRICA: Config = {
  idioma: 'sistema',
  busca: 'duckduckgo',
  animacoes: 'completas',
  modo: 'navegador',
  tema: 'sistema',
  noite: { de: 19 * 60, ate: 7 * 60 },
  estilo: 'vidro',
  vidro: 'auto',
  destaque: 'padrao',
  barra: 'dividida',
  organizacao: 'classica',
  sons: { volume: 60, abas: true, menus: true, botoes: true, chaves: true, tema: true },
  primeiraVez: false,
}

export const config = criarLoja<Config>(DE_FABRICA)

const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)')
const nivel = (): Animacoes => {
  const { animacoes } = config.ler()
  return animacoes === 'completas' && menosMovimento.matches ? 'reduzidas' : animacoes
}
const movimentoAtual = criarLoja<{ m: Movimento }>({ m: MOVIMENTOS.completas })
export const movimento = () => movimentoAtual.ler().m
export const useMovimento = () => usar(movimentoAtual, (e) => e.m)

function aplicarMovimento() {
  const m = MOVIMENTOS[nivel()]
  document.documentElement.dataset.animacoes = m.nivel
  levarAoCss(document.documentElement, m)
  movimentoAtual.mudar({ m })
}

/** `estilos/` troca cores, letra, raios e sombras por aqui. */
const aplicarEstilo = () => void (document.documentElement.dataset.estilo = config.ler().estilo)

export async function comecarConfig() {
  try {
    config.mudar(await app.configLer())
    aplicarTema(config.ler())
    aplicarEstilo()
  } catch (e) {
    avisarErro(e)
  }
  aplicarMovimento()
  menosMovimento.addEventListener('change', aplicarMovimento)
  addEventListener('languagechange', () => void trocarIdioma(config.ler().idioma))
  await trocarIdioma(config.ler().idioma)
}

const emOrdem = criarFila()

/** Muda na tela já, e desfaz se o Rust recusar. */
export async function mudarConfig(campos: Partial<Config>) {
  const antes = config.ler()
  const aplicar = (c: Partial<Config>) => {
    config.mudar(c)
    aplicarMovimento()
    aplicarEstilo()
    if ('tema' in campos || 'noite' in campos) aplicarTema(config.ler())
    if ('idioma' in campos) void trocarIdioma(config.ler().idioma)
  }
  aplicar(campos)
  try {
    await emOrdem(() => app.configMudar(campos))
  } catch (e) {
    aplicar(Object.fromEntries(Object.keys(campos).map((c) => [c, antes[c as keyof Config]])))
    avisarErro(e)
  }
}
