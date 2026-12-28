// O banco só tem endereços, e o motor só tem a ordem em que as abas abriram. Se a interface recomeçar, é por
// esta nota que ela sabe quem é quem e onde estava. São só números, que perdem o sentido quando o motor
// começa do zero: nenhum endereço nem título, para a aba anônima não deixar rastro.

import type { AbaGuardada } from '../ponte/tipos'

export type Nota = {
  /** As abas na ordem da tela, pelo número delas no motor. 0 está dormindo; negativa não vai para o banco. */
  ordem: number[]
  /** Para onde Avançar leva, na tela inicial. */
  atual: number
  /** A tela inicial estava anônima. */
  anonimo: boolean
  /** O `resumo` do que foi para o banco junto com ela. Se não bater, a gravação não chegou lá. */
  banco: number
}

const NOTA = 'ordem_das_abas'
/** Sem a nota, só a ordem pode sair trocada. Um erro nela não pode impedir as abas de voltar nem de ir para o banco. */
function semErro<T>(f: () => T) {
  try {
    return f()
  } catch {
    return null
  }
}
export const anotar = (nota: Nota) => semErro(() => localStorage.setItem(NOTA, JSON.stringify(nota)))
export const lerNota = () => semErro(() => JSON.parse(localStorage.getItem(NOTA) ?? 'null') as Nota | null)
export const rasgarNota = () => void semErro(() => localStorage.removeItem(NOTA))

/** O banco guarda o endereço sem usuário e senha. */
export function comoNoBanco(url: string) {
  try {
    return Object.assign(new URL(url), { username: '', password: '' }).href
  } catch {
    return url
  }
}

/** Um número que muda se algum endereço mudar. */
export function resumo(guardadas: readonly AbaGuardada[]) {
  let n = 0
  for (const { url } of guardadas) for (const letra of comoNoBanco(url) + ' ') n = (n * 31 + letra.codePointAt(0)!) | 0
  return n
}
