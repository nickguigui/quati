// O MP3 da pessoa. O Rust guarda o arquivo; aqui ele toma o lugar do som, ou sai com o motivo.

import { avisar, avisarErro } from '../estado/avisos'
import { criarLoja } from '../estado/loja'
import { app, codigoDoErro } from '../ponte/app'
import type { SomMeu } from '../ponte/tipos'
import type { Recusa } from './arquivo'
import type { TipoDeSom } from './conjuntos'

type Nomes = Partial<Record<TipoDeSom, string>>

/** O nome do arquivo de cada som trocado, vazio se o Rust não o tem. A tela lê daqui, sem trazer os sons junto. */
export const meus = criarLoja<{ nomes: Nomes }>({ nomes: {} })

/** O Rust recusa antes de guardar, e com um código que fala de outros arquivos. */
const DO_RUST: Partial<Record<string, Recusa>> = { arquivo_grande: 'grande', arquivo_recusado: 'ruim' }

/** Muda quando a função desliga: o que ainda estava a caminho não entra mais. */
let vez = 0

function nomear(tipo: TipoDeSom, nome?: string) {
  const { [tipo]: _, ...resto } = meus.ler().nomes
  meus.mudar({ nomes: nome === undefined ? resto : { ...resto, [tipo]: nome } })
}

const recusar = (motivo: Recusa) => avisar(`sons.recusa_${motivo}`)
const trocar = async (tipo: TipoDeSom, dados: ArrayBuffer | null) => (await import('.')).trocarSom(tipo, dados)

async function por({ tipo, nome }: SomMeu, minha: number) {
  if (minha !== vez) return
  const dados = await app.somLer(tipo)
  if (minha !== vez) return
  const resposta = await trocar(tipo, dados)
  if (minha !== vez) return
  if (resposta === 'ok') return nomear(tipo, nome)
  // `trocarSom` já devolveu o original. O Rust esquece o arquivo e devolve o de antes, se havia: ele só guarda
  // um, então dois recusados seguidos acabam no original.
  nomear(tipo)
  recusar(resposta)
  const deAntes = (await app.somRemover(tipo, true)).find((s) => s.tipo === tipo)
  if (deAntes) await por(deAntes, minha)
}

export async function escolherMeu(tipo: TipoDeSom) {
  const minha = vez
  try {
    const novo = await app.somEscolher(tipo)
    if (novo) await por(novo, minha)
  } catch (e) {
    const motivo = DO_RUST[codigoDoErro(e)]
    if (motivo) recusar(motivo)
    else avisarErro(e)
  }
}

export async function voltarAoOriginal(tipo: TipoDeSom) {
  try {
    await app.somRemover(tipo)
    await trocar(tipo, null)
    nomear(tipo)
  } catch (e) {
    avisarErro(e)
  }
}

/** Traz os que a pessoa já escolheu. Devolve como esquecer. Até um chegar, toca o original. */
export function trazerMeus() {
  const minha = ++vez
  void app.sonsListar().then(async (lista) => {
    // Um de cada vez, para não segurar a tela. O que falhar não impede os outros.
    for (const som of lista) await por(som, minha).catch(avisarErro)
  }, avisarErro)
  return () => {
    vez++
    meus.mudar({ nomes: {} })
  }
}
