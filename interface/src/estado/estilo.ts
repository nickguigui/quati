// O estilo escolhido, escrito em `data-estilo`. `estilos/` troca cores, letra, raios e sombras por ele.

import type { Estilo } from '../ponte/tipos'

const ESTILOS: readonly Estilo[] = ['vidro', 'console', 'pontos', 'estudio']
/** Guardado também aqui, porque o Rust só responde depois da primeira pintura. */
const LEMBRANCA = 'estilo'

const escrever = (estilo: Estilo) => void (document.documentElement.dataset.estilo = estilo)

export function aplicarEstilo(estilo: Estilo) {
  escrever(estilo)
  try {
    localStorage.setItem(LEMBRANCA, estilo)
  } catch {
    // Sem onde guardar, a próxima abertura começa no Vidro e troca em seguida.
  }
}

export function comecarEstilo() {
  let guardado: string | null = null
  try {
    guardado = localStorage.getItem(LEMBRANCA)
  } catch {
    // Vale o Vidro.
  }
  escrever(ESTILOS.find((e) => e === guardado) ?? 'vidro')
}
