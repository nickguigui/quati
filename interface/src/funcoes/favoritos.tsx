import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { abrirDaLista } from '../acoes'
import { useAbaNaTela } from '../estado/abas'
import { avisar, avisarErro } from '../estado/avisos'
import { maquina, semProtocolo } from '../estado/endereco'
import type { Modulo } from '../estado/funcoes'
import { criarLoja, usar } from '../estado/loja'
import { aberto, abrirTela } from '../estado/tela'
import { Favorito as Estrela, FavoritoCheio, MaisOpcoes, Pasta } from '../marca/icones'
import { Botao, BotaoIcone } from '../pecas/Botao'
import { CampoDeTexto } from '../pecas/CampoDeTexto'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { Dialogo, TelaInteira } from '../pecas/Janela'
import { IconeDoSite, Linha, Vazio } from '../pecas/Lista'
import { app } from '../ponte/app'
import type { Favorito } from '../ponte/tipos'
import { useT } from '../textos'

const favoritos = criarLoja<{ lista: readonly Favorito[] | null }>({ lista: null })
const lista = () => favoritos.ler().lista ?? []

const reler = () => app.favoritosListar().then((lista) => favoritos.mudar({ lista }))

/** Muda na tela já. Se o Rust recusar, a lista dele é a que vale. */
async function pedir(previsao: readonly Favorito[], comando: () => Promise<unknown>) {
  favoritos.mudar({ lista: previsao })
  try {
    await comando()
    await reler()
    return true
  } catch (e) {
    avisarErro(e)
    void reler().catch(() => {})
    return false
  }
}

const tirar = (f: Favorito) => pedir(lista().filter((x) => x.id !== f.id), () => app.favoritoRemover(f.id))

async function trocar(url: string, titulo: string) {
  const ja = lista().find((f) => f.url === url)
  if (ja) return (await tirar(ja)) && avisar('favoritos.tirou')
  const provisorio: Favorito = { id: -1, url, titulo, criado: Date.now() }
  if (await pedir([provisorio, ...lista()], () => app.favoritoCriar(url, titulo))) avisar('favoritos.adicionou')
}

/** Os favoritos moram no menu. Nunca em uma barra embaixo do endereço. A estrela é desta página; a pasta, de todos. */
function NoMenu() {
  const t = useT()
  const aba = useAbaNaTela()
  const ja = usar(favoritos, (f) => !!aba && !!f.lista?.some((x) => x.url === aba.url))
  const pode = aba && aba.arquivo === null && /^https?:/.test(aba.url)
  return (
    <>
      {pode && (
        <ItemDeMenu
          icone={ja ? <FavoritoCheio className="text-destaque" /> : <Estrela />}
          nome={t(ja ? 'favoritos.tirar' : 'favoritos.adicionar')}
          aoTocar={() => void trocar(aba.url, aba.titulo || semProtocolo(aba.url))}
        />
      )}
      <ItemDeMenu icone={<Pasta />} nome={t('favoritos.titulo')} aoTocar={() => abrirTela('favoritos')} />
    </>
  )
}

function Tela() {
  const t = useT()
  const todos = usar(favoritos, (f) => f.lista)
  const [editando, setEditando] = useState<Favorito | null>(null)
  return (
    <TelaInteira titulo={t('favoritos.titulo')} aoVoltar={() => aberto.mudar({ tela: null })}>
      <ul>
        {todos?.map((f) => (
          <Linha key={f.id} icone={<IconeDoSite url={f.url} />} titulo={f.titulo} nota={<bdi>{maquina(f.url)}</bdi>} aoTocar={() => abrirDaLista(f.url, f.titulo)}>
            <BotaoIcone nome={t('favoritos.editar_nome', { titulo: f.titulo })} className="text-quieto" onClick={() => setEditando(f)}>
              <MaisOpcoes />
            </BotaoIcone>
          </Linha>
        ))}
      </ul>
      {todos?.length === 0 && (
        <Vazio icone={<Estrela />} titulo={t('favoritos.vazio')}>
          {t('favoritos.vazio_texto')}
        </Vazio>
      )}
      <AnimatePresence>{editando && <Editar key={editando.id} favorito={editando} aoFechar={() => setEditando(null)} />}</AnimatePresence>
    </TelaInteira>
  )
}

function Editar({ favorito, aoFechar }: { favorito: Favorito; aoFechar: () => void }) {
  const t = useT()
  const [titulo, setTitulo] = useState(favorito.titulo)
  const [url, setUrl] = useState(favorito.url)
  const salvar = async () => {
    if (!titulo.trim() || !url.trim()) return
    const novo = { titulo: titulo.trim(), url: url.trim() }
    // Se o endereço for recusado, a janela fica com o que a pessoa escreveu.
    if (await pedir(lista().map((f) => (f.id === favorito.id ? { ...f, ...novo } : f)), () => app.favoritoMudar(favorito.id, novo))) aoFechar()
  }
  return (
    <Dialogo
      titulo={t('favoritos.editar')}
      aoFechar={aoFechar}
      botoes={
        <>
          <Botao
            tipo="leve"
            className="mr-auto"
            onClick={() => {
              aoFechar()
              void tirar(favorito)
            }}
          >
            {t('geral.apagar')}
          </Botao>
          <Botao onClick={aoFechar}>{t('geral.cancelar')}</Botao>
          <Botao tipo="principal" disabled={!titulo.trim() || !url.trim()} onClick={salvar}>
            {t('geral.salvar')}
          </Botao>
        </>
      }
    >
      <form
        className="mt-3 space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <CampoDeTexto mostrarRotulo rotulo={t('favoritos.nome')} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        <CampoDeTexto mostrarRotulo rotulo={t('favoritos.endereco')} inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        {/* Sem um botão de envio, Enter não envia com dois campos. */}
        <button type="submit" hidden />
      </form>
    </Dialogo>
  )
}

export default {
  NoMenu,
  Tela,
  ligar() {
    void reler().catch(avisarErro)
    return () => favoritos.mudar({ lista: null })
  },
} satisfies Modulo
