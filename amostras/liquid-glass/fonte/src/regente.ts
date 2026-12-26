// Decide quando o vidro entra e sai. A tela abre e responde na versão simples; o vidro é preparado em
// segundo plano, desenhado escondido e só aparece pronto. No Estúdio ele nem é preparado. Toda troca é do
// estilo inteiro, com a tela parada.

import { marcos, medirTaxa, momento } from './medidas'
import { ligarMotor, motor, prepararMotor, soltarMotor } from './motor'
import { ritmo } from './ritmo'
import { agora, estiloQuerido, mudar, ouvir, type Estilo } from './preferencias'

const SOSSEGO = 450
/** Quando a pessoa acabou de escolher o Estúdio, ou de sair dele, basta o menu terminar de fechar. */
const BREVE = 150
const espera = (ms: number) => new Promise<void>((f) => setTimeout(f, ms))

// O Voltar do Android não passa pela página como toque. Sem `popstate`, a medida contaria desde o toque
// anterior, e uma pausa da pessoa pareceria travada.
for (const tipo of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'popstate'])
  addEventListener(tipo, (e) => (marcos.toque = Math.min(e.timeStamp, performance.now())), { capture: true, passive: true })
let rolou = 0
addEventListener('scroll', () => (rolou = performance.now()), { capture: true, passive: true })

/** Ninguém toca, nada se mexe, nada está aberto nem sendo digitado. */
const parada = (calma: number) =>
  !document.hidden &&
  performance.now() - Math.max(marcos.toque, rolou) > calma &&
  !document.querySelector('[role=menu][data-open], [role=dialog]:is([data-open], .medidas), input:focus') &&
  // Com um site aberto, o campo da tela inicial guarda o endereço dele: não segura uma escolha.
  (calma === BREVE || ![...document.querySelectorAll<HTMLInputElement>('.casa .campo input')].some((i) => i.value)) &&
  !document.getAnimations().some((a) => a.playState === 'running')

/** Troca as barras sem perder o lugar de quem usa teclado ou leitor de tela. */
async function trocar(parte: Parameters<typeof mudar>[0]) {
  const nome = document.activeElement?.getAttribute('aria-label')
  mudar(parte)
  await espera(30)
  if (nome && document.activeElement === document.body) document.querySelector<HTMLElement>(`.casa [aria-label="${nome}"]`)?.focus({ preventScroll: true })
}

/** Um quadro pintado e um respiro: se a pessoa tocou, o toque é atendido antes do próximo passo. */
const folga = () => new Promise<void>((f) => requestAnimationFrame(() => setTimeout(f, 16)))

/**
 * O menu e o painel abrem e fecham uma vez, escondidos: a primeira abertura é bem mais cara que as outras.
 * Um toque da pessoa interrompe. Volta falso se não foi até o fim.
 */
async function ensaiar(vale: () => boolean) {
  const toque = marcos.toque
  const livre = () => vale() && marcos.toque === toque
  mudar({ ensaio: 'menu' })
  await folga()
  if (livre()) mudar({ ensaio: 'menu e ajustes' })
  await folga()
  if (livre()) await espera(60)
  const inteiro = livre()
  mudar({ ensaio: 'pronto' })
  await folga()
  // Depois de fechar, o vidro do botão ainda balança por dois segundos. Aqui ninguém vê, e o resto passa rápido.
  ritmo.adiantar = true
  const limite = performance.now() + 1500
  do await espera(30)
  while (performance.now() < limite && document.querySelector('[data-oculto] :is([data-glass-morphing], [data-open], [data-ending-style])'))
  ritmo.adiantar = false
  mudar({ ensaio: null })
  return inteiro
}

let vez = 0
async function acertar() {
  const minha = ++vez
  const vale = () => vez === minha
  if (agora().ensaio) mudar({ ensaio: null })
  const sossego = async (calma = SOSSEGO) => {
    while (vale() && !parada(calma)) await espera(60)
    return vale()
  }
  // No Estúdio, quem ensaia é uma cópia escondida das barras, que some em seguida.
  const ensaiarEstudio = async () => {
    do {
      if (!(await sossego())) return
      mudar({ ensaio: 'pronto' })
      await espera(120)
    } while (vale() && !(await ensaiar(vale)))
  }
  const { fase, troca } = agora()
  const quer = estiloQuerido(agora())
  if (quer !== 'vidro') {
    // Para entrar no Estúdio e sair dele, a pessoa acabou de escolher.
    const escolheu = quer === 'estudio' || fase === 'estudio'
    if (fase === quer) {
      if (quer === 'estudio') await ensaiarEstudio()
      return
    }
    if (!(await sossego(escolheu ? BREVE : SOSSEGO))) return
    if (escolheu) await trocar({ fase: quer, aviso: '' })
    else mudar({ fase: quer, aviso: troca ? 'O vidro estava lento neste celular. Ficou a versão simples. Dá para religar no menu.' : '' })
    await espera(300)
    if (!vale()) return
    soltarMotor()
    if (quer === 'estudio') await ensaiarEstudio()
    return
  }
  if (fase === 'vidro') return
  // Do Estúdio, a versão simples entra na hora e o vidro vem depois, como ao abrir.
  if (fase === 'estudio') {
    if (!(await sossego(BREVE))) return
    await trocar({ fase: 'simples' })
  }
  if (!(await sossego())) return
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
  while (vale() && !desenhadas()) await espera(30)
  do {
    if (!(await sossego())) return
  } while (!(await ensaiar(vale)))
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
    if (agora().fase !== 'estudio') mudar({ fase: 'simples' })
    if (++perdas > 1 && agora().vidro === 'auto') mudar({ vidro: 'nao', troca: 'a placa desligou o vidro' })
    else void acertar()
  }
  await espera(450)
  // Junto do preparo, que quase não ocupa a página: a taxa sai dos quadros mais regulares.
  void medirTaxa()
  let queria: Estilo | null = null
  const olhar = () => {
    if (estiloQuerido(agora()) === queria) return
    queria = estiloQuerido(agora())
    void acertar()
  }
  ouvir(olhar)
  olhar()
}
