// O que fica ligado o tempo todo: os eventos do motor e as teclas.

import { abaNova, voltar } from './acoes'
import { abaAtual, abas, aoCair, aoChegarIcone, aoMudarAbas, aoMudarPagina, avancar, fechar, recarregar } from './estado/abas'
import { avisar } from './estado/avisos'
import { aoChegar } from './estado/eventos'
import { ligarFuncao } from './estado/funcoes'
import { funcaoLigada } from './estado/ligadas'
import { aoPedir, tirarPedido } from './estado/pedidos'
import { fecharDeCima } from './estado/pilha'
import { silencioso } from './estado/silencioso'
import { mudarMargens } from './estado/tela'
import { paginas } from './ponte/paginas'

export function ouvirMotor() {
  aoChegar('margens', mudarMargens)
  aoChegar('abas', aoMudarAbas)
  aoChegar('pagina', aoMudarPagina)
  aoChegar('icone', aoChegarIcone)
  aoChegar('caiu', aoCair)
  aoChegar('pedido', aoPedir)
  aoChegar('pedidoCancelado', (e) => tirarPedido(e.pedido))
  aoChegar('voltar', () => void voltar())
  aoChegar('silencioso', ({ ligado }) => silencioso.mudar({ ligado }))

  // O motor não sabe o que está desligado. Quem recusa é a interface, e conta para a pessoa.
  const recusadas = new Set<number>()
  aoChegar('baixa', (e) => {
    if (e.estado !== 'andando' || funcaoLigada('downloads') || recusadas.has(e.id)) return
    recusadas.add(e.id)
    void paginas.baixaCancelar(e.id).catch(() => {})
    avisar('downloads.desligado', { anonimo: e.anonima, dados: { nome: e.nome }, acao: { chave: 'geral.ligar', aoTocar: () => void ligarFuncao('downloads', true) } })
  })
  // O arquivo espera: ao ligar, o player pergunta se chegou algum.
  aoChegar('arquivoRecebido', () => {
    if (!funcaoLigada('player_html')) avisar('player.desligado', { fica: true, acao: { chave: 'geral.ligar', aoTocar: () => void ligarFuncao('player_html', true) } })
  })
}

export function ouvirTeclado() {
  const comCtrl: Record<string, () => void> = {
    r: recarregar,
    l: () => document.querySelector<HTMLInputElement>('[data-campo] input')?.focus(),
    t: () => funcaoLigada('abas') && abaNova(),
    w: () => {
      const aba = abaAtual()
      if (aba && abas.ler().vista === 'pagina') fechar(aba.id)
    },
  }
  addEventListener('keydown', (e) => {
    const acao =
      e.key === 'Escape' ? fecharDeCima
      : e.key === 'F5' ? recarregar
      : e.altKey && e.key === 'ArrowLeft' ? voltar
      : e.altKey && e.key === 'ArrowRight' ? avancar
      : (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey ? comCtrl[e.key.toLowerCase()]
      : undefined
    if (!acao) return
    // Sem isto, o motor recarregaria a interface em vez da página.
    e.preventDefault()
    void acao()
  })
  // O menu do motor oferece recarregar e voltar da interface. Nos campos, é ele que tem copiar e colar.
  addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).closest('input')) e.preventDefault()
  })
}
