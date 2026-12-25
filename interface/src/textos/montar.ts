import type { Config, Idioma } from '../ponte/tipos'

export const IDIOMAS: Idioma[] = ['pt-BR', 'en', 'es', 'fr', 'de', 'ru']

/** Uma frase, ou uma por forma de plural. A variável `{n}` escolhe a forma. */
export type Texto = string | Partial<Record<Intl.LDMLPluralRule, string>>

/** O idioma do sistema, se estiver na lista. Fora dela, inglês. */
export function escolherIdioma(escolha: Config['idioma'], doSistema: readonly string[]): Idioma {
  if (escolha !== 'sistema') return escolha
  const base = (doSistema[0] ?? 'en').toLowerCase().split('-')[0]
  return IDIOMAS.find((i) => i.toLowerCase().split('-')[0] === base) ?? 'en'
}

const plurais = new Map<Idioma, Intl.PluralRules>()

export function montar(texto: Texto, dados: Record<string, string | number> = {}, idioma: Idioma, numero: (n: number) => string): string {
  let frase = texto
  if (typeof frase !== 'string') {
    let regra = plurais.get(idioma)
    if (!regra) plurais.set(idioma, (regra = new Intl.PluralRules(idioma)))
    frase = frase[regra.select(Number(dados.n))] ?? frase.other ?? ''
  }
  // Uma passada só: um título de site com `{nome}` dentro não vira variável.
  return frase.replace(/\{(\w+)\}/g, (inteiro, nome: string) => {
    const valor = dados[nome]
    return valor === undefined ? inteiro : typeof valor === 'number' ? numero(valor) : valor
  })
}
