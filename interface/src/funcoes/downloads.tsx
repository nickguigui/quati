import { avisar, avisarErro } from '../estado/avisos'
import { maquina } from '../estado/endereco'
import { aoChegar } from '../estado/eventos'
import { criarFila } from '../estado/fila'
import type { Modulo } from '../estado/funcoes'
import { indicador } from '../estado/indicador'
import { criarLoja, usar } from '../estado/loja'
import { aberto, abrirTela } from '../estado/tela'
import { AbaAnonima, Arquivo, Downloads, Fechar } from '../marca/icones'
import { BotaoIcone } from '../pecas/Botao'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { TelaInteira } from '../pecas/Janela'
import { Linha, Vazio } from '../pecas/Lista'
import { app } from '../ponte/app'
import { paginas } from '../ponte/paginas'
import type { Baixa, EventoBaixa } from '../ponte/tipos'
import { tamanho, useT } from '../textos'

type Item = Baixa & { anonima: boolean; aba?: number }
const baixas = criarLoja<{ lista: readonly Item[] | null }>({ lista: null })
const mudar = (f: (l: readonly Item[]) => readonly Item[]) => baixas.mudar({ lista: f(baixas.ler().lista ?? []) })

function ligar() {
  /** As que o motor contou nesta vez. Uma guardada como `andando` que não está aqui morreu com o app. */
  const vivas = new Set<number>()
  const emOrdem = criarFila()

  void emOrdem(async () => {
    const guardadas = await app.baixasListar()
    mudar((l) => [...l, ...guardadas.filter((g) => !vivas.has(g.id)).map((g): Item => ({ ...g, anonima: false, estado: g.estado === 'andando' ? 'falhou' : g.estado }))])
  }).catch(avisarErro)

  const pararDeOuvir = aoChegar('baixa', (e: EventoBaixa) => {
    vivas.add(e.id)
    const antes = baixas.ler().lista?.find((b) => b.id === e.id)
    const { tipo: _, ...dados } = e
    const agora: Item = { ...dados, quando: antes?.quando ?? Date.now() }
    mudar((l) => (antes ? l.map((b) => (b.id === e.id ? agora : b)) : [agora, ...l]))
    contar()

    if (antes?.estado === e.estado) return
    // A anônima não deixa rastro: some da lista quando o app fecha.
    if (!e.anonima) void emOrdem(() => app.baixasRegistrar(e)).catch(() => {})
    if (e.estado === 'andando') avisar('downloads.comecou', { anonimo: e.anonima, dados: { nome: e.nome }, acao: { chave: 'geral.ver', aoTocar: () => abrirTela('downloads') } })
    if (e.estado === 'pronta') avisar('downloads.pronto', { anonimo: e.anonima, dados: { nome: e.nome }, acao: { chave: 'geral.abrir', aoTocar: () => abrir(e.id) } })
    if (e.estado === 'falhou') avisar('downloads.falhou', { anonimo: e.anonima, dados: { nome: e.nome } })
  })

  return () => {
    pararDeOuvir()
    for (const b of baixas.ler().lista ?? []) if (b.estado === 'andando') cancelar(b.id)
    baixas.mudar({ lista: null })
    contar()
  }
}

/** O que o resto da tela precisa saber: quanto falta no todo, quais abas estão ocupadas e se há algo anônimo. */
function contar() {
  const lista = baixas.ler().lista ?? []
  const andando = lista.filter((b) => b.estado === 'andando')
  const medidas = andando.filter((b) => b.total > 0)
  const soma = (campo: 'recebido' | 'total') => medidas.reduce((s, b) => s + b[campo], 0)
  indicador.mudar({ baixando: !andando.length ? null : medidas.length ? soma('recebido') / soma('total') : 0, anonima: lista.some((b) => b.anonima) })
  const abas = andando.flatMap((b) => b.aba ?? [])
  if (abas.join() !== indicador.ler().abas.join()) indicador.mudar({ abas })
}

const abrir = (id: number) => void paginas.baixaAbrir(id).catch(avisarErro)
const cancelar = (id: number) => void paginas.baixaCancelar(id).catch(() => {})
function esquecer(id: number) {
  mudar((l) => l.filter((b) => b.id !== id))
  contar()
  app.baixaEsquecer(id).catch(avisarErro)
}

function NoMenu() {
  return <ItemDeMenu icone={<Downloads />} nome={useT()('downloads.titulo')} aoTocar={() => abrirTela('downloads')} />
}

function Tela() {
  const t = useT()
  const lista = usar(baixas, (b) => b.lista)
  return (
    <TelaInteira titulo={t('downloads.titulo')} aoVoltar={() => aberto.mudar({ tela: null })}>
      <ul>
        {lista?.map((b) => {
          const andando = b.estado === 'andando'
          return (
            <Linha
              key={b.id}
              icone={<span className="grid size-8 place-items-center text-quieto">{b.anonima ? <AbaAnonima /> : <Arquivo />}</span>}
              titulo={b.nome}
              desligada={b.estado !== 'pronta'}
              aoTocar={() => abrir(b.id)}
              nota={<Situacao baixa={b} />}
            >
              <BotaoIcone nome={t(andando ? 'downloads.cancelar' : 'downloads.esquecer', { nome: b.nome })} className="text-quieto" onClick={() => (andando ? cancelar : esquecer)(b.id)}>
                <Fechar />
              </BotaoIcone>
            </Linha>
          )
        })}
      </ul>
      {lista?.length ? (
        <p className="px-borda pt-4 text-nota text-quieto">{t('downloads.nota')}</p>
      ) : (
        <Vazio icone={<Downloads />} titulo={t('downloads.vazio')}>
          {t('downloads.vazio_texto')}
        </Vazio>
      )}
    </TelaInteira>
  )
}

function Situacao({ baixa: { estado, recebido, total, url } }: { baixa: Item }) {
  const t = useT()
  if (estado === 'falhou' || estado === 'cancelada') return t(`downloads.estado_${estado}`)
  if (estado === 'pronta') return `${tamanho(Math.max(total, recebido))} · ${maquina(url)}`
  const parte = total > 0 ? Math.min(1, recebido / total) : 0
  return (
    <>
      {total > 0 ? t('downloads.quanto', { recebido: tamanho(recebido), total: tamanho(total) }) : tamanho(recebido)}
      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-campo">
        <span className="aneis block size-full origin-left rounded-full" style={{ transform: `translateX(${(parte - 1) * 100}%)` }} />
      </span>
    </>
  )
}

export default { ligar, NoMenu, Tela } satisfies Modulo
