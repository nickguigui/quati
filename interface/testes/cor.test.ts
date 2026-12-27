// A cor que a pessoa escolhe dá para ler em todo estilo, no claro e no escuro, e continua sendo a mesma cor.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contraste, deHsl, legivel, paraHsl } from '../src/pecas/cor'

/** O que a WCAG pede para texto. */
const PARA_LER = 4.5
const ESTILOS = join(import.meta.dirname, '../src/estilos')
const css = readdirSync(ESTILOS).filter((a) => a.endsWith('.css')).map((a) => [a, readFileSync(join(ESTILOS, a), 'utf8')] as const)
/** Os três fundos de cada estilo e tema, como estão escritos em `estilos/`. */
const FUNDOS = css.flatMap(([arquivo, texto]) =>
  [...texto.matchAll(/--color-fundo: (#\w{6});\s*--color-superficie: (#\w{6});\s*--color-campo: (#\w{6});/g)].map(([, ...cores], i) => [`${arquivo} ${i + 1}`, cores as string[]] as const),
)
const CORES = [0, 0.35, 0.7, 1].flatMap((saturacao) => Array.from({ length: 24 }, (_, i) => [0.05, 0.3, 0.5, 0.7, 0.95].map((claridade) => deHsl({ matiz: i * 15, saturacao, claridade }))).flat())

/** Quanto dois matizes estão longe, dando a volta. */
const longe = (a: number, b: number) => 180 - Math.abs(180 - (Math.abs(a - b) % 360))
/** O passo de um `#rrggbb` é grande nas cores quase pretas, quase brancas ou quase cinza: ali o matiz treme sozinho. */
const tremor = (cor: string) => {
  const canais = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16))
  return 60 / Math.max(1, Math.max(...canais) - Math.min(...canais))
}

it('o teste conhece os fundos de todos os estilos', () => {
  expect(FUNDOS.length).toBeGreaterThanOrEqual(3)
  expect(FUNDOS.length).toBe(css.flatMap(([, t]) => t.match(/--color-campo:/g) ?? []).length)
})

describe.each(FUNDOS)('%s', (_, fundos) => {
  it('toda cor dá para ler sobre os três fundos', () => {
    for (const cor of CORES) for (const f of fundos) expect(contraste(legivel(cor, fundos), f), `${cor} sobre ${f}`).toBeGreaterThanOrEqual(PARA_LER)
  })
  it('só a claridade muda', () => {
    for (const cor of CORES) {
      const [antes, depois] = [paraHsl(cor), paraHsl(legivel(cor, fundos))]
      if (antes.saturacao === 0) expect(depois.saturacao, cor).toBe(0)
      else if (tremor(cor) < 1) expect(longe(antes.matiz, depois.matiz), cor).toBeLessThanOrEqual(2 * tremor(legivel(cor, fundos)) + 1)
    }
  })
  it('muda só o que falta, e não mexe na que já serve', () => {
    for (const cor of CORES) {
      const nova = legivel(cor, fundos)
      if (fundos.every((f) => contraste(cor, f) >= PARA_LER)) expect(nova).toBe(cor)
      else expect(Math.min(...fundos.map((f) => contraste(nova, f))), cor).toBeLessThan(PARA_LER + 0.35)
    }
  })
})

it('a conta do contraste é a da WCAG', () => {
  expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5)
  expect(contraste('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  expect(contraste('#ff0000', '#ff0000')).toBe(1)
})

it('ida e volta entre os jeitos de escrever a cor', () => {
  for (const cor of ['#000000', '#ffffff', '#808080', '#ad4118', '#2f6fde', '#00ff7f', '#7fffd4']) expect(deHsl(paraHsl(cor))).toBe(cor)
})

it('com fundos que se contradizem, fica o melhor que existe', () => {
  const fundos = ['#ffffff', '#777777', '#000000']
  const pior = (cor: string) => Math.min(...fundos.map((f) => contraste(cor, f)))
  expect(pior(legivel('#777777', fundos))).toBeGreaterThan(pior('#777777'))
})
