import { AnimatePresence } from 'motion/react'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { config, mudarConfig, useMovimento } from '../estado/config'
import { useModulo } from '../estado/funcoes'
import { usar } from '../estado/loja'
import { aberto } from '../estado/tela'
import { Apagar, Idioma, Seta, Som } from '../marca/icones'
import { Botao } from '../pecas/Botao'
import { Grupo, Opcoes } from '../pecas/Escolhas'
import { Dialogo, TelaInteira } from '../pecas/Janela'
import { paginas } from '../ponte/paginas'
import { IDIOMAS, idiomaDoSistema, nomeDoIdioma, useT } from '../textos'
import { LimparDados } from './LimparDados'

const Sons = lazy(() => import('./Sons'))

export function Ajustes() {
  const t = useT()
  const { idioma, animacoes, modo, tema, noite } = usar(config, (c) => c)
  const { nivel } = useMovimento()
  const player = !!useModulo('player_html')
  const [janela, setJanela] = useState<'idioma' | 'limpar' | 'sons' | null>(null)
  const [motor, setMotor] = useState('')
  useEffect(() => {
    paginas.informacoes().then((i) => setMotor(i.motor ?? ''), () => {})
  }, [])
  const fechar = () => setJanela(null)

  return (
    <TelaInteira titulo={t('ajustes.titulo')} aoVoltar={() => aberto.mudar({ tela: null })}>
      <Porta icone={<Idioma />} nome={t('ajustes.idioma')} nota={idioma === 'sistema' ? t('idioma.sistema') : nomeDoIdioma(idioma)} aoTocar={() => setJanela('idioma')} />
      <Porta icone={<Som />} nome={t('f.efeitos_sonoros.nome')} aoTocar={() => setJanela('sons')} />
      <Grupo titulo={t('ajustes.busca')}>
        <Busca />
      </Grupo>
      <Grupo titulo={t('tema.titulo')}>
        <Opcoes
          nome={t('tema.titulo')}
          valor={tema}
          aoMudar={(tema) => void mudarConfig({ tema })}
          opcoes={[
            { valor: 'sistema', nome: t('tema.sistema') },
            { valor: 'claro', nome: t('tema.claro') },
            { valor: 'escuro', nome: t('tema.escuro') },
            { valor: 'horario', nome: t('tema.horario'), nota: t('tema.horario_nota') },
          ]}
        />
        {tema === 'horario' && (
          <div className="flex flex-wrap gap-x-6 gap-y-1 px-borda pt-1 pl-12">
            <Hora nome={t('tema.de')} minuto={noite.de} aoMudar={(de) => void mudarConfig({ noite: { ...noite, de } })} />
            <Hora nome={t('tema.ate')} minuto={noite.ate} aoMudar={(ate) => void mudarConfig({ noite: { ...noite, ate } })} />
          </div>
        )}
      </Grupo>
      <Grupo titulo={t('ajustes.animacoes')}>
        <Opcoes
          nome={t('ajustes.animacoes')}
          valor={animacoes}
          aoMudar={(animacoes) => void mudarConfig({ animacoes })}
          opcoes={[
            { valor: 'completas', nome: t('ajustes.completas'), nota: animacoes === 'completas' && nivel === 'reduzidas' ? t('ajustes.sistema_reduz') : undefined },
            { valor: 'reduzidas', nome: t('ajustes.reduzidas'), nota: t('ajustes.reduzidas_nota') },
            { valor: 'desligadas', nome: t('ajustes.desligadas') },
          ]}
        />
      </Grupo>
      <Grupo titulo={t('ajustes.modo')}>
        {player ? (
          <Opcoes
            nome={t('ajustes.modo')}
            valor={modo}
            aoMudar={(modo) => void mudarConfig({ modo })}
            opcoes={[
              { valor: 'navegador', nome: t('ajustes.navegador'), nota: t('ajustes.navegador_nota') },
              { valor: 'player', nome: t('ajustes.player'), nota: t('ajustes.player_nota') },
            ]}
          />
        ) : (
          <p className="px-borda text-quieto">{t('ajustes.player_desligado')}</p>
        )}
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
        {janela === 'idioma' && (
          <Dialogo key="idioma" titulo={t('ajustes.idioma')} aoFechar={fechar} botoes={<Botao onClick={fechar}>{t('geral.fechar')}</Botao>}>
            <div className="-mx-3.5 mt-2">
              <Idiomas />
            </div>
          </Dialogo>
        )}
      </AnimatePresence>
    </TelaInteira>
  )
}

const doisDigitos = (n: number) => String(n).padStart(2, '0')

/** O relógio é o do sistema: cada país vê a hora do jeito que conhece. */
function Hora({ nome, minuto, aoMudar }: { nome: string; minuto: number; aoMudar: (minuto: number) => void }) {
  return (
    <label className="flex min-h-toque items-center gap-3">
      <span className="font-semibold">{nome}</span>
      <input
        type="time"
        required
        value={`${doisDigitos(Math.floor(minuto / 60))}:${doisDigitos(minuto % 60)}`}
        onChange={(e) => {
          const [horas, minutos] = e.target.value.split(':').map(Number)
          if (horas !== undefined && minutos !== undefined && !Number.isNaN(horas + minutos)) aoMudar(horas * 60 + minutos)
        }}
        className="min-h-toque rounded-item bg-campo px-3"
      />
    </label>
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

function Porta({ icone, nome, nota, aoTocar }: { icone: ReactNode; nome: string; nota?: string; aoTocar: () => void }) {
  return (
    <button type="button" onClick={aoTocar} className="foco-dentro flex min-h-toque w-full items-center gap-3 rounded-item px-borda py-2.5 text-left active:bg-tocado">
      <span className="text-quieto">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-botao font-semibold">{nome}</span>
        {nota && <span className="block text-nota text-quieto">{nota}</span>}
      </span>
      <Seta className="text-quieto" />
    </button>
  )
}
