// O que vai no app. Precisa de `npm run build` antes.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const DIST = join(import.meta.dirname, '../dist')
const ESTILO = join(import.meta.dirname, '../src')
const montado = existsSync(join(DIST, 'assets'))

describe('leve', () => {
  it('nada anima fora de transform e opacity, nem usa vidro do CSS', () => {
    for (const a of readdirSync(ESTILO, { recursive: true, encoding: 'utf8' }).filter((a) => /\.(css|tsx?)$/.test(a) && !a.replaceAll('\\', '/').startsWith('vidro/components/'))) {
      const c = readFileSync(join(ESTILO, a), 'utf8')
      expect(c, a).not.toMatch(/backdrop-filter|backdrop-blur|\bfilter:|transition-all|@keyframes/)
    }
  })
})

describe.skipIf(!montado)('pacote montado', () => {
  const arquivos = montado ? readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((a) => /\.\w+$/.test(a)) : []
  const texto = arquivos.filter((a) => /\.(html|js|css)$/.test(a)).map((a) => [a, readFileSync(join(DIST, a), 'utf8')] as const)

  it('não leva o simulador', () => {
    expect(arquivos.join()).not.toContain('simulador')
    for (const [a, c] of texto) expect(c, a).not.toMatch(/SIMULADOR-DO-QOTO|__sim\b|site-simulado/)
  })
  it('cabe na CSP: nenhum script embutido, nada da internet', () => {
    const html = texto.find(([a]) => a === 'index.html')![1]
    for (const [, atributos, dentro] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      expect(atributos).toContain('src=')
      expect(dentro.trim()).toBe('')
    }
    for (const [a, c] of texto) if (!a.endsWith('.js')) expect(c, a).not.toMatch(/(src|href)="https?:|url\(["']?(https?:|data:)/)
  })
})
