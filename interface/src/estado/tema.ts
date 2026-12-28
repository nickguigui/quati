// Claro ou escuro: o que a pessoa escolheu, o aparelho e a hora decidem juntos. `tokens.css` lê o resultado em `data-tema`.

import { paginas } from '../ponte/paginas'
import type { Config, Noite, Tema } from '../ponte/tipos'
import { criarLoja, usar } from './loja'

type Escolha = Pick<Config, 'tema' | 'noite'>

const DO_APARELHO = matchMedia('(prefers-color-scheme: dark)')
const DIA = 24 * 60
/** Guardada também aqui, porque o Rust só responde depois da primeira pintura. */
const LEMBRANCA = 'tema'

const loja = criarLoja<{ escuro: boolean }>({ escuro: DO_APARELHO.matches })
export const estaEscuro = () => loja.ler().escuro
export const useEscuro = () => usar(loja, (t) => t.escuro)

let escolha: Escolha = { tema: 'sistema', noite: { de: 19 * 60, ate: 7 * 60 } }
let relogio = 0
/** O que o motor já sabe. */
let contado: boolean | null | undefined

/** A noite pode virar o dia. Começo e fim iguais não formam noite nenhuma. */
export const ehNoite = ({ de, ate }: Noite, minuto: number) => (de <= ate ? minuto >= de && minuto < ate : minuto >= de || minuto < ate)

export const resolver = (tema: Tema, noite: Noite, aparelhoEscuro: boolean, minuto: number) =>
  tema === 'sistema' ? aparelhoEscuro
  : tema === 'horario' ? ehNoite(noite, minuto)
  : tema === 'escuro'

/** Quantos minutos faltam para a noite começar ou acabar. */
export const ateMudar = ({ de, ate }: Noite, minuto: number) => Math.min(...[de, ate].map((m) => (m - minuto + DIA) % DIA || DIA))

/**
 * Os sites veem o mesmo tema. Com "sistema", o motor é que segue o aparelho: se a resposta fosse daqui, ela
 * mudaria também o `DO_APARELHO` desta página, e o app pararia de ver o aparelho trocar.
 */
function contarAoMotor(escuro: boolean) {
  const novo = escolha.tema === 'sistema' ? null : escuro
  if (novo === contado) return
  contado = novo
  void paginas.tema(novo).catch(() => {})
}

function acertar() {
  clearTimeout(relogio)
  const agora = new Date()
  const minuto = agora.getHours() * 60 + agora.getMinutes()
  const escuro = resolver(escolha.tema, escolha.noite, DO_APARELHO.matches, minuto)
  document.documentElement.dataset.tema = escuro ? 'escuro' : 'claro'
  if (escuro !== loja.ler().escuro) loja.mudar({ escuro })
  contarAoMotor(escuro)
  if (escolha.tema !== 'horario') return
  relogio = window.setTimeout(acertar, ateMudar(escolha.noite, minuto) * 60_000 - agora.getSeconds() * 1000 - agora.getMilliseconds())
}

export function aplicarTema({ tema, noite }: Escolha) {
  escolha = { tema, noite }
  try {
    localStorage.setItem(LEMBRANCA, JSON.stringify(escolha))
  } catch {
    // Sem onde guardar, a próxima abertura começa no tema do aparelho e troca em seguida.
  }
  acertar()
}

export function comecarTema() {
  try {
    const { tema, noite } = JSON.parse(localStorage.getItem(LEMBRANCA) ?? '') as Escolha
    if (tema && noite) escolha = { tema, noite }
  } catch {
    // Primeira abertura.
  }
  acertar()
  DO_APARELHO.addEventListener('change', acertar)
  // O relógio não anda com o aparelho dormindo.
  document.addEventListener('visibilitychange', () => document.hidden || acertar())
}
