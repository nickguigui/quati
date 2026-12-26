import { codigoDoErro } from '../ponte/app'
import type { Chave, Dados } from '../textos'
import { criarLoja } from './loja'
import { aberto } from './tela'

/** Guarda a chave, e não a frase: se o idioma mudar, o aviso muda junto. `anonimo` fala de algo que não pode deixar rastro. */
export type Aviso = { id: number; chave: Chave; dados?: Dados; acao?: { chave: Chave; aoTocar: () => void }; fica?: boolean; anonimo?: boolean }

/** `altura` é o que o aviso ocupa embaixo: as janelas abrem espaço, para ele não cobrir o que se toca. */
export const avisos = criarLoja<{ atual: Aviso | null; altura: number }>({ atual: null, altura: 0 })

let proximo = 1
/** Um por vez. O novo toma o lugar do anterior. */
export function avisar(chave: Chave, resto: Omit<Aviso, 'id' | 'chave'> = {}) {
  avisos.mudar({ atual: { id: proximo++, chave, ...resto } })
}
export function tirarAviso(id: number) {
  if (avisos.ler().atual?.id === id) avisos.mudar({ atual: null })
}

const ERROS = {
  endereco_recusado: 'erro.endereco_recusado',
  sem_suporte: 'erro.sem_suporte',
  aba_inexistente: 'erro.aba_inexistente',
  funcao_desligada: 'erro.funcao_desligada',
  funcao_indisponivel: 'erro.funcao_indisponivel',
  nao_encontrado: 'erro.nao_encontrado',
  favorito_repetido: 'erro.favorito_repetido',
  banco_indisponivel: 'erro.banco_indisponivel',
  sem_espaco: 'erro.sem_espaco',
  arquivo_recusado: 'erro.arquivo_recusado',
  arquivo_grande: 'erro.arquivo_grande',
  zip_invalido: 'erro.zip_invalido',
  zip_perigoso: 'erro.zip_perigoso',
  zip_grande: 'erro.zip_grande',
  zip_com_senha: 'erro.zip_com_senha',
  zip_sem_html: 'erro.zip_sem_html',
} as const satisfies Record<string, Chave>

export const chaveDoErro = (e: unknown): Chave => ERROS[codigoDoErro(e) as keyof typeof ERROS] ?? 'erro.falha_interna'
export function avisarErro(e: unknown) {
  // Este não se resolve tentando de novo: tem uma janela só dele, que explica e leva à atualização.
  if (codigoDoErro(e) === 'motor_antigo') aberto.mudar({ motorAntigo: true })
  else avisar(chaveDoErro(e))
}
