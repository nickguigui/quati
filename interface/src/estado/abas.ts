// As abas da tela e as do motor. A tela muda na hora do toque; o motor vai atrás.
//
// Cada aba tem um número daqui (`id`), que não muda, e o do motor (`nativa`), que só existe
// enquanto a página está aberta lá.

import { app } from '../ponte/app'
import { paginas } from '../ponte/paginas'
import type { AbaGuardada, EventoPagina, Evento } from '../ponte/tipos'
import { avisar, avisarErro } from './avisos'
import { criarFila } from './fila'
import { funcaoLigada } from './ligadas'
import { criarLoja, usar } from './loja'
import { aberto } from './tela'
import { ehLocal, maquina, nomeLocal } from './endereco'
import { comoNoBanco, resumo, type Nota } from './nota'

export type Aba = {
  id: number
  /** 0: ainda não foi aberta no motor nesta sessão, ou a página caiu. */
  nativa: number
  /** O motor já falou dela. Uma janela em branco fala, mas não tem endereço para contar. */
  contou: boolean
  url: string
  /** O endereço que a interface pediu, até o motor contar um. É o único que vale enquanto ele não diz nenhum. */
  pedido: string
  titulo: string
  podeVoltar: boolean
  podeAvancar: boolean
  carregando: boolean
  progresso: number
  segura: boolean
  anonima: boolean
  som: boolean
  /** Código do que deu errado ao abrir. */
  erro: string | null
  /** A página parou sozinha. Só volta se a pessoa pedir. */
  caida: boolean
  suspensa: boolean
  /** Nome do arquivo, se for um HTML do aparelho. */
  arquivo: string | null
  icone: string | null
  usadaEm: number
}

type Abas = {
  lista: readonly Aba[]
  /** A última vista. Na tela inicial, é para onde Avançar leva; 0 quando a próxima página é uma aba nova. */
  atual: number
  vista: 'inicio' | 'pagina'
  /** A próxima página abre sem deixar rastro. */
  inicioAnonimo: boolean
}

export const abas = criarLoja<Abas>({ lista: [], atual: 0, vista: 'inicio', inicioAnonimo: false })

let proximo = 1
const nova = (parte: Partial<Aba>): Aba => ({
  id: proximo++, nativa: 0, contou: false, url: '', pedido: '', titulo: '', podeVoltar: false, podeAvancar: false, carregando: false, progresso: 0, segura: true,
  anonima: false, som: false, erro: null, caida: false, suspensa: false, arquivo: null, icone: null, usadaEm: Date.now(), ...parte,
})

export const achar = (id: number) => abas.ler().lista.find((a) => a.id === id)
const acharNativa = (nativa: number) => (nativa ? abas.ler().lista.find((a) => a.nativa === nativa) : undefined)
export const abaAtual = () => achar(abas.ler().atual)
export const useAbaAtual = () => usar(abas, (e) => e.lista.find((a) => a.id === e.atual))
/** A aba que está na tela, ou nada na tela inicial. */
export const useAbaNaTela = () => usar(abas, (e) => (e.vista === 'pagina' ? e.lista.find((a) => a.id === e.atual) : undefined))
export const estaAnonimo = (e: Abas) => (e.vista === 'inicio' ? e.inicioAnonimo : !!e.lista.find((a) => a.id === e.atual)?.anonima)
export const useAnonimo = () => usar(abas, estaAnonimo)

export function mudarAba(id: number, parte: Partial<Aba>) {
  const { lista } = abas.ler()
  const antes = lista.find((a) => a.id === id)
  if (!antes || (Object.keys(parte) as (keyof Aba)[]).every((c) => Object.is(antes[c], parte[c]))) return
  abas.mudar({ lista: lista.map((a) => (a.id === id ? { ...a, ...parte } : a)) })
}

// ---------------------------------------------------------- a tela manda no motor

const emOrdem = criarFila()
/** A aba que o motor mostra, ou vai mostrar quando o último pedido chegar lá. */
let noMotor = 0
let trocas = 0
let andando = 0
/** O que pedimos e o motor ainda não confirmou. Separa a nossa troca da que um site fez. */
let esperadas: number[] = []

/** No computador, o site cobriria o que está aberto por cima dele. Enquanto isso, a troca espera. */
let segurar = () => false
export const segurarSite = (f: () => boolean) => (segurar = f)
export const siteNoMotor = () => noMotor !== 0
/** Resolve quando tudo que foi pedido até aqui já chegou ao motor. */
export const motorEmDia = () => emOrdem(async () => {})

/** Faz o motor mostrar a mesma aba que a tela. */
export function sincronizar() {
  if (segurar()) return
  const quer = abas.ler().vista === 'pagina' ? (abaAtual()?.nativa ?? 0) : 0
  if (quer === noMotor) return
  noMotor = quer
  const minha = ++trocas
  andando++
  void emOrdem(async () => {
    if (minha !== trocas) return // já pediram outra
    esperadas.push(quer)
    try {
      await paginas.trocar(quer)
    } catch {
      esperadas = esperadas.filter((n) => n !== quer)
    }
  }).finally(() => andando--)
}

/** Mostra uma aba. Quem estava dormindo desde a última sessão abre agora. */
export function mostrar(id: number) {
  const aba = achar(id)
  if (!aba) return
  abas.mudar({ atual: id, vista: 'pagina' })
  mudarAba(id, { usadaEm: Date.now(), suspensa: false })
  if (!aba.nativa && !aba.caida && !aba.carregando && aba.url) void carregar(id, aba.url)
  sincronizar()
}

export function irAoInicio() {
  const { vista } = abas.ler()
  if (vista === 'inicio') return
  const aba = abaAtual()
  if (aba) mudarAba(aba.id, { usadaEm: Date.now() })
  abas.mudar({ vista: 'inicio', inicioAnonimo: !!aba?.anonima })
  sincronizar()
}

/** Tela inicial, com a próxima página em uma aba nova. */
export function novaAba(anonima = false) {
  irAoInicio()
  abas.mudar({ atual: 0, inicioAnonimo: anonima })
}

async function carregar(id: number, url: string) {
  const aba = achar(id)
  if (!aba) return
  mudarAba(id, { url, pedido: url, carregando: true, progresso: 0.05, erro: null, caida: false })
  try {
    if (aba.nativa) {
      indo.delete(aba.nativa)
      await emOrdem(() => paginas.navegar(aba.nativa, url))
      return
    }
    const resposta = await emOrdem(async () => (achar(id) ? abrindo(() => paginas.abrir(url, aba.anonima), id) : null))
    // Fecharam a aba enquanto ela abria.
    if (resposta && !achar(id)) void emOrdem(() => paginas.fechar(resposta.aba)).catch(() => {})
  } catch (e) {
    avisarErro(e)
    if (aba.nativa || aba.url) mudarAba(id, { carregando: false, url: aba.url, pedido: '' })
    else descartar(id)
  }
}

/** Abre na aba da vez, ou em uma nova se a pessoa veio da tela inicial sem aba. */
export function abrirUrl(url: string, titulo = '') {
  void carregar(prepararAba(titulo), url)
}

/** Mostra já a aba que vai receber a página, antes de o Rust responder. */
function prepararAba(titulo: string) {
  const { vista, inicioAnonimo, lista } = abas.ler()
  const aba = abaAtual()
  let id = aba?.id ?? 0
  // Um arquivo do aparelho não vira site: o endereço dele só vale para ele.
  if (!aba || aba.arquivo !== null || (vista === 'inicio' && aba.anonima !== inicioAnonimo)) {
    const outra = nova({ titulo, anonima: inicioAnonimo && vista === 'inicio' })
    id = outra.id
    abas.mudar({ lista: [...lista, outra] })
  }
  mudarAba(id, { carregando: true, progresso: 0.02, usadaEm: Date.now(), erro: null, caida: false })
  abas.mudar({ atual: id, vista: 'pagina' })
  sincronizar()
  return id
}

/** O que foi digitado: endereço abre, texto pesquisa. Quem decide é o Rust. */
export async function irPara(texto: string) {
  const antes = abas.ler()
  const id = prepararAba(texto)
  try {
    const { url } = await app.destino(texto)
    await carregar(id, url)
  } catch (e) {
    avisarErro(e)
    if (antes.lista.some((a) => a.id === id)) mudarAba(id, { carregando: false })
    else descartar(id)
  }
}

/** A aba nem chegou a abrir. A pessoa volta para onde estava. */
function descartar(id: number) {
  const { lista, atual } = abas.ler()
  const aba = achar(id)
  abas.mudar({ lista: lista.filter((a) => a.id !== id), ...(atual === id ? { atual: 0, vista: 'inicio' as const, inicioAnonimo: !!aba?.anonima } : {}) })
  sincronizar()
}

export function fechar(id: number) {
  const { lista, atual, vista } = abas.ler()
  const i = lista.findIndex((a) => a.id === id)
  const aba = lista[i]
  if (!aba) return
  const resto = lista.filter((a) => a !== aba)
  const vizinha = resto[i] ?? resto[i - 1]
  abas.mudar({ lista: resto })
  if (atual === id) {
    // Na grade, a vizinha só carrega se a pessoa sair dela: fechar dez abas não abre dez páginas.
    if (vista === 'pagina' && vizinha) aberto.ler().grade ? abas.mudar({ atual: vizinha.id }) : mostrar(vizinha.id)
    else abas.mudar({ atual: 0, vista: 'inicio', inicioAnonimo: false })
  }
  // A ordem importa: o motor já está em outra aba quando esta fecha, e não escolhe por nós.
  sincronizar()
  if (aba.nativa) void emOrdem(() => paginas.fechar(aba.nativa)).catch(() => {})
}

export function recarregar() {
  const aba = abaAtual()
  if (!aba) return
  if (!aba.nativa) return void carregar(aba.id, aba.url)
  mudarAba(aba.id, { carregando: true, progresso: 0.05, erro: null })
  void emOrdem(() => paginas.recarregar(aba.nativa)).catch(avisarErro)
}

export function parar() {
  const aba = abaAtual()
  if (!aba?.nativa) return
  mudarAba(aba.id, { carregando: false })
  void emOrdem(() => paginas.parar(aba.nativa)).catch(() => {})
}

export function avancar() {
  const { vista } = abas.ler()
  const aba = abaAtual()
  if (!aba) return
  if (vista === 'inicio') return mostrar(aba.id)
  if (aba.nativa) void emOrdem(() => paginas.avancar(aba.nativa)).catch(() => {})
}

/** Volta a página. Devolve `false` se não havia para onde, e então o próximo passo é o início. */
export async function voltarPagina() {
  const aba = abaAtual()
  if (abas.ler().vista === 'inicio' || !aba) return true
  if (aba.nativa && !aba.caida) {
    const { voltou } = await emOrdem(() => paginas.voltar(aba.nativa)).catch(() => ({ voltou: false }))
    // Enquanto o motor respondia, a pessoa pode ter ido para outro lugar.
    if (voltou || abaAtual()?.id !== aba.id || abas.ler().vista !== 'pagina') return true
  }
  // Com as abas desligadas, a janela que um site abriu some e mostra quem a abriu.
  if (funcaoLigada('abas') || abas.ler().lista.length < 2) return false
  fechar(aba.id)
  return true
}

export async function suspender(id: number) {
  const aba = achar(id)
  if (!aba?.nativa || aba.suspensa) return
  try {
    await emOrdem(() => paginas.suspender(aba.nativa))
    // Se a pessoa voltou a ela no meio do caminho, o motor já a trouxe de volta.
    if (noMotor !== aba.nativa) mudarAba(id, { suspensa: true, som: false })
  } catch {
    // Não deu agora. A próxima vez que ficar parada, tenta de novo.
    mudarAba(id, { usadaEm: Date.now() })
  }
}

// ---------------------------------------------------------- o motor avisa a tela

let abertasAgora = 0
let doMotor: number[] = []
/** Abas do motor que ninguém pediu ainda: podem ser a resposta de um `abrir` a caminho. */
let orfas: number[] = []
let externa: number | null = null
/** `pagina` pode chegar antes de sabermos de quem é. */
const soltas = new Map<number, EventoPagina>()
/** Para devolver a aba que caiu: o motor a tira da lista antes de dizer que caiu. */
const sumidas = new Map<number, { aba: Aba; lugar: number; naTela: boolean }>()

/** Enquanto um `abrir` não responde, aba desconhecida espera: pode ser a dele. */
async function abrindo(f: () => Promise<{ aba: number }>, id: number) {
  abertasAgora++
  try {
    const resposta = await f()
    orfas = orfas.filter((n) => n !== resposta.aba)
    mudarAba(id, { nativa: resposta.aba })
    const evento = soltas.get(resposta.aba)
    if (evento) aoMudarPagina(evento)
    return resposta
  } finally {
    abertasAgora--
    adotarOrfas()
    sincronizar()
  }
}

function adotarOrfas() {
  if (abertasAgora || !orfas.length) return
  const { lista, atual } = abas.ler()
  const novas = orfas.map((nativa) => nova({ nativa }))
  orfas = []
  const depois = lista.findIndex((a) => a.id === atual) + 1 || lista.length
  abas.mudar({ lista: lista.toSpliced(depois, 0, ...novas) })
  for (const { nativa } of novas) {
    const evento = soltas.get(nativa)
    if (evento) aoMudarPagina(evento)
  }
  if (externa !== null) seguirMotor(externa)
}

/** Um site abriu ou fechou uma janela, e o motor já está mostrando outra aba. */
function seguirMotor(ativa: number) {
  externa = null
  esperadas = []
  noMotor = ativa
  const aba = acharNativa(ativa)
  if (aba) {
    mudarAba(aba.id, { usadaEm: Date.now(), suspensa: false })
    abas.mudar({ atual: aba.id, vista: 'pagina' })
  } else if (!abaAtual()) abas.mudar({ atual: 0, vista: 'inicio' })
  // Se a tela não quis seguir, o motor volta para onde ela está.
  sincronizar()
}

export function aoMudarAbas({ ativa, lista }: Extract<Evento, { tipo: 'abas' }>) {
  const sumiram = doMotor.filter((n) => !lista.includes(n))
  orfas = [...orfas.filter((n) => lista.includes(n)), ...lista.filter((n) => !doMotor.includes(n) && !orfas.includes(n) && !acharNativa(n))]
  doMotor = lista
  for (const nativa of sumiram) {
    soltas.delete(nativa)
    indo.delete(nativa)
    nomes.delete(nativa)
    const estado = abas.ler()
    const lugar = estado.lista.findIndex((a) => a.nativa === nativa)
    const aba = estado.lista[lugar]
    if (!aba) continue
    if (sumidas.size > 20) sumidas.clear()
    sumidas.set(nativa, { aba, lugar, naTela: estado.vista === 'pagina' && estado.atual === aba.id })
    abas.mudar({ lista: estado.lista.filter((a) => a !== aba) })
  }
  const nossa = esperadas.indexOf(ativa)
  if (nossa >= 0) esperadas = esperadas.slice(nossa + 1)
  else if (!andando && ativa !== noMotor) externa = ativa
  adotarOrfas()
  if (externa !== null && !orfas.includes(externa)) seguirMotor(externa)
  // A aba da vez sumiu e o motor não disse para onde ir.
  if (abas.ler().atual && !abaAtual()) {
    abas.mudar({ atual: 0, vista: 'inicio' })
    sincronizar()
  }
}

/** As que o motor disse que estão carregando. */
const indo = new Set<number>()

export function aoMudarPagina(e: EventoPagina) {
  soltas.set(e.aba, e)
  const aba = acharNativa(e.aba)
  if (!aba) return
  soltas.delete(e.aba)
  // Começou e parou sem contar endereço nenhum: o que está na tela não é o que a pessoa pediu.
  const parou = !e.carregando && indo.has(e.aba)
  if (e.carregando) indo.add(e.aba)
  else indo.delete(e.aba)
  const pedido = e.url || parou ? '' : aba.pedido
  mudarAba(aba.id, {
    contou: true,
    // Sem endereço, nunca o último que o motor contou: um site abre uma janela para "banco.com.br", espera o
    // motor dizer isso, e escreve nela antes de o banco responder.
    url: e.url || pedido,
    pedido,
    titulo: e.titulo ?? (e.url === aba.url ? aba.titulo : ''),
    podeVoltar: e.podeVoltar ?? aba.podeVoltar,
    podeAvancar: e.podeAvancar ?? aba.podeAvancar,
    carregando: e.carregando ?? false,
    progresso: e.progresso ?? 1,
    segura: e.segura ?? e.url.startsWith('https:'),
    anonima: e.anonima ?? aba.anonima,
    som: e.som ?? false,
    erro: e.erro ?? null,
    arquivo: ehLocal(e.url) ? (nomes.get(e.aba) ?? aba.arquivo ?? nomeLocal(e.url)) : null,
    // O ícone é do site: outro endereço, outro ícone.
    icone: maquina(e.url) === maquina(aba.url) ? aba.icone : null,
  })
}

/** O nome do arquivo só vem na resposta do comando que o abriu, antes ou depois da aba. */
const nomes = new Map<number, string>()
export function nomearArquivo(nativa: number, arquivo: string) {
  nomes.set(nativa, arquivo)
  const aba = acharNativa(nativa)
  if (aba) mudarAba(aba.id, { arquivo })
}

/** Só PNG embutido. Qualquer outra coisa poderia buscar algo na internet. */
export function aoChegarIcone({ aba: nativa, dados }: Extract<Evento, { tipo: 'icone' }>) {
  const aba = acharNativa(nativa)
  if (aba && /^data:image\/png(;base64)?,/.test(dados) && dados.length < 100_000) mudarAba(aba.id, { icone: dados })
}

/** A aba continua na lista, sem página. Se estava na tela, a pessoa decide se abre de novo. */
export function aoCair({ aba: nativa }: Extract<Evento, { tipo: 'caiu' }>) {
  const viva = acharNativa(nativa)
  const estado = abas.ler()
  const guardada = viva
    ? { aba: viva, lugar: estado.lista.indexOf(viva), naTela: estado.vista === 'pagina' && estado.atual === viva.id }
    : sumidas.get(nativa)
  sumidas.delete(nativa)
  if (!guardada) return
  const { aba, lugar, naTela } = guardada
  if (viva) void emOrdem(() => paginas.fechar(nativa)).catch(() => {})
  // O endereço de um arquivo do aparelho não abre de novo por aqui: isso é com os recentes.
  if (aba.arquivo !== null) {
    abas.mudar({ lista: abas.ler().lista.filter((a) => a.id !== aba.id) })
    if (naTela) irAoInicio()
    return avisar('caiu.arquivo', { fica: true })
  }
  const parada: Aba = { ...aba, nativa: 0, carregando: false, podeVoltar: false, podeAvancar: false, som: false, suspensa: false, caida: naTela }
  const lista = abas.ler().lista.filter((a) => a.id !== aba.id)
  // As abas dividem um processo e caem juntas. Fica na tela a que estava nela, e não a última.
  const jaMostra = lista.some((a) => a.caida && a.id === abas.ler().atual)
  abas.mudar({ lista: lista.toSpliced(lugar, 0, parada), ...(naTela && !jaMostra ? { atual: aba.id, vista: 'pagina' as const } : {}) })
  sincronizar()
}

export const guardavel = (a: Aba) => !a.anonima && a.arquivo === null && /^https?:/.test(a.url)

/**
 * As guardadas voltam sem abrir a página: ela só carrega quando a pessoa toca. Devolve a aba de cada uma.
 *
 * `eram` são as que já estavam abertas, com o primeiro endereço de cada uma. Elas tomam o lugar da guardada
 * que lhes cabe, uma por uma: duas abas podem ter o mesmo endereço. A que a pessoa fechou no meio do caminho
 * leva a dela junto. A nota diz qual é qual; sem ela, sobra casar pelo endereço, e o que não casa vai para o fim.
 */
export function devolverAbas(guardadas: readonly AbaGuardada[], eram: readonly Aba[], nota: Nota | null) {
  const { lista, atual } = abas.ler()
  // Uma nota de outra hora trocaria uma aba por outra.
  const ordem = nota?.banco === resumo(guardadas) ? nota.ordem : guardadas.map(() => 0)
  const anotada = (n: number) => eram.find((a) => a.nativa && a.nativa === n)
  const donas = ordem.filter((n) => n >= 0).map(anotada)
  const livres = new Set(eram.filter((a) => guardavel(a) && !ordem.some((n) => n && Math.abs(n) === a.nativa)))
  const casar = (i: number, serve: (a: Aba) => boolean) => {
    const dona = [...livres].find((a) => serve(a) && comoNoBanco(a.url) === comoNoBanco(guardadas[i]!.url))
    if (donas[i] || !dona) return
    donas[i] = dona
    livres.delete(dona)
  }
  // Entre duas iguais, a que está na frente é a que o banco diz que estava.
  guardadas.forEach((g, i) => g.ativa && casar(i, (a) => a.id === atual))
  guardadas.forEach((_, i) => casar(i, () => true))

  const agora = (era?: Aba) => era && lista.find((a) => a.id === era.id)
  const devolvidas = guardadas.map(({ url, titulo }, i) => {
    if (!donas[i]) return nova({ url, titulo, segura: url.startsWith('https:'), usadaEm: 0 })
    const aba = agora(donas[i])
    return aba && !aba.url ? { ...aba, url, titulo } : aba
  })
  let i = 0
  const juntas = ordem.flatMap((n) => (n < 0 ? agora(anotada(-n)) : devolvidas[i++]) ?? [])
  const ja = new Set(juntas.map((a) => a.id))
  abas.mudar({ lista: [...juntas, ...lista.filter((a) => !ja.has(a.id))] })
  return devolvidas
}
