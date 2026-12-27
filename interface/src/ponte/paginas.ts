// Os comandos do plugin que controla os WebViews dos sites.

import { Channel, invoke } from '@tauri-apps/api/core'
import type { Evento, Informacoes, Margens, Retangulo } from './tipos'

const p = <T = unknown>(comando: string, dados: Record<string, unknown> = {}) => invoke<T>('plugin:paginas|' + comando, dados)

export const paginas = {
  ouvir(aoChegar: (evento: Evento) => void) {
    return p<Margens & { ativa: number; lista: number[] }>('ouvir', { canal: new Channel<Evento>(aoChegar) })
  },
  informacoes: () => p<Informacoes>('informacoes'),
  /** Sempre em segundo plano: quem decide o que aparece é `trocar`. */
  abrir: (url: string, anonima: boolean) => p<{ aba: number }>('abrir', { url, anonima, fundo: true }),
  trocar: (aba: number) => p('trocar', { aba }),
  fechar: (aba: number) => p('fechar', { aba }),
  navegar: (aba: number, url: string) => p('navegar', { aba, url }),
  voltar: (aba: number) => p<{ voltou: boolean }>('voltar', { aba }),
  avancar: (aba: number) => p('avancar', { aba }),
  recarregar: (aba: number) => p('recarregar', { aba }),
  parar: (aba: number) => p('parar', { aba }),
  suspender: (aba: number) => p('suspender', { aba }),
  foto: (aba: number, largura: number) => p<{ foto?: string }>('foto', { aba, largura }),
  responder: (pedido: number, sim: boolean, texto?: string) => p('responder', { pedido, sim, texto }),
  layout: (cima: number, baixo: number) => p('layout', { cima, baixo }),
  areas: (retangulos: Retangulo[]) => p('areas', { modo: 'cheia', retangulos }),
  /** O que os sites veem em `prefers-color-scheme`. `null` segue o aparelho. */
  tema: (escuro: boolean | null) => p('tema', { escuro }),
  barraDoSistema: (escura: boolean) => p('barra_do_sistema', { escura }),
  esconderMiniatura: (sim: boolean) => p('esconder_miniatura', { sim }),
  menuAbrir: (tecnica: 'foto' | 'foto-pronta') => p<{ foto?: string }>('menu_abrir', { tecnica, retangulo: [0, 0, 0, 0] }),
  menuFechar: () => p('menu_fechar'),
  baixaCancelar: (id: number) => p('baixa_cancelar', { id }),
  baixaAbrir: (id: number) => p('baixa_abrir', { id }),
  motorAtualizar: () => p('motor_atualizar'),
  limparDados: () => p('limpar_dados'),
  sair: () => p('sair'),
}
