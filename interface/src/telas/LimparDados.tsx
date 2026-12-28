import { useState } from 'react'
import { avisar, avisarErro } from '../estado/avisos'
import { Botao } from '../pecas/Botao'
import { Chave, Opcoes } from '../pecas/Escolhas'
import { Dialogo } from '../pecas/Janela'
import { app } from '../ponte/app'
import { paginas } from '../ponte/paginas'
import { useT } from '../textos'

const DESDE = {
  hora: () => Date.now() - 3_600_000,
  hoje: () => new Date().setHours(0, 0, 0, 0),
  tudo: () => undefined,
}

/** O histórico pode ser apagado mesmo com a função desligada: o que ficou guardado ainda é da pessoa. */
export function LimparDados({ soHistorico, aoFechar, aoLimpar }: { soHistorico?: boolean; aoFechar: () => void; aoLimpar?: () => void }) {
  const t = useT()
  const [desde, setDesde] = useState<keyof typeof DESDE>('hora')
  const [historico, setHistorico] = useState(true)
  const [sites, setSites] = useState(false)
  const limpar = async () => {
    aoFechar()
    try {
      if (historico) await app.historicoLimpar(DESDE[desde]())
      if (sites) await paginas.limparDados()
      avisar('limpar.pronto')
    } catch (e) {
      avisarErro(e)
    }
    aoLimpar?.()
  }
  const quanto = (
    <Opcoes
      nome={t('limpar.quanto')}
      valor={desde}
      aoMudar={setDesde}
      opcoes={(['hora', 'hoje', 'tudo'] as const).map((valor) => ({ valor, nome: t(`limpar.${valor}`) }))}
    />
  )
  return (
    <Dialogo
      titulo={t(soHistorico ? 'historico.limpar' : 'limpar.titulo')}
      aoFechar={aoFechar}
      botoes={
        <>
          <Botao onClick={aoFechar}>{t('geral.cancelar')}</Botao>
          <Botao tipo="perigo" disabled={!historico && !sites} onClick={limpar}>
            {t('geral.apagar')}
          </Botao>
        </>
      }
    >
      <div className="-mx-3.5 mt-2">
        {soHistorico ? (
          quanto
        ) : (
          <>
            <Chave nome={t('limpar.historico')} ligada={historico} aoMudar={setHistorico} />
            {historico && quanto}
            <Chave nome={t('limpar.sites')} nota={t('limpar.sites_nota')} ligada={sites} aoMudar={setSites} />
          </>
        )}
      </div>
    </Dialogo>
  )
}
