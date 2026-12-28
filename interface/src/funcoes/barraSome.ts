// A barra sai da frente quando a pessoa desce a página, e volta quando ela sobe.
//
// Um site não pode esconder de quem é a página: na dúvida, a barra fica à vista.

import { flushSync } from 'react-dom'
import { abaAtual, abas } from '../estado/abas'
import { maquina } from '../estado/endereco'
import { aoChegar } from '../estado/eventos'
import { frente, layoutEmDia, siteAVista } from '../estado/frente'
import type { Modulo } from '../estado/funcoes'
import { pedidos } from '../estado/pedidos'
import { SITES_NA_FRENTE, tela } from '../estado/tela'

/** A página já toma o lugar, e a barra ainda não saiu do dela. */
let saindo = false

/** A página cresce por baixo da barra, e só então ela sai: por trás aparece a página, e não um buraco. */
async function sumir() {
  if (saindo || tela.ler().escondida) return
  saindo = true
  // Na mesma hora, para o pedido ao motor já estar feito na linha de baixo.
  flushSync(() => tela.mudar({ recolhida: true }))
  await layoutEmDia()
  if (!saindo) return
  saindo = false
  tela.mudar({ escondida: true, recolhida: true })
}
function mostrar() {
  if (!saindo) return tela.mudar({ escondida: false })
  saindo = false
  tela.mudar({ recolhida: false })
}

/** Quem anda pelo teclado, ou com um leitor de tela, está na barra. O toque também deixa o foco, mas não o contorno. */
const focoNaBarra = () => document.hasFocus() && !!document.querySelector('[data-barra] :focus-visible')

/** O que não deixa a barra sair. Com o teclado aberto, a pessoa está entregando algo ao site. */
const presa = () =>
  !siteAVista() ||
  frente.ler().donos.length > 0 ||
  tela.ler().margens.teclado > 0 ||
  pedidos.ler().lista.some((p) => p.aba === abaAtual()?.nativa) ||
  focoNaBarra()

function daFrente() {
  const aba = abaAtual()
  return { aba: aba?.id ?? 0, dono: maquina(aba?.url ?? ''), carregando: !!aba?.carregando, progresso: aba?.progresso ?? 0 }
}

function ligar() {
  // Só no celular. No Windows, um site conseguiria prender a barra escondida, e a função aparece sem chave.
  if (SITES_NA_FRENTE) return () => {}
  let antes = daFrente()
  const olharPagina = () => {
    const agora = daFrente()
    // O progresso só recua quando a página começa de novo.
    const comecou = agora.carregando && (!antes.carregando || agora.progresso < antes.progresso)
    if (comecou || agora.aba !== antes.aba || agora.dono !== antes.dono) mostrar()
    antes = agora
  }
  const olhar = () => void ((saindo || tela.ler().escondida) && presa() && mostrar())

  const parar = [
    aoChegar('rolagem', ({ aba, sentido }) => {
      if (aba !== abaAtual()?.nativa) return
      if (sentido !== 'baixo') mostrar()
      else if (!presa()) void sumir()
    }),
    abas.ouvir(() => (olharPagina(), olhar())),
    ...[frente, tela, pedidos].map((loja) => loja.ouvir(olhar)),
  ]
  addEventListener('focusin', olhar)
  return () => {
    parar.forEach((f) => f())
    removeEventListener('focusin', olhar)
    saindo = false
    tela.mudar({ escondida: false, recolhida: false })
  }
}

export default { ligar } satisfies Modulo
