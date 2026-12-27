// A prova do vidro sem as telas do app: as faixas, as peças e as medidas. Só abre no simulador, por `prova.html`.
// As medidas são do estilo desta página, porque as classes do app não valem nesta pasta.

import '../estilos/index.css'
import '../interface.css'
import { useEffect, useReducer, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { comecarConfig, mudarConfig } from '../estado/config'
import { comecarEstilo } from '../estado/estilo'
import { usar } from '../estado/loja'
import { aberto, comecarTela, fecharTudo, tela } from '../estado/tela'
import { comecarTema, useEscuro } from '../estado/tema'
import { Fundo } from '../marca/Fundo'
import { Ajustes, Buscar, Fechar, Inicio, Lua, NovaAba, Vidro } from '../marca/icones'
import { SimboloDoMenu } from '../pecas/SimboloDoMenu'
import type { Config } from '../ponte/tipos'
import { t } from '../textos'
import { cena, comecarVidro, ConjuntoDeVidro, usePainelDeVidro, usePecas, vidroLigado } from './encaixe'
import { marcos } from './medir'
import { motor } from './motor'
import { nitidez } from './ritmo'

const linha: CSSProperties = { position: 'fixed', left: 16, right: 16, display: 'flex', gap: 8 }
const alvo: CSSProperties = { width: 48, height: 48, display: 'grid', placeItems: 'center' }

function Barras() {
  const pecas = usePecas()
  const escuro = useEscuro()
  const [texto, setTexto] = useState('')
  if (!pecas) return null
  return (
    <>
      <form style={{ ...linha, top: 16 }} onSubmit={(e) => e.preventDefault()}>
        <pecas.Campo value={texto} aoMudar={setTexto} aria-label={t('endereco.nome')} placeholder={t('endereco.nome')} sinal={<Buscar />} limpar={t('endereco.limpar')} />
      </form>
      <div style={{ ...linha, bottom: 16, justifyContent: 'space-between' }}>
        <pecas.Capsula role="group">
          <button type="button" style={alvo} aria-label={t('barra.inicio')}>
            <Inicio />
          </button>
          <button type="button" style={alvo} aria-label={t('abas.nova')}>
            <NovaAba />
          </button>
        </pecas.Capsula>
        <pecas.Menu nome={t('barra.menu')} simbolo={(aberto) => <SimboloDoMenu aberto={aberto} />}>
          {() => (
            <>
              <pecas.Item nome={t(escuro ? 'tema.usar_claro' : 'tema.usar_escuro')} icone={<Lua />} aoTocar={() => void mudarConfig({ tema: escuro ? 'claro' : 'escuro' })} />
              <pecas.Risco />
              <pecas.Item nome={t('ajustes.titulo')} icone={<Ajustes />} aoTocar={() => aberto.mudar({ menu: false, tela: 'ajustes' })} />
            </>
          )}
        </pecas.Menu>
      </div>
    </>
  )
}

function Painel() {
  const pecas = usePainelDeVidro(usar(aberto, (a) => a.tela) === 'ajustes')
  if (!pecas) return null
  return (
    <div data-vidro="" role="dialog" aria-label={t('ajustes.titulo')} style={{ position: 'fixed', inset: 16, borderRadius: 28 }}>
      <pecas.Fundo />
      <button type="button" style={{ ...alvo, position: 'relative' }} aria-label={t('geral.fechar')} onClick={fecharTudo}>
        <Fechar />
      </button>
    </div>
  )
}

/** O que o app decidiu e mediu neste aparelho. */
function Medidas() {
  const decisao = usar(vidroLigado, (v) => v)
  const fase = usar(cena, (c) => c.fase)
  const [, olhar] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const cada = setInterval(olhar, 1000)
    return () => clearInterval(cada)
  }, [])
  const { vidro } = marcos
  return (
    <div data-glass-skip="" className="bg-superficie text-texto" style={{ position: 'fixed', left: 16, right: 16, bottom: 88, padding: 12, borderRadius: 16, overflowWrap: 'anywhere' }}>
      <button type="button" style={{ ...alvo, float: 'right' }} aria-label={t('geral.ligar')} onClick={() => void mudarConfig({ vidro: decisao.ligado ? 'simples' : 'ligado' })}>
        <Vidro />
      </button>
      <code>{JSON.stringify({ fase, ...decisao, placa: motor.placa, preparo: Math.round(motor.preparo), vidro: Math.round(vidro), degrau: nitidez.degrau })}</code>
    </div>
  )
}

function Prova() {
  const { deitado } = usar(tela, (e) => e)
  return (
    <>
      <Fundo deitado={deitado} />
      <ConjuntoDeVidro>
        <Barras />
      </ConjuntoDeVidro>
      <Painel />
      <Medidas />
    </>
  )
}

async function comecar() {
  comecarTema()
  comecarEstilo()
  comecarTela()
  await comecarConfig()
  await mudarConfig({ estilo: 'vidro', ...(Object.fromEntries(new URLSearchParams(location.search)) as Partial<Config>) })
  createRoot(document.getElementById('raiz')!).render(<Prova />)
  comecarVidro(() => {})
}
void comecar()
