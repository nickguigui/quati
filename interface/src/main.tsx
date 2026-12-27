import './estilos/index.css'
import './interface.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ouvirMotor, ouvirTeclado } from './comeco'
import { aoMudarAbas } from './estado/abas'
import { avisar } from './estado/avisos'
import { comecarConfig } from './estado/config'
import { comecarEstilo } from './estado/estilo'
import { repartir } from './estado/eventos'
import { comecarFuncoes } from './estado/funcoes'
import { rasgarNota } from './estado/nota'
import { sessao } from './estado/sessao'
import { silencioso } from './estado/silencioso'
import { comecarTela, lembrarToques, mudarMargens } from './estado/tela'
import { comecarTema } from './estado/tema'
import { artePronta } from './marca/arte'
import { app } from './ponte/app'
import { paginas } from './ponte/paginas'
import { comecarVidro } from './vidro/encaixe'

/** Se algo não responder, a tela abre assim mesmo, e o resto chega depois. */
const PACIENCIA = 2000
const semTravar = (p: Promise<unknown>) => Promise.race([p.catch(() => {}), new Promise((ok) => setTimeout(ok, PACIENCIA))])

async function comecar() {
  comecarTema()
  comecarEstilo()
  comecarTela()
  lembrarToques()
  ouvirTeclado()
  ouvirMotor()
  sessao.motor = paginas.ouvir(repartir).then(({ ativa, lista, ...margens }) => {
    mudarMargens(margens)
    if (!lista?.length) return rasgarNota()
    sessao.viva = true
    aoMudarAbas({ tipo: 'abas', ativa, lista })
  })
  await semTravar(
    Promise.all([
      // Com o desenho do estilo já na mão, a primeira tela não nasce com o fundo liso.
      comecarConfig().then(artePronta),
      sessao.motor,
      paginas.informacoes().then((i) => {
        sessao.reabriu = !!i.reabriu
        silencioso.mudar({ ligado: !!i.silencioso })
      }),
    ]),
  )
  await semTravar(comecarFuncoes())
  createRoot(document.getElementById('raiz')!).render(<App />)
  comecarVidro((porque) => avisar(`aviso.vidro_${porque}`))
  const avisos = await app.avisosLer().catch((): string[] => [])
  if (avisos.includes('banco_refeito')) avisar('aviso.banco_refeito', { fica: true })
}

void comecar()
