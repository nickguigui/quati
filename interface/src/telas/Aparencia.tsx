// As escolhas de aparência. Aparecem em Ajustes e na primeira abertura.

import { config, mudarConfig } from '../estado/config'
import { usar } from '../estado/loja'
import { trocarVisual } from '../movimento/troca'
import { Desenho } from '../pecas/Desenho'
import { DesenhoDoEstilo } from '../pecas/DesenhoDoEstilo'
import { Cartoes, Parte, Pilulas } from '../pecas/Escolhas'
import { useT } from '../textos'
import { vidroLigado } from '../vidro/encaixe'

const ESTILOS = ['vidro', 'console', 'pontos', 'estudio'] as const
const VIDROS = ['auto', 'ligado', 'simples'] as const
const TEMAS = ['claro', 'escuro', 'horario', 'sistema'] as const
export const BARRAS = ['dividida', 'cima', 'baixo'] as const
export const ORGANIZACOES = ['classica', 'enxuta'] as const

export function EscolhaDeEstilo() {
  const t = useT()
  const valor = usar(config, (c) => c.estilo)
  return (
    <Cartoes
      largos
      nome={t('aparencia.estilo')}
      valor={valor}
      aoMudar={(estilo) => trocarVisual({ estilo })}
      opcoes={ESTILOS.map((e) => ({ valor: e, nome: t(`estilo.${e}`), desenho: <DesenhoDoEstilo estilo={e} /> }))}
    />
  )
}

/** Só com o estilo Liquid Glass. A nota conta quando o que vale não é o que a pessoa marcou, e por quê. */
export function EscolhaDeVidro() {
  const t = useT()
  const { estilo, vidro } = usar(config, (c) => c)
  const { motivo } = usar(vidroLigado, (v) => v)
  if (estilo !== 'vidro') return null
  return (
    <Parte titulo={t('vidro.titulo')}>
      <div className="px-borda">
        <Pilulas nome={t('vidro.titulo')} valor={vidro} aoMudar={(vidro) => trocarVisual({ vidro })} opcoes={VIDROS.map((v) => ({ valor: v, nome: t(`vidro.${v}`) }))} />
        <p className="mt-2 text-nota text-quieto">{t(!motivo || motivo === 'estilo' || motivo === 'escolha' ? `vidro.${vidro}_nota` : `vidro.${motivo}`)}</p>
      </div>
    </Parte>
  )
}

export function EscolhaDeTema() {
  const t = useT()
  const { tema, noite } = usar(config, (c) => c)
  return (
    <div className="px-borda">
      <Pilulas pares nome={t('tema.titulo')} valor={tema} aoMudar={(tema) => trocarVisual({ tema })} opcoes={TEMAS.map((v) => ({ valor: v, nome: t(`tema.${v}`) }))} />
      {tema === 'horario' && (
        <>
          <p className="mt-2 text-nota text-quieto">{t('tema.horario_nota')}</p>
          <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
            <Hora nome={t('tema.de')} minuto={noite.de} aoMudar={(de) => void mudarConfig({ noite: { ...noite, de } })} />
            <Hora nome={t('tema.ate')} minuto={noite.ate} aoMudar={(ate) => void mudarConfig({ noite: { ...noite, ate } })} />
          </div>
        </>
      )}
    </div>
  )
}

/** Em Ajustes, onde a barra de verdade está atrás da janela: os desenhos a mostram. */
export function BarraEBotoes() {
  const t = useT()
  const { barra, organizacao } = usar(config, (c) => c)
  return (
    <>
      <Parte titulo={t('aparencia.barra')}>
        <Cartoes
          nome={t('aparencia.barra')}
          valor={barra}
          aoMudar={(barra) => void mudarConfig({ barra })}
          opcoes={BARRAS.map((b) => ({ valor: b, nome: t(`aparencia.${b}`), desenho: <Desenho barra={b} organizacao={organizacao} /> }))}
        />
        <p className="mt-1 px-borda text-nota text-quieto">{t('aparencia.barra_nota')}</p>
      </Parte>
      <Parte titulo={t('aparencia.organizacao')}>
        <Cartoes
          nome={t('aparencia.organizacao')}
          valor={organizacao}
          aoMudar={(organizacao) => void mudarConfig({ organizacao })}
          opcoes={ORGANIZACOES.map((o) => ({ valor: o, nome: t(`aparencia.${o}`), nota: t(`aparencia.${o}_nota`), desenho: <Desenho barra={barra} organizacao={o} /> }))}
        />
      </Parte>
    </>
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
