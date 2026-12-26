import { desenhoDaCabeca, preparar, VAO_DA_CABECA, type Forma } from './enrolar.ts'

/**
 * Põe o desenho dentro de um `<svg viewBox="0 0 24 24">` e devolve quem o pinta em qualquer altura do
 * caminho: 0 são os três pontinhos, 1 é a logo. Mexe só no que mudou.
 *
 * As cores vêm de fora: `currentColor` no corpo, `--color-anel` nos anéis, `--color-palha` nos fios
 * e nos olhos, e `--vao` no espaço entre as partes, que tem de ser a cor do fundo.
 *
 * `linguaDeFora`: a língua não volta para dentro. `miudo`: sem fios, olhos e língua, para 24 px ou menos.
 */
export function pincel(svg: SVGSVGElement, forma: Forma, { linguaDeFora = false, miudo = false } = {}) {
  const novo = (nome: string, atributos: Record<string, string>, pai: Element = svg) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', nome)
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v)
    pai.append(el)
    return el
  }
  svg.replaceChildren()
  const quadro = preparar(forma)
  const cheio = { corpo: 'currentColor', anel: 'var(--color-anel)', fio: 'var(--color-palha)' }
  const risco = { fill: 'none', stroke: 'var(--vao)', 'stroke-width': String((forma.cima?.vao ?? 0) * 2) }
  const partes: [Element, 'corpo' | 'fio' | 'anel' | 'vao' | 'corpoCima' | 'fioCima' | 'anelCima'][] = [[novo('path', { fill: cheio.corpo }), 'corpo']]
  const temFio = !miudo && forma.aneis.some((a) => a.cor === 'fio')
  if (temFio) partes.push([novo('path', { fill: cheio.fio }), 'fio'])
  partes.push([novo('path', { fill: cheio.anel }), 'anel'])
  let vaoDaCabeca: Element | undefined
  if (forma.cima) {
    partes.push([novo('path', risco), 'vao'])
    if (forma.cabeca) vaoDaCabeca = novo('path', { ...risco, d: VAO_DA_CABECA })
    partes.push([novo('path', { fill: cheio.corpo }), 'corpoCima'])
    if (temFio) partes.push([novo('path', { fill: cheio.fio }), 'fioCima'])
    partes.push([novo('path', { fill: cheio.anel }), 'anelCima'])
  }
  let cabeca: Element | undefined, lingua: Element | undefined
  if (forma.cabeca) {
    cabeca = novo('g', {})
    if (!miudo) lingua = novo('path', { d: 'M4 0h2.8m1.1-.9L6.8 0l1.1.9', fill: 'none', stroke: 'var(--color-anel)', 'stroke-width': '.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, cabeca)
    novo('path', { d: desenhoDaCabeca(forma.cabeca.gola), fill: cheio.corpo }, cabeca)
    if (!miudo) for (const y of ['-1.45', '1.45']) novo('circle', { cx: '2.3', cy: y, r: '.55', fill: cheio.fio }, cabeca)
  }
  const antes: Record<string, string> = {}
  const por = (el: Element, atributo: string, chave: string, valor: string) => {
    if (antes[chave] === valor) return
    antes[chave] = valor
    el.setAttribute(atributo, valor)
  }
  return (p: number) => {
    const q = quadro(p)
    for (const [el, nome] of partes) por(el, 'd', nome, q[nome])
    if (!cabeca) return
    por(cabeca, 'transform', 'cabeca', q.cabeca || 'scale(0)')
    if (vaoDaCabeca) por(vaoDaCabeca, 'transform', 'vaoDaCabeca', q.cabeca || 'scale(0)')
    if (!lingua) return
    const fora = linguaDeFora && p > 0.9 ? 1 : q.lingua
    por(lingua, 'transform', 'lingua', `translate(${((fora - 1) * 4).toFixed(2)} 0)`)
  }
}
