// O que o Rust manda e recebe. Os nomes seguem o FASE-1.md.

import type { TipoDeSom } from '../sons/conjuntos'

export type Idioma = 'pt-BR' | 'en' | 'es' | 'fr' | 'de' | 'ru'
export type Animacoes = 'completas' | 'reduzidas' | 'desligadas'
export type Busca = 'duckduckgo' | 'google'
export type Pacote = 'simples' | 'completo' | 'zen'
export type Tema = 'sistema' | 'claro' | 'escuro' | 'horario'
/** Minutos do dia, de 0 a 1439. Pode virar o dia. */
export type Noite = { de: number; ate: number }
export type Estilo = 'vidro' | 'console' | 'pontos' | 'estudio'
/** `volume` vai de 0 a 100. Quem liga o som inteiro é a função `efeitos_sonoros`. */
export type Sons = { volume: number; abas: boolean; menus: boolean; botoes: boolean; chaves: boolean; tema: boolean }

export type Config = {
  idioma: 'sistema' | Idioma
  busca: Busca
  animacoes: Animacoes
  modo: 'navegador' | 'player'
  tema: Tema
  noite: Noite
  estilo: Estilo
  /** `auto`: o app mede e decide. */
  vidro: 'auto' | 'ligado' | 'simples'
  destaque: 'padrao' | `#${string}`
  barra: 'dividida' | 'cima' | 'baixo'
  organizacao: 'classica' | 'enxuta'
  sons: Sons
  primeiraVez: boolean
}

export type Funcao = {
  id: string
  ligada: boolean
  disponivel: boolean
  depende: string[]
  pacotes: Pacote[]
}

export type Favorito = { id: number; url: string; titulo: string; criado: number }
export type Visita = { id: number; url: string; titulo: string; quando: number }
export type EstadoDaBaixa = 'andando' | 'pronta' | 'falhou' | 'cancelada'
export type Baixa = { id: number; nome: string; url: string; recebido: number; total: number; estado: EstadoDaBaixa; quando: number }
export type Recente = { id: string; nome: string; aberto: number; aba?: number }
/** O MP3 da pessoa no lugar de um som. `nome` é o do arquivo, e pode vir vazio. */
export type SomMeu = { tipo: TipoDeSom; nome: string }
export type AbaGuardada = { url: string; titulo: string; ativa: boolean }

export type Margens = { cima: number; baixo: number; esquerda: number; direita: number; teclado: number }
export type Retangulo = [x: number, y: number, largura: number, altura: number]

export type Especie = 'aviso' | 'confirma' | 'pergunta' | 'sairDaPagina' | 'camera' | 'microfone' | 'cameraMicrofone' | 'local' | 'externo'

export type EventoPagina = {
  tipo: 'pagina'
  aba: number
  url: string
  titulo?: string
  podeVoltar?: boolean
  podeAvancar?: boolean
  carregando?: boolean
  progresso?: number
  segura?: boolean
  anonima?: boolean
  erro?: string | null
  /** Só no Windows. No Android, o WebView não diz se a página toca som. */
  som?: boolean
}
export type EventoPedido = { tipo: 'pedido'; pedido: number; aba: number; origem: string; especie: Especie; texto?: string | null; valor?: string | null }
export type EventoBaixa = Omit<Baixa, 'quando'> & { tipo: 'baixa'; aba?: number; anonima: boolean }

export type Evento =
  | ({ tipo: 'margens' } & Margens)
  | { tipo: 'abas'; ativa: number; lista: number[] }
  | EventoPagina
  | { tipo: 'icone'; aba: number; dados: string }
  | EventoPedido
  | { tipo: 'pedidoCancelado'; pedido: number }
  | EventoBaixa
  | { tipo: 'arquivoRecebido' }
  | { tipo: 'voltar' }
  /** Só quando o sentido muda. */
  | { tipo: 'rolagem'; aba: number; sentido: 'baixo' | 'cima' | 'topo' }
  | { tipo: 'silencioso'; ligado: boolean }
  | { tipo: 'telaCheia'; ligada: boolean; dominio: string }
  | { tipo: 'caiu'; aba: number; quebrou: boolean }

export type Informacoes = { sistema?: string; aparelho?: string; motor?: string; reabriu?: boolean; silencioso?: boolean }
