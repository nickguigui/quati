import { describe, expect, it } from 'vitest'
import { maquina, naBarra } from '../src/estado/endereco'

const SEM_NOME = 'Página sem nome'
const barra = (parte: Partial<Parameters<typeof naBarra>[0]>) => naBarra({ arquivo: null, url: '', titulo: 'banco.com.br', contou: true, ...parte }, SEM_NOME)

it('o domínio é o de verdade', () => {
  expect(maquina('https://banco.com.br@golpe.exemplo:8443/banco.com.br')).toBe('golpe.exemplo:8443')
  expect(maquina('blob:https://golpe.exemplo/3f2a')).toBe('golpe.exemplo')
  for (const nada of ['', 'about:blank', 'data:text/html,banco.com.br', 'blob:null/3f2a']) expect(maquina(nada)).toBe('')
})

describe('a barra', () => {
  it.each([
    ['https://golpe.exemplo/', 'golpe.exemplo'],
    ['blob:https://golpe.exemplo/3f2a', 'golpe.exemplo'],
    ['about:blank', 'about:blank'],
    ['data:text/html,x', 'data:text/html,x'],
    ['', SEM_NOME],
  ])('em %s, não mostra o título no lugar do domínio', (url, certo) => expect(barra({ url })).toBe(certo))

  it('enquanto o motor não fala, mostra o que a pessoa pediu', () => expect(barra({ titulo: 'receita de bolo', contou: false })).toBe('receita de bolo'))

  it('no arquivo do aparelho, mostra o nome dele', () => expect(barra({ arquivo: 'jogo.html', url: 'https://0f.local.qoto.invalid/jogo.html' })).toBe('jogo.html'))
})
