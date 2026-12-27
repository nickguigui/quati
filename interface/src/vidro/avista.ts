// Conta ao motor quais peças de vidro estão na tela. O kit já faz isso, mas olha só o primeiro aviso de cada
// entrega. Uma barra que chega nasce fora da tela e entra logo: com o aparelho ocupado, os dois avisos vêm juntos, o
// kit fica com "fora", e como nada mais muda a peça nunca é desenhada. Aqui vale sempre o último aviso.

import type { GlassView } from './components/liquid-glass/engine'

type Vista = Pick<GlassView, 'visible' | 'dirty'> & { canvas: Pick<HTMLCanvasElement, 'parentElement'> }

type Peca = { vistas: Set<Vista>; naTela: boolean }

/** `acordar`: pede um quadro ao motor. */
export function vigiar(acordar: () => void) {
  const pecas = new Map<Element, Peca>()
  /** As que tiveram aviso e ainda não foram conferidas. Só nelas se mexe: ao abrir o menu, o kit já o dá como à vista
      antes de o navegador avisar. */
  const avisadas = new Set<Peca>()
  const donos = new Map<Vista, Element>()
  let dormindo = false

  const acertar = () => {
    if (dormindo) return
    let mudou = false
    for (const { vistas, naTela } of avisadas)
      for (const v of vistas) {
        if (v.visible === naTela) continue
        v.visible = naTela
        v.dirty = mudou = true
      }
    avisadas.clear()
    if (mudou) acordar()
  }
  const olho = new IntersectionObserver((avisos) => {
    for (const { target, isIntersecting } of avisos) {
      const peca = pecas.get(target)
      if (!peca) continue
      peca.naTela = isIntersecting
      avisadas.add(peca)
    }
    // Depois de o kit ler os avisos dele, que chegam na mesma tarefa e em qualquer ordem.
    setTimeout(acertar)
  })

  return {
    ver(v: Vista) {
      const el = v.canvas.parentElement
      if (!el) return
      const peca = pecas.get(el) ?? { vistas: new Set(), naTela: false }
      peca.vistas.add(v)
      pecas.set(el, peca)
      donos.set(v, el)
      olho.observe(el)
    },
    esquecer(v: Vista) {
      const el = donos.get(v)
      const peca = el && pecas.get(el)
      donos.delete(v)
      if (!peca) return
      peca.vistas.delete(v)
      if (peca.vistas.size) return
      pecas.delete(el)
      avisadas.delete(peca)
      olho.unobserve(el)
    },
    dormir(sim: boolean) {
      dormindo = sim
      acertar()
    },
    parar() {
      olho.disconnect()
      pecas.clear()
      avisadas.clear()
      donos.clear()
    },
  }
}
