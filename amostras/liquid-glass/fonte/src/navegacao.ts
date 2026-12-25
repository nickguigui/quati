/** `inicio`, o nome de um site da amostra ou `busca:` com o que foi digitado. */
export type Pagina = string
type Aba = { id: number; historico: Pagina[]; posicao: number }
/** O que está aberto por cima da tela. Só um por vez. */
export type Camada = 'menu' | 'abas' | 'ajustes' | 'medidas'
export type Navegacao = { abas: Aba[]; ativa: number; proxima: number; camada: Camada | null }

export type Passo =
  | { tipo: 'abrir'; pagina: Pagina }
  | { tipo: 'voltar' }
  | { tipo: 'avancar' }
  | { tipo: 'inicio' }
  | { tipo: 'nova' }
  | { tipo: 'fechar' }
  | { tipo: 'trocar'; id: number }
  | { tipo: 'camada'; qual: Camada; aberta: boolean }

export const COMECO: Navegacao = { abas: [{ id: 1, historico: ['inicio'], posicao: 0 }], ativa: 1, proxima: 2, camada: null }

export const abaAtiva = (n: Navegacao) => n.abas.find((a) => a.id === n.ativa) ?? n.abas[0]
export const paginaDaAba = (a: Aba) => a.historico[a.posicao]

/** Quantos passos o Voltar ainda tem antes de sair: a camada aberta e as páginas para trás. */
export const passosParaTras = (n: Navegacao) => abaAtiva(n).posicao + (n.camada ? 1 : 0)

export function andar(n: Navegacao, passo: Passo): Navegacao {
  const aba = abaAtiva(n)
  const naAba = (parte: Partial<Aba>): Navegacao => ({ ...n, camada: null, abas: n.abas.map((a) => (a.id === aba.id ? { ...a, ...parte } : a)) })
  switch (passo.tipo) {
    case 'abrir':
      if (paginaDaAba(aba) === passo.pagina) return { ...n, camada: null }
      return naAba({ historico: [...aba.historico.slice(0, aba.posicao + 1), passo.pagina], posicao: aba.posicao + 1 })
    case 'voltar':
      if (n.camada) return { ...n, camada: null }
      return aba.posicao > 0 ? naAba({ posicao: aba.posicao - 1 }) : n
    case 'avancar':
      return aba.posicao < aba.historico.length - 1 ? naAba({ posicao: aba.posicao + 1 }) : n
    // Volta ao começo da aba: assim, na tela inicial, o Voltar do Android sempre sai.
    case 'inicio':
      return naAba({ posicao: 0 })
    case 'nova':
      return { ...n, abas: [...n.abas, { id: n.proxima, historico: ['inicio'], posicao: 0 }], ativa: n.proxima, proxima: n.proxima + 1 }
    case 'fechar': {
      if (n.abas.length === 1) return n
      const i = n.abas.indexOf(aba)
      const abas = n.abas.filter((a) => a !== aba)
      return { ...n, abas, ativa: abas[Math.max(0, i - 1)].id }
    }
    case 'trocar':
      return { ...n, ativa: passo.id }
    case 'camada':
      if (passo.aberta) return { ...n, camada: passo.qual }
      return n.camada === passo.qual ? { ...n, camada: null } : n
  }
}
