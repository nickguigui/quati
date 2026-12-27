// A logo do botão do menu sai de um número só. As molas passam de 0 e de 1, e podem parar em qualquer altura.

import { expect, it } from 'vitest'
import { preparar } from '../src/marca/cobra'

const quadro = preparar()

it('em 0 são três pontinhos soltos, sem nada da cobra', () => {
  const { corpo, cabeca, lingua, ...resto } = quadro(0)
  expect(corpo.match(/M/g)).toHaveLength(3)
  expect(cabeca).toBe('scale(0)')
  expect(lingua).toBe(0)
  expect(Object.values(resto).join('')).toBe('')
})

it('em 1 é a cobra inteira, com cinco anéis e a língua para dentro', () => {
  const q = quadro(1)
  expect(q.corpo.match(/M/g)).toHaveLength(1)
  expect(q.anel.match(/M/g)).toHaveLength(5)
  expect(q.fio.match(/M/g)).toHaveLength(5)
  expect(q.cabeca).toContain('scale(1)')
  expect(q.lingua).toBe(0)
})

it('nenhuma altura do caminho dá um desenho quebrado', () => {
  for (let p = -0.3; p < 1.4; p += 0.01) expect(Object.values(quadro(p)).join(' ')).not.toMatch(/NaN|Infinity|undefined|e-/)
})
