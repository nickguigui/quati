import { AnimatePresence } from 'motion/react'
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react'
import { config, mudarConfig, useMovimento } from '../estado/config'
import { useModulo } from '../estado/funcoes'
import { funcoes } from '../estado/ligadas'
import { usar } from '../estado/loja'
import { aberto } from '../estado/tela'
import { Apagar, Buscar, Idioma, Inicio, Menu, Som } from '../marca/icones'
import { Botao } from '../pecas/Botao'
import { EscolhaDeCor, nomeDaCor } from '../pecas/Destaque'
import { Grupo, Opcoes, Parte, Pilulas, Porta } from '../pecas/Escolhas'
import { Dialogo, TelaInteira } from '../pecas/Janela'
import { paginas } from '../ponte/paginas'
import { IDIOMAS, idiomaDoSistema, nomeDoIdioma, useT, type Chave } from '../textos'
import { BarraEBotoes, EscolhaDeEstilo, EscolhaDeTema, EscolhaDeVidro } from './Aparencia'
import { LimparDados } from './LimparDados'

const Sons = lazy(() => import('./Sons'))

/** O que se escolhe em uma janela por cima. O resto da lista fica curto, com o que está valendo. */
const JANELAS = {
  cor: ['aparencia.cor', EscolhaDeCor],
  barra: ['ajustes.barra', BarraEBotoes],
  busca: ['ajustes.busca', Busca],
  modo: ['ajustes.modo', AoAbrir],
  idioma: ['ajustes.idioma', Idiomas],
} satisfies Record<string, [Chave, ComponentType]>
type Janela = keyof typeof JANELAS

export function Ajustes() {
  const t = useT()
  const { idioma, modo, busca, barra, organizacao, destaque } = usar(config, (c) => c)
  const sons = usar(funcoes, ({ lista }) => !!lista.find((f) => f.id === 'efeitos_sonoros')?.ligada)
  const player = !!useModulo('player_html')
  const [janela, setJanela] = useState<Janela | 'limpar' | 'sons' | null>(null)
  const [motor, setMotor] = useState('')
  useEffect(() => {
    paginas.informacoes().then((i) => setMotor(i.motor ?? ''), () => {})
  }, [])
  const fechar = () => setJanela(null)
  const escolha = janela && janela !== 'limpar' && janela !== 'sons' ? janela : null
  const [titulo, Dentro] = escolha ? JANELAS[escolha] : []

  return (
    <TelaInteira emVidro titulo={t('ajustes.titulo')} aoVoltar={() => aberto.mudar({ tela: null })}>
      <Grupo titulo={t('aparencia.titulo')}>
        <Parte titulo={t('aparencia.estilo')}>
          <EscolhaDeEstilo />
        </Parte>
        <EscolhaDeVidro />
        <Parte titulo={t('tema.titulo')}>
          <EscolhaDeTema />
        </Parte>
        <Porta icone={<span className="size-6 rounded-full bg-destaque" />} nome={t('aparencia.cor')} nota={t(nomeDaCor(destaque))} aoTocar={() => setJanela('cor')} />
        <Porta icone={<Menu />} nome={t('ajustes.barra')} nota={`${t(`aparencia.${barra}`)} · ${t(`aparencia.${organizacao}`)}`} aoTocar={() => setJanela('barra')} />
      </Grupo>
      <Grupo titulo={t('ajustes.movimento')}>
        <Animacoes />
        <Porta icone={<Som />} nome={t('f.efeitos_sonoros.nome')} nota={t(sons ? 'ajustes.sons_ligados' : 'ajustes.sons_desligados')} aoTocar={() => setJanela('sons')} />
      </Grupo>
      <Grupo titulo={t('ajustes.navegacao')}>
        <Porta icone={<Buscar />} nome={t('ajustes.busca')} nota={MARCAS[busca]} aoTocar={() => setJanela('busca')} />
        <Porta icone={<Inicio />} nome={t('ajustes.modo')} nota={t(player ? `ajustes.${modo}` : 'ajustes.player_desligado')} aoTocar={player ? () => setJanela('modo') : undefined} />
        <Porta icone={<Idioma />} nome={t('ajustes.idioma')} nota={idioma === 'sistema' ? t('idioma.sistema') : nomeDoIdioma(idioma)} aoTocar={() => setJanela('idioma')} />
      </Grupo>
      <Grupo titulo={t('ajustes.dados')}>
        <Porta icone={<Apagar />} nome={t('limpar.titulo')} aoTocar={() => setJanela('limpar')} />
      </Grupo>
      {motor && <p className="px-borda pt-6 text-nota text-quieto">{t('ajustes.motor', { motor })}</p>}

      <AnimatePresence>
        {janela === 'sons' && (
          <Suspense key="sons">
            <Sons aoFechar={fechar} />
          </Suspense>
        )}
        {janela === 'limpar' && <LimparDados key="limpar" aoFechar={fechar} />}
        {titulo && Dentro && (
          <Dialogo key={escolha} titulo={t(titulo)} aoFechar={fechar} botoes={<Botao onClick={fechar}>{t('geral.fechar')}</Botao>}>
            <div className="-mx-3.5 mt-2">
              <Dentro />
            </div>
          </Dialogo>
        )}
      </AnimatePresence>
    </TelaInteira>
  )
}

function Animacoes() {
  const t = useT()
  const valor = usar(config, (c) => c.animacoes)
  const { nivel } = useMovimento()
  const nota = valor === 'reduzidas' ? 'ajustes.reduzidas_nota' : valor !== nivel ? 'ajustes.sistema_reduz' : null
  return (
    <Parte titulo={t('ajustes.animacoes')}>
      <div className="px-borda">
        <Pilulas nome={t('ajustes.animacoes')} valor={valor} aoMudar={(animacoes) => void mudarConfig({ animacoes })} opcoes={NIVEIS.map((n) => ({ valor: n, nome: t(`ajustes.${n}`) }))} />
        {nota && <p className="mt-2 text-nota text-quieto">{t(nota)}</p>}
      </div>
    </Parte>
  )
}
const NIVEIS = ['completas', 'reduzidas', 'desligadas'] as const

function AoAbrir() {
  const t = useT()
  const valor = usar(config, (c) => c.modo)
  return (
    <Opcoes
      nome={t('ajustes.modo')}
      valor={valor}
      aoMudar={(modo) => void mudarConfig({ modo })}
      opcoes={[
        { valor: 'navegador', nome: t('ajustes.navegador'), nota: t('ajustes.navegador_nota') },
        { valor: 'player', nome: t('ajustes.player'), nota: t('ajustes.player_nota') },
      ]}
    />
  )
}

/** Esta e a de baixo também aparecem na primeira abertura. */
export function Idiomas() {
  const t = useT()
  const valor = usar(config, (c) => c.idioma)
  return (
    <Opcoes
      nome={t('ajustes.idioma')}
      valor={valor}
      aoMudar={(idioma) => void mudarConfig({ idioma })}
      opcoes={[{ valor: 'sistema', nome: t('idioma.sistema'), nota: nomeDoIdioma(idiomaDoSistema()) }, ...IDIOMAS.map((i) => ({ valor: i, nome: nomeDoIdioma(i), lang: i }))]}
    />
  )
}

export function Busca() {
  const t = useT()
  const valor = usar(config, (c) => c.busca)
  return (
    <Opcoes
      nome={t('ajustes.busca')}
      valor={valor}
      aoMudar={(busca) => void mudarConfig({ busca })}
      opcoes={[
        { valor: 'duckduckgo', nome: MARCAS.duckduckgo, nota: t('busca.duckduckgo') },
        { valor: 'google', nome: MARCAS.google, nota: t('busca.google') },
      ]}
    />
  )
}
/** Nome de marca não se traduz. */
const MARCAS = { duckduckgo: 'DuckDuckGo', google: 'Google' }
