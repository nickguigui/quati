import { AnimatePresence } from 'motion/react'
import { avisarErro } from '../estado/avisos'
import { usar } from '../estado/loja'
import { aberto } from '../estado/tela'
import { Botao } from '../pecas/Botao'
import { Dialogo } from '../pecas/Janela'
import { paginas } from '../ponte/paginas'
import { useT } from '../textos'

const fechar = () => aberto.mudar({ motorAntigo: false })

export function MotorAntigo() {
  const sim = usar(aberto, (a) => a.motorAntigo)
  const t = useT()
  return (
    <AnimatePresence>
      {sim && (
        <Dialogo
          titulo={t('motor.titulo')}
          aoFechar={fechar}
          botoes={
            <>
              <Botao onClick={fechar}>{t('geral.fechar')}</Botao>
              <Botao tipo="principal" data-foco="" onClick={() => void paginas.motorAtualizar().catch(avisarErro)}>
                {t('motor.atualizar')}
              </Botao>
            </>
          }
        >
          <p className="mt-2">{t('motor.texto')}</p>
        </Dialogo>
      )}
    </AnimatePresence>
  )
}
