import { FORMAS } from './formas.ts'
import { soltar, type Mola } from './mola.ts'
import { pincel } from './pincel.ts'

// As mesmas molas do app; a de enrolar é nova.
const ENROLAR: Mola = { visualDuration: 0.6, bounce: 0.3 }
const DESENROLAR: Mola = { visualDuration: 0.42, bounce: 0.12 }
const ENTRAR: Mola = { visualDuration: 0.45, bounce: 0.18 }
const SAIR: Mola = { visualDuration: 0.22, bounce: 0.06 }

const TEXTOS: Record<keyof typeof FORMAS, [string, string]> = {
  coral: ['Coral', 'A cobra dá uma volta e deita a cabeça na cauda. A cauda é a perna do Q.'],
  bobina: ['Bobina', 'A cobra se enrola duas vezes. A cabeça sai por baixo e vira a perna.'],
  rabo: ['Rabo', 'Sem cobra: o rabo listrado, enrolado. É a marca de hoje virando símbolo.'],
}
const calmo = matchMedia('(prefers-reduced-motion: reduce)')

// ── Um relógio só para tudo que se mexe. Parado, não roda nada. ──
const andando = new Set<(agora: number) => void>()
let ligado = false
function bater(agora: number) {
  for (const f of andando) f(agora)
  ligado = andando.size > 0
  if (ligado) requestAnimationFrame(bater)
}

/** Um número com mola. Chamado no meio do caminho, muda de alvo levando a velocidade. */
function movel(x: number, pintar: (x: number) => void) {
  let v = 0, alvo = x, inicio = 0, chegou: (() => void) | undefined
  let conta = soltar(x, x, 0, ENTRAR)
  const passo = (agora: number) => {
    inicio ||= agora
    ;[x, v] = conta(Math.max(0, agora - inicio) / 1000)
    if (Math.abs(x - alvo) < 0.0015 && Math.abs(v) < 0.02) {
      x = alvo
      v = 0
      andando.delete(passo)
    }
    pintar(x)
    if (chegou && Math.abs(x - alvo) < 0.02) {
      const f = chegou
      chegou = undefined
      f()
    }
  }
  pintar(x)
  return (para: number, mola: Mola, aoChegar?: () => void) => {
    alvo = para
    chegou = aoChegar
    if (calmo.matches) {
      andando.delete(passo)
      x = para
      v = 0
      return pintar(x)
    }
    conta = soltar(x, para, v, mola)
    // Conta a partir do quadro que já está na tela, para o primeiro toque responder no quadro seguinte.
    inicio = performance.now()
    andando.add(passo)
    if (!ligado) {
      ligado = true
      requestAnimationFrame(bater)
    }
  }
}

const icone = (recorte: string) => `<svg class="icone ${recorte}" viewBox="0 0 24 24" width="64" height="64" aria-hidden="true"><svg data-icone viewBox="0 0 24 24" overflow="visible"/></svg>`
const tira = (tom: string) => `<div class="tira" data-tom="${tom}">${icone('redondo')}${icone('macio')}<svg data-parado viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"/><svg data-miudo viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"/><svg data-miudo viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"/></div>`

for (const [id, forma] of Object.entries(FORMAS)) {
  const [nome, frase] = TEXTOS[id as keyof typeof FORMAS]
  const secao = document.createElement('section')
  secao.id = id
  secao.innerHTML = `<h2>${nome}</h2><p>${frase}</p>
    <div class="palco">
      <div class="barra"><span class="endereco">Pesquisar ou digitar</span><button class="pontinhos" aria-label="Menu da opção ${nome}" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-${id}"><svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"/></button></div>
      <button class="grande" aria-label="Logo ${nome}: ver de perto"><svg viewBox="0 0 24 24" aria-hidden="true"/></button>
      <div class="menu" id="menu-${id}" role="menu" aria-label="Menu" inert>${['Nova aba', 'Aba anônima', 'Favoritos', 'Histórico', 'Ajustes'].map((t) => `<button role="menuitem">${t}</button>`).join('')}</div>
    </div>${tira('claro')}${tira('escuro')}`
  document.querySelector('main')!.append(secao)

  const [cx, cy, r] = forma.circulo, s = 9.9 / r
  for (const svg of secao.querySelectorAll<SVGSVGElement>('[data-icone]')) {
    for (const [k, v] of Object.entries({ x: 12 - cx * s, y: 12 - cy * s, width: 24 * s, height: 24 * s })) svg.setAttribute(k, v.toFixed(2))
    pincel(svg, forma, { linguaDeFora: true })(1)
  }
  for (const svg of secao.querySelectorAll<SVGSVGElement>('[data-parado]')) pincel(svg, forma, { linguaDeFora: true })(1)
  for (const svg of secao.querySelectorAll<SVGSVGElement>('[data-miudo]')) pincel(svg, forma, { miudo: true })(1)

  const botao = secao.querySelector<HTMLButtonElement>('.pontinhos')!, menu = secao.querySelector<HTMLElement>('.menu')!, grande = secao.querySelector<HTMLButtonElement>('.grande')!
  const simbolo = movel(0, pincel(botao.querySelector('svg')!, forma))
  const folha = movel(0, (x) => {
    menu.style.transform = calmo.matches ? '' : `scale(${(0.3 + 0.7 * x).toFixed(4)})`
    menu.style.opacity = String(Math.min(1, Math.max(0, x * 3)).toFixed(3))
    menu.style.visibility = x <= 0.001 ? 'hidden' : 'visible'
  })
  let aberto = false
  const mudar = (sim: boolean) => {
    if (sim === aberto) return
    aberto = sim
    botao.setAttribute('aria-expanded', String(sim))
    menu.inert = !sim
    simbolo(sim ? 1 : 0, sim ? ENROLAR : DESENROLAR)
    folha(sim ? 1 : 0, sim ? ENTRAR : SAIR)
  }
  botao.onclick = () => mudar(!aberto)
  menu.onclick = () => { mudar(false); botao.focus() }
  secao.onkeydown = (e) => { if (e.key === 'Escape' && aberto) { mudar(false); botao.focus() } }
  addEventListener('pointerdown', (e) => { if (aberto && !menu.contains(e.target as Node) && !botao.contains(e.target as Node)) mudar(false) })

  const giro = movel(1, pincel(grande.querySelector('svg')!, forma, { linguaDeFora: true }))
  grande.onclick = () => giro(0, DESENROLAR, () => setTimeout(() => giro(1, ENROLAR), 180))
}

const raiz = document.documentElement
const tema = document.querySelector<HTMLButtonElement>('#tema')!
const por = (escuro: boolean) => {
  raiz.dataset.tema = escuro ? 'escuro' : 'claro'
  tema.textContent = escuro ? 'Ver no claro' : 'Ver no escuro'
}
por(matchMedia('(prefers-color-scheme: dark)').matches)
tema.onclick = () => por(raiz.dataset.tema !== 'escuro')
