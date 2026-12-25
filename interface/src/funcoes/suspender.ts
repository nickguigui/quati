// Solta a memória das abas paradas. Um relógio só, marcado para a próxima que vence.

import { abas, suspender } from '../estado/abas'
import type { Modulo } from '../estado/funcoes'
import { indicador } from '../estado/indicador'

const PARADA = 15 * 60_000

export default {
  ligar() {
    let relogio = 0
    const indo = new Set<number>()
    const conferir = () => {
      clearTimeout(relogio)
      const { lista, atual, vista } = abas.ler()
      const baixando = indicador.ler().abas
      let falta = Infinity
      for (const a of lista) {
        const naTela = vista === 'pagina' && a.id === atual
        // `som` só chega no Windows. No Android, o sistema não diz se a página toca algo.
        if (!a.nativa || a.suspensa || naTela || a.som || a.carregando || baixando.includes(a.nativa) || indo.has(a.id)) continue
        const resta = a.usadaEm + PARADA - Date.now()
        if (resta > 0) falta = Math.min(falta, resta)
        else {
          indo.add(a.id)
          void suspender(a.id).finally(() => indo.delete(a.id))
        }
      }
      if (falta < Infinity) relogio = window.setTimeout(conferir, falta)
    }
    const parar = [abas.ouvir(conferir), indicador.ouvir(conferir)]
    conferir()
    return () => {
      clearTimeout(relogio)
      parar.forEach((f) => f())
    }
  },
} satisfies Modulo
