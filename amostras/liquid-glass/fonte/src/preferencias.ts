import { useSyncExternalStore } from 'react'

export type Animacoes = 'completas' | 'reduzidas' | 'desligadas'
export type Preferencias = {
  tema: 'claro' | 'escuro'
  animacoes: Animacoes
  /** O que a pessoa pediu. O que aparece na tela é `temVidro()`. */
  vidro: boolean
}

// Guardada antes de `matchMedia` ser trocado, mais abaixo.
const consultar = window.matchMedia.bind(window)
const sistema = {
  escuro: consultar('(prefers-color-scheme: dark)'),
  menosMovimento: consultar('(prefers-reduced-motion: reduce)'),
  menosTransparencia: consultar('(prefers-reduced-transparency: reduce)'),
  maisContraste: consultar('(prefers-contrast: more)'),
}

/** O vidro é desenhado com WebGL2. Sem ele, o estilo inteiro usa a versão simples. */
export const desenhaVidro = (() => {
  try {
    const prova = document.createElement('canvas').getContext('webgl2')
    // Solta o contexto da prova: o celular tem poucos, e o vidro usa um só para a tela toda.
    prova?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!prova
  } catch {
    return false
  }
})()

let atual: Preferencias = {
  tema: sistema.escuro.matches ? 'escuro' : 'claro',
  animacoes: sistema.menosMovimento.matches ? 'reduzidas' : 'completas',
  vidro: !sistema.menosTransparencia.matches && !sistema.maisContraste.matches,
}

export const temVidro = (p: Preferencias) => p.vidro && desenhaVidro && p.animacoes !== 'desligadas'

const ouvintes = new Set<() => void>()
const movimento = new EventTarget()

function pintar() {
  const raiz = document.documentElement
  raiz.dataset.theme = atual.tema === 'escuro' ? 'dark' : 'light'
  raiz.dataset.animacoes = atual.animacoes
  raiz.dataset.estilo = temVidro(atual) ? 'vidro' : 'simples'
}
pintar()

type ComTransicao = Document & { startViewTransition?: (f: () => void) => unknown }

export function mudar(parte: Partial<Preferencias>) {
  const antes = atual
  const aplicar = () => {
    atual = { ...atual, ...parte }
    pintar()
    if (antes.animacoes !== atual.animacoes) movimento.dispatchEvent(new Event('change'))
    ouvintes.forEach((f) => f())
  }
  // Trocar de tema ou de estilo muda a tela toda: uma passagem suave entre as duas imagens.
  const depois = { ...atual, ...parte }
  const telaToda = depois.tema !== antes.tema || temVidro(depois) !== temVidro(antes)
  const doc = document as ComTransicao
  // Espera o toque terminar: durante a passagem, o navegador perderia o clique que vem depois dele.
  if (telaToda && depois.animacoes !== 'desligadas' && doc.startViewTransition) setTimeout(() => doc.startViewTransition!(aplicar), 60)
  else aplicar()
}

export const usePreferencias = () =>
  useSyncExternalStore(
    (f) => (ouvintes.add(f), () => ouvintes.delete(f)),
    () => atual,
  )

// Enquanto a pessoa não escolher, o tema segue o sistema.
let escolheuTema = false
export const mudarTema = (escuro: boolean) => {
  escolheuTema = true
  mudar({ tema: escuro ? 'escuro' : 'claro' })
}
sistema.escuro.addEventListener('change', (e) => !escolheuTema && mudar({ tema: e.matches ? 'escuro' : 'claro' }))
sistema.menosMovimento.addEventListener('change', (e) => mudar({ animacoes: e.matches ? 'reduzidas' : 'completas' }))
sistema.menosTransparencia.addEventListener('change', (e) => mudar({ vidro: !e.matches }))

// Os componentes de vidro perguntam ao sistema se devem se mexer, e não são alterados. Aqui a
// resposta passa a ser a escolha da pessoa, que já começa igual à do sistema.
window.matchMedia = (consulta: string) => {
  const real = consultar(consulta)
  if (!/prefers-reduced-motion/.test(consulta)) return real
  return {
    media: consulta,
    get matches() {
      return (atual.animacoes === 'completas') === /no-preference/.test(consulta)
    },
    onchange: null,
    addEventListener: movimento.addEventListener.bind(movimento),
    removeEventListener: movimento.removeEventListener.bind(movimento),
    dispatchEvent: movimento.dispatchEvent.bind(movimento),
    addListener: (f: EventListener) => movimento.addEventListener('change', f),
    removeListener: (f: EventListener) => movimento.removeEventListener('change', f),
  } as unknown as MediaQueryList
}

export function useMidia(consulta: string) {
  return useSyncExternalStore(
    (f) => {
      const m = consultar(consulta)
      m.addEventListener('change', f)
      return () => m.removeEventListener('change', f)
    },
    () => consultar(consulta).matches,
  )
}

/** O texto apagado da barra. Em tela estreita, a versão curta, para não ficar cortado. */
export const useConvite = () => (useMidia('(max-width: 389px)') ? 'Pesquisar ou digitar' : 'Pesquisar ou digitar endereço')
