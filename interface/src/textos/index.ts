// Os textos da tela. Um arquivo por idioma em `idiomas/`, todos com as mesmas chaves do pt-BR.

import type Modelo from '../../../idiomas/pt-BR.json'
import { criarLoja, usar } from '../estado/loja'
import type { Config, Idioma } from '../ponte/tipos'
import { escolherIdioma, montar, type Texto } from './montar'

export { IDIOMAS } from './montar'
export type Chave = keyof typeof Modelo
export type Dados = Record<string, string | number>
type Textos = Record<Chave, Texto>

const arquivos = import.meta.glob<{ default: Textos }>('../../../idiomas/*.json')
const caminho = (idioma: Idioma) => `../../../idiomas/${idioma}.json`

const loja = criarLoja<{ idioma: Idioma; textos: Textos | null }>({ idioma: 'en', textos: null })

export const idiomaDoSistema = () => escolherIdioma('sistema', navigator.languages)

let vez = 0
export async function trocarIdioma(escolha: Config['idioma']) {
  const minha = ++vez
  const idioma = escolherIdioma(escolha, navigator.languages)
  const carregar = arquivos[caminho(idioma)] ?? arquivos[caminho('en')] ?? arquivos[caminho('pt-BR')]
  const textos = (await carregar!()).default
  if (minha !== vez) return // já escolheram outro
  formatos.clear()
  document.documentElement.lang = idioma
  loja.mudar({ idioma, textos })
}

export function t(chave: Chave, dados?: Dados): string {
  const { idioma, textos } = loja.ler()
  const texto = textos?.[chave]
  return texto === undefined ? '' : montar(texto, dados, idioma, numero)
}

/** O mesmo `t`, mas a tela se redesenha quando o idioma muda. */
export function useT() {
  usar(loja, (e) => e.textos)
  return t
}

// ---------------------------------------------------- números, datas e tamanhos

type Formato = Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat | Intl.ListFormat
const formatos = new Map<string, Formato>()
function formato<F extends Formato>(nome: string, criar: (idioma: Idioma) => F): F {
  let f = formatos.get(nome) as F | undefined
  if (!f) formatos.set(nome, (f = criar(loja.ler().idioma)))
  return f
}

export const numero = (n: number) => formato('numero', (i) => new Intl.NumberFormat(i)).format(n)
export const porcento = (n: number) => formato('porcento', (i) => new Intl.NumberFormat(i, { style: 'percent' })).format(n)
export const enumerar = (nomes: string[]) => formato('lista', (i) => new Intl.ListFormat(i)).format(nomes)
export const hora = (ms: number) => formato('hora', (i) => new Intl.DateTimeFormat(i, { timeStyle: 'short' })).format(ms)

/** "hoje", "ontem" ou a data por extenso. */
export function dia(ms: number) {
  const meiaNoite = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const passados = Math.round((meiaNoite(new Date(ms)) - meiaNoite(new Date())) / 86_400_000)
  if (passados === 0 || passados === -1) return maiuscula(formato('perto', (i) => new Intl.RelativeTimeFormat(i, { numeric: 'auto' })).format(passados, 'day'))
  return maiuscula(formato('dia', (i) => new Intl.DateTimeFormat(i, { dateStyle: 'full' })).format(ms))
}

const UNIDADES = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const
export function tamanho(bytes: number) {
  const n = Math.min(UNIDADES.length - 1, Math.max(0, Math.floor(Math.log10(Math.max(1, bytes)) / 3)))
  return formato(UNIDADES[n]!, (i) => new Intl.NumberFormat(i, { style: 'unit', unit: UNIDADES[n], unitDisplay: 'short', maximumFractionDigits: n > 1 ? 1 : 0 })).format(bytes / 1000 ** n)
}

const maiuscula = (s: string) => s.charAt(0).toLocaleUpperCase(loja.ler().idioma) + s.slice(1)

/** Cada idioma com o próprio nome: "Deutsch", "Русский". */
export function nomeDoIdioma(idioma: Idioma) {
  const nome = new Intl.DisplayNames(idioma, { type: 'language' }).of(idioma) ?? idioma
  return nome.charAt(0).toLocaleUpperCase(idioma) + nome.slice(1)
}
