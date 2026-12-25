// Os textos: toda chave existe em todo idioma, com as formas de plural e as variáveis certas, e
// nenhum texto fica escrito no código.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'
import { escolherIdioma, IDIOMAS, montar, type Texto } from '../src/textos/montar'
import type { Idioma } from '../src/ponte/tipos'

const IDIOMAS_DIR = join(import.meta.dirname, '../../idiomas')
const SRC = join(import.meta.dirname, '../src')
const ler = (idioma: string): Record<string, Texto> => JSON.parse(readFileSync(join(IDIOMAS_DIR, `${idioma}.json`), 'utf8'))
const prontos = readdirSync(IDIOMAS_DIR).filter((a) => a.endsWith('.json')).map((a) => a.slice(0, -5) as Idioma)
const modelo = ler('pt-BR')
const frases = (t: Texto) => (typeof t === 'string' ? [t] : Object.values(t))
const variaveis = (frase: string) => [...new Set([...frase.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort()
const numero = (n: number) => String(n)

const arquivos = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((a) => /\.tsx?$/.test(a) && !a.startsWith('estilos'))
const codigo = new Map(arquivos.map((a) => [a, readFileSync(join(SRC, a), 'utf8')]))

describe.each(prontos)('%s', (idioma) => {
  const textos = ler(idioma)

  it('é um idioma do app', () => expect(IDIOMAS).toContain(idioma))

  it('tem as mesmas chaves do pt-BR, e nenhuma vazia', () => {
    expect(Object.keys(textos).sort()).toEqual(Object.keys(modelo).sort())
    for (const [chave, t] of Object.entries(textos)) for (const f of frases(t)) expect(f.trim(), chave).not.toBe('')
  })

  it('tem todas as formas de plural que o idioma usa, e só elas', () => {
    const formas = new Intl.PluralRules(idioma).resolvedOptions().pluralCategories.toSorted()
    for (const [chave, t] of Object.entries(textos)) {
      expect(typeof t, chave).toBe(typeof modelo[chave])
      if (typeof t !== 'string') expect(Object.keys(t).sort(), chave).toEqual(formas)
    }
  })

  it('usa as mesmas variáveis do pt-BR em cada frase', () => {
    for (const [chave, t] of Object.entries(textos)) {
      const certas = variaveis(frases(modelo[chave]!)[0]!)
      for (const f of frases(t)) expect(variaveis(f), `${chave}: ${f}`).toEqual(certas)
    }
  })
})

describe('chaves e código', () => {
  const tudo = [...codigo.values()].join('\n')

  it('toda chave do arquivo é usada', () => {
    // As montadas por partes: `f.${id}.nome`, `pacote.${p}_nota`…
    const partes = [...tudo.matchAll(/`([a-z]+\.[^`]*\$\{[^`]*)`/g)].map((m) => new RegExp('^' + m[1]!.replace(/[.]/g, '\\.').replace(/\$\{[^}]*\}/g, '\\w+') + '$'))
    const sobrando = Object.keys(modelo).filter((c) => !tudo.includes(`'${c}'`) && !partes.some((p) => p.test(c)))
    expect(sobrando).toEqual([])
  })

  it('toda variável do texto recebe um valor onde ele é usado', () => {
    for (const [chave, t] of Object.entries(modelo)) {
      for (const v of variaveis(frases(t)[0]!)) {
        const usos = [...tudo.matchAll(new RegExp(`'${chave.replace('.', '\\.')}'[^\\n]{0,120}`, 'g'))].map((m) => m[0])
        for (const uso of usos) expect(uso, `${chave} sem {${v}}`).toMatch(new RegExp(`\\b${v}\\b`))
      }
    }
  })
})

/** Texto que a pessoa leria: entre as marcas do JSX, em atributos falados, ou com acento em qualquer lugar. */
function textosFixos(nome: string, fonte: string) {
  const achados: string[] = []
  const LIDOS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'nome', 'titulo', 'nota', 'rotulo'])
  const temLetra = (s: string) => /\p{L}/u.test(s)
  const olhar = (no: any, pai?: any) => {
    if (!no || typeof no !== 'object') return
    if (Array.isArray(no)) return no.forEach((n) => olhar(n, pai))
    if (no.type === 'JSXText' && temLetra(no.value)) achados.push(no.value.trim())
    if (no.type === 'JSXAttribute' && LIDOS.has(no.name.name) && no.value?.type === 'Literal' && temLetra(no.value.value)) achados.push(no.value.value)
    if (no.type === 'Literal' && typeof no.value === 'string' && /[à-ÿ]/i.test(no.value)) achados.push(no.value)
    if (no.type === 'TemplateElement' && /[à-ÿ]/i.test(no.value.raw)) achados.push(no.value.raw)
    if (no.type === 'JSXExpressionContainer' && pai?.type === 'JSXElement' && no.expression.type === 'Literal' && temLetra(String(no.expression.value))) achados.push(no.expression.value)
    for (const [c, v] of Object.entries(no)) if (c !== 'type') olhar(v, no)
  }
  olhar(parseSync(nome, fonte).program)
  return achados
}

describe('texto fixo', () => {
  it('o próprio teste enxerga um', () => {
    expect(textosFixos('a.tsx', `const a = <p title="Olá">Oi {'tudo'}</p>`)).toEqual(expect.arrayContaining(['Olá', 'Oi', 'tudo']))
  })
  it.each(arquivos)('%s', (a) => expect(textosFixos(a, codigo.get(a)!).filter((s) => s !== 'Quati')).toEqual([]))
  it('nenhum HTML vindo de texto', () => {
    for (const [a, c] of codigo) expect(c, a).not.toMatch(/dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write|\beval\(/)
  })
})

describe('montar', () => {
  it('escolhe o plural', () => {
    const t = modelo['abas.titulo']!
    expect(montar(t, { n: 1 }, 'pt-BR', numero)).toBe('1 aba')
    expect(montar(t, { n: 2 }, 'pt-BR', numero)).toBe('2 abas')
    const ru = { one: '{n} вкладка', few: '{n} вкладки', many: '{n} вкладок', other: '{n} вкладки' }
    expect([1, 3, 5, 21].map((n) => montar(ru, { n }, 'ru', numero))).toEqual(['1 вкладка', '3 вкладки', '5 вкладок', '21 вкладка'])
  })
  it('não troca variável que veio dentro de um texto de site', () => {
    expect(montar('{a} e {b}', { a: '{b}', b: 'x' }, 'pt-BR', numero)).toBe('{b} e x')
  })
  it('idioma do sistema, e inglês fora da lista', () => {
    expect(escolherIdioma('sistema', ['pt-PT'])).toBe('pt-BR')
    expect(escolherIdioma('sistema', ['de-AT', 'pt-BR'])).toBe('de')
    expect(escolherIdioma('sistema', ['ja-JP', 'pt-BR'])).toBe('en')
    expect(escolherIdioma('sistema', [])).toBe('en')
    expect(escolherIdioma('ru', ['pt-BR'])).toBe('ru')
  })
})
