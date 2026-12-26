// Mede os quadros das animações de verdade, no aparelho da pessoa. Fica tudo na página: nada é enviado.

import { motor } from './motor'
import { nitidez } from './ritmo'
import { agora, mudar } from './preferencias'

/** Uma animação é medida por este tempo, a partir do toque. */
const JANELA = 700
const NOMES = { vidro: 'vidro', simples: 'simples', montando: 'simples', estudio: 'estúdio' }
type Medida = { vezes: number; fps: number; pior: number }
const medidas = new Map<string, Medida>()
export const marcos = { tela: 0, vidro: 0, toque: 0 }
let taxa = 60
let ruins = 0

let escondeu = 0
document.addEventListener('visibilitychange', () => (escondeu = performance.now()))

const quadro = () => new Promise<number>(requestAnimationFrame)

/** O passo de cada quadro, em ms, de `desde` até passar a janela ou terminar a tarefa. */
async function amostrar(desde: number, janela: number | Promise<unknown>) {
  const passos: number[] = []
  let antes = desde
  let acabou = false
  if (typeof janela !== 'number') void janela.finally(() => (acabou = true))
  while (typeof janela === 'number' ? antes - desde < janela : !acabou) {
    const t = await quadro()
    // Com a página escondida os quadros param: essa medida não vale.
    if (document.hidden || escondeu > desde) return null
    if (t > antes) passos.push(t - antes)
    antes = Math.max(antes, t)
  }
  return passos
}

/** A taxa da tela, com a página parada: o passo dos quadros mais regulares. */
export async function medirTaxa() {
  const passos = await amostrar(await quadro(), 400)
  if (passos && passos.length > 4) taxa = Math.round(1000 / passos.sort((a, b) => a - b)[passos.length >> 2])
}

export async function momento(nome: string, janela: number | Promise<unknown> = JANELA, desdeToque = true) {
  const { fase, vidro } = agora()
  const t = performance.now()
  // Conta desde o toque: a espera até a animação começar também é travada.
  const passos = await amostrar(desdeToque && t - marcos.toque < 1500 ? marcos.toque : t, janela)
  // Poucos quadros, como no preparo que nem começou, não dizem nada.
  if (!passos || (passos.length < 5 && passos.every((p) => p < 100))) return
  const total = passos.reduce((a, b) => a + b, 0)
  const fps = (passos.length * 1000) / total
  const pior = Math.max(...passos)
  const chave = fase === 'montando' ? nome : `${nome} (${NOMES[fase]})`
  const m = medidas.get(chave) ?? { vezes: 0, fps: 0, pior: 0 }
  medidas.set(chave, { vezes: m.vezes + 1, fps: (m.fps * m.vezes + fps) / (m.vezes + 1), pior: Math.max(m.pior, pior) })
  if (fase !== 'vidro' || agora().fase !== 'vidro' || agora().estudio) return

  // Ruim é a animação inteira aos trancos (menos de 60% de 60 quadros, ou 40% em tela mais rápida) ou
  // uma parada longa. Um quadro atrasado sozinho não conta. Duas vezes ruim, sem uma boa que compense, o
  // vidro perde nitidez enquanto se mexe. Se nem assim der, troca.
  const atrasados = passos.filter((p) => p > 1700 / taxa).length
  const ruim = (atrasados >= 4 && fps < Math.max(0.6 * Math.min(taxa, 60), 0.4 * taxa)) || pior > 350
  ruins = ruim ? ruins + 1 : Math.max(0, ruins - 1)
  if (ruins < 2) return
  if (nitidez.degrau < nitidez.ultimo) {
    nitidez.degrau++
    ruins = 1
    return
  }
  ruins = 0
  // Quem escolheu o vidro à mão fica com ele.
  if (vidro !== 'auto') return
  mudar({ vidro: 'nao', troca: `${nome}, ${Math.round(fps)} q/s, pior ${Math.round(pior)} ms` })
}

const segundos = (ms: number) => (ms ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : 'não')

export function relatorio() {
  const p = agora()
  const escolha = p.estudio ? 'escolha da pessoa' : { auto: 'automático', sim: 'escolha da pessoa', nao: p.troca ? 'troca automática' : 'escolha da pessoa' }[p.vidro]
  return [
    'Qoto, amostra 4',
    `Placa: ${motor.placa}`,
    `Tela: ${taxa} Hz, densidade ${devicePixelRatio.toFixed(2).replace('.', ',')}`,
    `Estilo: ${NOMES[p.fase]} (${escolha}${p.semVidro ? `, sem vidro: ${p.semVidro}` : ''})`,
    `Troca: ${p.troca || 'não houve'}`,
    `Pontos do vidro ao mexer: ${nitidez.pontos().toFixed(1).replace('.', ',')}`,
    `Tela pronta: ${segundos(marcos.tela)}. Vidro na tela: ${segundos(marcos.vidro)}. Preparo: ${segundos(motor.preparo)}`,
    'Momento: quadros por segundo, pior quadro, vezes',
    ...[...medidas].map(([nome, m]) => `${nome}: ${Math.round(m.fps)}, ${Math.round(m.pior)} ms, ${m.vezes}x`),
  ].join('\n')
}

export async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    // Fora de página segura, o navegador ainda pode aceitar o jeito antigo.
    const caixa = document.createElement('textarea')
    caixa.value = texto
    caixa.readOnly = true
    caixa.style.cssText = 'position:fixed;top:0;opacity:0'
    document.body.append(caixa)
    caixa.select()
    const deu = document.execCommand('copy')
    caixa.remove()
    return deu
  }
}
