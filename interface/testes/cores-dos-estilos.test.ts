// Os desenhos da escolha de estilo mostram as cores de verdade: se o estilo mudar, o desenho muda junto.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CORES } from '../src/pecas/coresDosEstilos'
import type { Estilo } from '../src/ponte/tipos'

const ler = (arquivo: string) => readFileSync(join(import.meta.dirname, '../src/estilos', arquivo), 'utf8')
/** O que está entre as chaves que abrem depois de `comeco`. */
function dentro(css: string, comeco: string) {
  const i = css.indexOf(comeco)
  expect(i, comeco).toBeGreaterThanOrEqual(0)
  let fundo = 0
  const abre = css.indexOf('{', i)
  for (let f = abre; ; f++) {
    if (css[f] === '{') fundo++
    if (css[f] === '}' && !--fundo) return css.slice(abre + 1, f)
  }
}
const cores = (css: string) => Object.fromEntries([...css.matchAll(/--color-([a-z-]+): (#[0-9a-f]+);/g)].map((m) => [m[1]!, m[2]!]))

const tokens = ler('tokens.css')
const vidro = { claro: cores(dentro(tokens, '@theme static')), escuro: cores(dentro(tokens, '@variant escuro')) }
function doEstilo(estilo: Estilo) {
  if (estilo === 'vidro') return { claro: vidro.claro, escuro: { ...vidro.claro, ...vidro.escuro } }
  const css = dentro(ler(`${estilo}.css`), `:root[data-estilo='${estilo}'] {`)
  const claro = cores(css.slice(0, css.indexOf('@variant escuro')))
  return { claro, escuro: { ...claro, ...cores(dentro(css, '@variant escuro')) } }
}

describe.each(Object.keys(CORES) as Estilo[])('%s', (estilo) => {
  it.each(['claro', 'escuro'] as const)('%s', (tema) => expect(doEstilo(estilo)[tema]).toMatchObject(CORES[estilo][tema]))
})
