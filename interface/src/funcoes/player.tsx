import { useState } from 'react'
import { nomearArquivo } from '../estado/abas'
import { avisarErro } from '../estado/avisos'
import { aoChegar } from '../estado/eventos'
import type { Modulo } from '../estado/funcoes'
import { criarLoja, usar } from '../estado/loja'
import { aberto, abrirTela, alturaDasBarras, fecharTudo, tela } from '../estado/tela'
import { Arquivo, Fechar, Pasta } from '../marca/icones'
import { Botao, BotaoIcone } from '../pecas/Botao'
import { Folha } from '../pecas/Folha'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { TelaInteira } from '../pecas/Janela'
import { Linha } from '../pecas/Lista'
import { app } from '../ponte/app'
import type { Recente } from '../ponte/tipos'
import { dia, useT } from '../textos'

const recentes = criarLoja<{ lista: readonly Recente[] | null }>({ lista: null })
const reler = () => app.recentesListar().then((lista) => recentes.mudar({ lista }))

/** O Rust já abre a aba. Aqui só falta dizer o nome dela e sair da frente. */
async function abrir(comando: () => Promise<{ aba?: number; nome?: string } | null>, nome = '') {
  try {
    const aberta = await comando()
    if (!aberta) return
    if (aberta.aba) nomearArquivo(aberta.aba, aberta.nome ?? nome)
    fecharTudo()
    await reler()
  } catch (e) {
    avisarErro(e)
    // O arquivo pode ter sido guardado antes de a aba falhar.
    void reler().catch(() => {})
  }
}

function ligar() {
  const pendente = () => void abrir(app.htmlPendente)
  void reler().catch(avisarErro)
  // Pode ter chegado um arquivo antes de a função ligar, ou antes de o app abrir.
  pendente()
  const parar = aoChegar('arquivoRecebido', pendente)
  return () => {
    parar()
    recentes.mudar({ lista: null })
  }
}

function Conteudo() {
  const t = useT()
  const lista = usar(recentes, (r) => r.lista)
  // O seletor do sistema demora a aparecer. Dois toques abririam dois.
  const [escolhendo, setEscolhendo] = useState(false)
  return (
    <>
      <div className="px-borda">
        <Botao
          tipo="principal"
          className="w-full"
          disabled={escolhendo}
          onClick={() => {
            setEscolhendo(true)
            void abrir(app.htmlEscolher).finally(() => setEscolhendo(false))
          }}
        >
          <Pasta />
          {t('player.abrir')}
        </Botao>
        <p className="mt-2 text-nota text-quieto">{t('player.nota')}</p>
      </div>
      <h2 className="px-borda pt-6 pb-1 text-botao font-semibold text-quieto">{t('player.recentes')}</h2>
      <ul>
        {lista?.map((r) => (
          <Linha key={r.id} icone={<span className="grid size-8 place-items-center text-quieto"><Arquivo /></span>} titulo={r.nome} nota={dia(r.aberto)} aoTocar={() => void abrir(() => app.recenteAbrir(r.id), r.nome)}>
            <BotaoIcone
              nome={t('player.tirar', { nome: r.nome })}
              className="text-quieto"
              onClick={() => {
                recentes.mudar({ lista: lista.filter((x) => x !== r) })
                app.recenteRemover(r.id).then((lista) => recentes.mudar({ lista }), avisarErro)
              }}
            >
              <Fechar />
            </BotaoIcone>
          </Linha>
        ))}
      </ul>
      {lista?.length === 0 && <p className="px-borda text-quieto">{t('player.vazio')}</p>}
    </>
  )
}

function NoMenu() {
  return <ItemDeMenu icone={<Arquivo />} nome={useT()('player.menu')} aoTocar={() => abrirTela('player_html')} />
}

function Tela() {
  const t = useT()
  return (
    <TelaInteira titulo={t('player.titulo')} aoVoltar={() => aberto.mudar({ tela: null })}>
      <div className="pt-3">
        <Conteudo />
      </div>
    </TelaInteira>
  )
}

/** No modo Player, o app começa nos arquivos da pessoa. */
function Inicio() {
  const { baixo } = alturaDasBarras(usar(tela, (e) => e))
  return (
    <Folha>
      <div className="rola size-full pt-5" style={{ paddingBottom: `calc(var(--m-fundo) + ${baixo + 24}px)` }}>
        <Conteudo />
      </div>
    </Folha>
  )
}

export default { ligar, NoMenu, Tela, Inicio } satisfies Modulo
