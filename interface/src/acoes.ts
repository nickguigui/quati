// O que os toques fazem. Junta as abas, o voo e o que está aberto.

import { abaAtual, abas, abrirUrl, achar, irAoInicio, irPara, mostrar, novaAba, voltarPagina } from './estado/abas'
import { fotoDe } from './estado/fotos'
import { fecharDeCima } from './estado/pilha'
import { aberto, fecharTudo } from './estado/tela'
import { caixaDe, cancelarVoo, decolar, recolher } from './movimento/voo'
import { paginas } from './ponte/paginas'

const campo = () => caixaDe(document.querySelector('[data-campo]'))
const cartao = (id: number) => caixaDe(document.querySelector(`[data-cartao="${id}"]`))

/** Sai da tela inicial: a página nasce da barra de endereço. */
function sairDoInicio(abrir: () => void) {
  const noInicio = abas.ler().vista === 'inicio'
  const de = campo()
  abrir()
  const aba = abaAtual()
  if (noInicio && aba && abas.ler().vista === 'pagina') decolar(aba.id, de, null, true)
}

export function digitou(texto: string) {
  if (!texto.trim()) return
  sairDoInicio(() => void irPara(texto.trim()))
  aberto.mudar({ grade: false })
}

/** De uma lista, como favoritos ou histórico. */
export function abrirDaLista(url: string, titulo: string) {
  abrirUrl(url, titulo)
  fecharTudo()
}

export function abrirAba(id: number) {
  mostrar(id)
  decolar(id, cartao(id), fotoDe(id), false, () => aberto.mudar({ grade: false }))
}

/** A página encolhe até o cartão dela. */
export function chegarNaGrade() {
  const { vista, atual } = abas.ler()
  if (vista === 'pagina') recolher(atual, cartao(atual), fotoDe(atual))
}

/** Sai da grade para a aba da vez. */
export function fecharGrade() {
  const { vista, atual } = abas.ler()
  if (vista === 'pagina' && achar(atual)) return abrirAba(atual)
  aberto.mudar({ grade: false })
}

export function inicio() {
  const aba = abaAtual()
  const naPagina = abas.ler().vista === 'pagina'
  fecharTudo()
  irAoInicio()
  if (aba && naPagina) recolher(aba.id, campo(), aba.erro || aba.caida ? null : fotoDe(aba.id))
}

export function abaNova(anonima = false) {
  cancelarVoo()
  novaAba(anonima)
  fecharTudo()
}

/** O Voltar: fecha o que está aberto, volta a página, vai ao início e, só então, sai. */
export async function voltar() {
  if (fecharDeCima()) return
  if (abas.ler().vista === 'inicio') return void paginas.sair().catch(() => {})
  if (!(await voltarPagina())) inicio()
}
