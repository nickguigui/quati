// Mede os quadros do menu de verdade, no aparelho da pessoa. Fica tudo aqui: nada é guardado nem enviado.

import { aberto } from '../estado/tela'
import { ehRuim } from './decidir'
import { cena } from './encaixe'
import { nitidez } from './ritmo'

/** Uma animação é medida por este tempo, a partir do toque. */
const JANELA = 700
/** `vidro`: quando ele apareceu pela primeira vez. `vista`: quando o app foi guardado ou voltou pela última vez. */
export const marcos = { vidro: 0, toque: 0, vista: -Infinity, aoTravar: () => {} }
let taxa = 60
let ruins = 0

const quadro = () => new Promise<number>(requestAnimationFrame)

/** O passo de cada quadro, em ms. Com a página escondida os quadros param, e a medida não vale. */
async function amostrar(desde: number, janela: number) {
  const passos: number[] = []
  let antes = desde
  while (antes - desde < janela) {
    const t = await quadro()
    if (document.hidden || marcos.vista > desde) return null
    if (t > antes) passos.push(t - antes)
    antes = Math.max(antes, t)
  }
  return passos
}

/** A taxa da tela, com a página parada: o passo dos quadros mais regulares. */
export async function medirTaxa() {
  const passos = await amostrar(await quadro(), 400)
  if (passos && passos.length > 4) taxa = Math.round(1000 / passos.sort((a, b) => a - b)[passos.length >> 2]!)
}

/** Duas vezes ruim, sem uma boa que compense, o vidro perde nitidez enquanto se mexe. Se nem assim der, avisa. */
async function medir() {
  if (cena.ler().fase !== 'vidro') return
  const t = performance.now()
  // Conta desde o toque: a espera até a animação começar também é travada.
  const passos = await amostrar(t - marcos.toque < 1500 ? marcos.toque : t, JANELA)
  if (!passos?.length || cena.ler().fase !== 'vidro') return
  ruins = ehRuim(passos, taxa) ? ruins + 1 : Math.max(0, ruins - 1)
  if (ruins < 2) return
  if (nitidez.degrau < nitidez.ultimo) {
    nitidez.degrau++
    ruins = 1
    return
  }
  ruins = 0
  marcos.aoTravar()
}

/** Mede cada vez que o menu abre ou fecha. O resto da tela mostra sites, e a lentidão deles não é culpa do vidro. */
export function medirMenu() {
  let { menu } = aberto.ler()
  const parar = aberto.ouvir(() => {
    if (aberto.ler().menu === menu) return
    menu = aberto.ler().menu
    void medir()
  })
  const esconder = () => (marcos.vista = performance.now())
  document.addEventListener('visibilitychange', esconder)
  return () => {
    parar()
    document.removeEventListener('visibilitychange', esconder)
  }
}
