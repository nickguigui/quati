import { config, mudarConfig } from '../estado/config'
import { usar } from '../estado/loja'
import { Desenho } from '../pecas/Desenho'
import { EscolhaDeCor } from '../pecas/Destaque'
import { Cartoes, Grupo, Opcoes, Parte } from '../pecas/Escolhas'
import { useT } from '../textos'

const BARRAS = ['dividida', 'cima', 'baixo'] as const
const ORGANIZACOES = ['classica', 'enxuta'] as const

export function Aparencia() {
  const t = useT()
  const { tema, noite, barra, organizacao } = usar(config, (c) => c)
  return (
    <Grupo titulo={t('aparencia.titulo')}>
      <Parte titulo={t('tema.titulo')}>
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
      </Parte>
      <Parte titulo={t('aparencia.cor')}>
        <EscolhaDeCor />
      </Parte>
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
    </Grupo>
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
