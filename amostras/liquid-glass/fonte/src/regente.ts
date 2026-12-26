// Decide quando o vidro entra e sai. A tela abre e responde na versão simples; o vidro é preparado em
// segundo plano, desenhado escondido e só aparece pronto. Toda troca é do estilo inteiro, com a tela parada.

import { marcos, medirTaxa, momento } from './medidas'
import { ligarMotor, motor, prepararMotor, soltarMotor } from './motor'
import { agora, mudar, ouvir, querVidro } from './preferencias'

const SOSSEGO = 450
const espera = (ms: number) => new Promise<void>((f) => setTimeout(f, ms))

// O Voltar do Android não passa pela página como toque. Sem `popstate`, a medida contaria desde o toque
// anterior, e uma pausa da pessoa pareceria travada.
for (const tipo of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'popstate'])
  addEventListener(tipo, (e) => (marcos.toque = Math.min(e.timeStamp, performance.now())), { capture: true, passive: true })
let rolou = 0
addEventListener('scroll', () => (rolou = performance.now()), { capture: true, passive: true })

/** Ninguém toca, nada se mexe, nada está aberto nem sendo digitado. */
const parada = () =>
  !document.hidden &&
  performance.now() - Math.max(marcos.toque, rolou) > SOSSEGO &&
  !document.querySelector('[role=menu][data-open], [role=dialog]:is([data-open], .medidas), input:focus') &&
  ![...document.querySelectorAll<HTMLInputElement>('.casa .campo input')].some((i) => i.value) &&
  !document.getAnimations().some((a) => a.playState === 'running')

let vez = 0
async function acertar() {
  const minha = ++vez
  const vale = () => vez === minha
  if (agora().ensaio) mudar({ ensaio: null })
  const sossego = async () => {
    while (vale() && !parada()) await espera(120)
    return vale()
  }
  const { fase } = agora()
  if (!querVidro(agora())) {
    if (fase === 'simples' || !(await sossego())) return
    mudar({ fase: 'simples', aviso: agora().troca ? 'O vidro estava lento neste celular. Ficou a versão simples. Dá para religar no menu.' : '' })
    await espera(300)
    if (vale()) soltarMotor()
    return
  }
  if (fase === 'vidro' || !(await sossego())) return
  if (agora().vidro === 'sim') mudar({ aviso: 'Preparando o vidro.' })
  const preparo = prepararMotor(agora().vidro === 'sim')
  void momento('preparo do vidro', preparo, false)
  const pronto = await preparo
  if (!vale()) return
  if (pronto !== 'pronto') return mudar({ semVidro: pronto, aviso: agora().vidro === 'sim' ? 'Este navegador não conseguiu desenhar o vidro.' : '' })
  if (!(await sossego())) return
  if (!ligarMotor()) return mudar({ semVidro: 'webgl2' })
  await espera(50)
  if (!(await sossego())) return
  mudar({ fase: 'montando' })
  void momento('entrada do vidro', 700, false)
  const desenhadas = () => {
    const vidros = document.querySelectorAll('.conjunto[data-oculto] [data-glass-host]')
    return vidros.length > 0 && [...vidros].every((v) => v.hasAttribute('data-glass-ready'))
  }
  while (vale() && !desenhadas()) await espera(60)
  // Abre e fecha o menu e o painel uma vez, escondidos: a primeira abertura é bem mais cara que as outras.
  for (const ensaio of ['menu', 'ajustes'] as const) {
    if (!(await sossego())) return
    mudar({ ensaio })
    await espera(90)
    mudar({ ensaio: null })
  }
  await espera(450)
  if (!(await sossego())) return
  marcos.vidro ||= performance.now()
  mudar({ fase: 'vidro', aviso: '' })
}

export async function reger() {
  requestAnimationFrame(() => (marcos.tela = performance.now()))
  void momento('abrir', 1500, false)
  // O celular tomou o motor de volta: fica a versão simples, e o vidro é refeito uma vez só.
  let perdas = 0
  motor.aoPerder = () => {
    if (agora().ensaio) mudar({ ensaio: null })
    if (agora().fase !== 'simples') mudar({ fase: 'simples' })
    if (++perdas > 1 && agora().vidro === 'auto') mudar({ vidro: 'nao', troca: 'a placa desligou o vidro' })
    else void acertar()
  }
  await espera(700)
  await medirTaxa()
  let queria: boolean | null = null
  const olhar = () => {
    if (querVidro(agora()) === queria) return
    queria = querVidro(agora())
    void acertar()
  }
  ouvir(olhar)
  olhar()
}
