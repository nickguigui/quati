import { useSyncExternalStore } from 'react'
import type { SemVidro } from './motor'

export type Estilo = 'vidro' | 'simples' | 'estudio'
export type Animacoes = 'completas' | 'reduzidas' | 'desligadas'
export type Preferencias = {
  tema: 'claro' | 'escuro'
  animacoes: Animacoes
  /** `auto`: o vidro entra se o celular aguentar. `sim` e `nao`: a pessoa escolheu, ou ele não aguentou. */
  vidro: 'auto' | 'sim' | 'nao'
  /** Escolha da pessoa, por cima da de vidro. Ao desligar, volta o que havia antes. */
  estudio: boolean
  /** Por que a troca automática aconteceu. Vazio se não houve. */
  troca: string
  semVidro: SemVidro | null
  /** O que está na tela. Em `montando`, o vidro é desenhado escondido e quem aparece é a versão simples. */
  fase: Estilo | 'montando'
  /** Um conjunto escondido abre e fecha o menu e o painel uma vez, para o primeiro toque da pessoa já ser rápido. */
  ensaio: 'pronto' | 'menu' | 'menu e ajustes' | null
  aviso: string
}

// Guardada antes de `matchMedia` ser trocado, mais abaixo.
const consultar = window.matchMedia.bind(window)
const sistema = {
  escuro: consultar('(prefers-color-scheme: dark)'),
  menosMovimento: consultar('(prefers-reduced-motion: reduce)'),
  menosTransparencia: consultar('(prefers-reduced-transparency: reduce)'),
  maisContraste: consultar('(prefers-contrast: more)'),
}

// Só a escolha do estilo fica guardada. Em arquivo aberto por outro aplicativo, guardar pode ser proibido.
const GAVETA = 'qoto-amostra'
function guardado(): Partial<Preferencias> {
  try {
    const { vidro, troca, estudio } = JSON.parse(localStorage.getItem(GAVETA) ?? '{}')
    return {
      ...((vidro === 'sim' || vidro === 'nao') && { vidro, troca: String(troca ?? '') }),
      ...(estudio === true && { estudio, fase: 'estudio' }),
    }
  } catch {
    return {}
  }
}

let atual: Preferencias = {
  tema: sistema.escuro.matches ? 'escuro' : 'claro',
  animacoes: sistema.menosMovimento.matches ? 'reduzidas' : 'completas',
  vidro: 'auto',
  estudio: false,
  troca: '',
  semVidro: null,
  fase: 'simples',
  ensaio: null,
  aviso: '',
  ...guardado(),
}
export const agora = () => atual

const querVidro = (p: Preferencias) =>
  p.animacoes !== 'desligadas' && !p.semVidro && (p.vidro === 'sim' || (p.vidro === 'auto' && !sistema.menosTransparencia.matches && !sistema.maisContraste.matches))

/** O estilo que deve estar na tela. Quando a troca acontece é com `regente.ts`. */
export const estiloQuerido = (p: Preferencias): Estilo => (p.estudio ? 'estudio' : querVidro(p) ? 'vidro' : 'simples')

const ouvintes = new Set<() => void>()
const movimento = new EventTarget()
export const ouvir = (f: () => void) => (ouvintes.add(f), () => void ouvintes.delete(f))

function pintar() {
  const dados = document.documentElement.dataset
  const novos = { theme: atual.tema === 'escuro' ? 'dark' : 'light', animacoes: atual.animacoes, estilo: atual.fase === 'montando' ? 'simples' : atual.fase }
  // Só o que mudou: o vidro relê a página inteira a cada escrita aqui.
  for (const [nome, valor] of Object.entries(novos)) if (dados[nome] !== valor) dados[nome] = valor
}
pintar()

export function mudar(parte: Partial<Preferencias>) {
  const antes = atual
  atual = { ...atual, ...parte }
  pintar()
  if (antes.vidro !== atual.vidro || antes.troca !== atual.troca || antes.estudio !== atual.estudio)
    try {
      localStorage.setItem(GAVETA, JSON.stringify({ vidro: atual.vidro, troca: atual.troca, estudio: atual.estudio }))
    } catch {
      // Vale só até fechar a página.
    }
  if (antes.animacoes !== atual.animacoes) movimento.dispatchEvent(new Event('change'))
  ouvintes.forEach((f) => f())
}

/** A pessoa escolheu: daqui em diante o app não troca mais sozinho. */
export const escolherEstilo = (estilo: Estilo) =>
  estilo === 'estudio'
    ? mudar({ estudio: true })
    : mudar({ estudio: false, vidro: estilo === 'vidro' ? 'sim' : 'nao', troca: '', semVidro: atual.semVidro === 'webgl2' ? 'webgl2' : null })

export const usePreferencias = () => useSyncExternalStore(ouvir, agora)

// Enquanto a pessoa não escolher, o tema segue o sistema.
let escolheuTema = false
export const mudarTema = (escuro: boolean) => {
  escolheuTema = true
  mudar({ tema: escuro ? 'escuro' : 'claro' })
}
sistema.escuro.addEventListener('change', (e) => !escolheuTema && mudar({ tema: e.matches ? 'escuro' : 'claro' }))
sistema.menosMovimento.addEventListener('change', (e) => mudar({ animacoes: e.matches ? 'reduzidas' : 'completas' }))
sistema.menosTransparencia.addEventListener('change', () => mudar({}))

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
