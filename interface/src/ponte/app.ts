// Os comandos do app: configurações, funções e o que fica guardado.

import { invoke } from '@tauri-apps/api/core'
import type { TipoDeSom } from '../sons/conjuntos'
import type { AbaGuardada, Baixa, Config, EventoBaixa, Favorito, Funcao, Pacote, Recente, SomMeu, Visita } from './tipos'

export const app = {
  configLer: () => invoke<Config>('config_ler'),
  configMudar: (campos: Partial<Config>) => invoke<Config>('config_mudar', campos),
  funcoesListar: () => invoke<Funcao[]>('funcoes_listar'),
  funcaoLigar: (id: string, ligada: boolean) => invoke<Funcao[]>('funcao_ligar', { id, ligada }),
  pacoteAplicar: (pacote: Pacote) => invoke<Funcao[]>('pacote_aplicar', { pacote }),
  funcoesPadrao: () => invoke<Funcao[]>('funcoes_padrao'),
  destino: (texto: string) => invoke<{ tipo: 'abrir' | 'pesquisar'; url: string }>('destino', { texto }),
  avisosLer: () => invoke<string[]>('avisos_ler'),

  favoritosListar: () => invoke<Favorito[]>('favoritos_listar'),
  favoritoCriar: (url: string, titulo: string) => invoke<Favorito>('favorito_criar', { url, titulo }),
  favoritoMudar: (id: number, campos: { url?: string; titulo?: string }) => invoke<Favorito>('favorito_mudar', { id, ...campos }),
  favoritoRemover: (id: number) => invoke<Favorito[]>('favorito_remover', { id }),

  historicoRegistrar: (url: string, titulo: string) => invoke('historico_registrar', { url, titulo }),
  historicoListar: (filtro: { busca?: string; antesDe?: number; limite: number }) => invoke<Visita[]>('historico_listar', filtro),
  historicoRemover: (id: number) => invoke('historico_remover', { id }),
  /** Sem `desde`, apaga tudo. */
  historicoLimpar: (desde?: number) => invoke('historico_limpar', { desde }),

  baixasRegistrar: ({ id, nome, url, recebido, total, estado, anonima }: EventoBaixa) =>
    invoke('baixas_registrar', { id, nome, url, recebido, total, estado, anonima }),
  baixasListar: () => invoke<Baixa[]>('baixas_listar'),
  baixaEsquecer: (id: number) => invoke('baixa_esquecer', { id }),

  abasGuardar: (abas: AbaGuardada[]) => invoke('abas_guardar', { abas }),
  abasLer: () => invoke<AbaGuardada[]>('abas_ler'),

  htmlEscolher: () => invoke<Recente | null>('html_escolher'),
  htmlPendente: () => invoke<Recente | null>('html_pendente'),
  recentesListar: () => invoke<Recente[]>('recentes_listar'),
  recenteAbrir: (id: string) => invoke<{ aba: number }>('recente_abrir', { id }),
  recenteRemover: (id: string) => invoke<Recente[]>('recente_remover', { id }),

  sonsListar: () => invoke<SomMeu[]>('sons_listar'),
  /** Abre o seletor e guarda o arquivo. Nada, se a pessoa desistiu. */
  somEscolher: (tipo: TipoDeSom) => invoke<SomMeu | null>('som_escolher', { tipo }),
  somLer: (tipo: TipoDeSom) => invoke<ArrayBuffer>('som_ler', { tipo }),
  /** `recusado`: a interface não aceitou o que acabou de entrar, e o de antes volta. */
  somRemover: (tipo: TipoDeSom, recusado = false) => invoke<SomMeu[]>('som_remover', { tipo, recusado }),
}

/** O Rust só devolve códigos. `falha_interna: detalhe` vira `falha_interna`. */
export const codigoDoErro = (e: unknown) => (typeof e === 'string' ? e.split(':')[0]!.trim() : 'falha_interna')
