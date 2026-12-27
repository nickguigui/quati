import { useCallback, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { avisar } from '../estado/avisos'
import { config, mudarConfig } from '../estado/config'
import { aparar } from '../estado/endereco'
import { ligarFuncao } from '../estado/funcoes'
import { funcaoLigada, funcoes } from '../estado/ligadas'
import { usar } from '../estado/loja'
import { silencioso } from '../estado/silencioso'
import { Aviso } from '../marca/icones'
import { Botao } from '../pecas/Botao'
import { Chave } from '../pecas/Escolhas'
import { TelaInteira } from '../pecas/Janela'
import type { Sons as Escolhas } from '../ponte/tipos'
import type { TipoDeSom } from '../sons/conjuntos'
import { escolherMeu, meus, voltarAoOriginal } from '../sons/meus'
import { porcento, useT } from '../textos'

/** Cada chave e os sons dela. */
const GRUPOS = [
  ['abas', ['abas_abrir', 'abas_fechar']],
  ['menus', ['menus']],
  ['botoes', ['botoes']],
  ['chaves', ['chaves']],
  ['tema', ['tema']],
] as const satisfies [keyof Escolhas, TipoDeSom[]][]

const mudarSons = (parte: Partial<Escolhas>) => mudarConfig({ sons: { ...config.ler().sons, ...parte } })

/** Se não tocou, diz por quê: um botão de ouvir que fica calado parece quebrado. */
async function ouvir(tipo: TipoDeSom) {
  // Só aqui, e não no alto: os sons não podem vir junto com o começo do app.
  if (await (await import('../sons')).ouvir(tipo)) return
  avisar(silencioso.ler().ligado ? 'sons.silencioso' : config.ler().sons.volume ? 'sons.nao_tocou' : 'sons.volume_zero')
}

/** Abre por cima de Ajustes, e o Voltar leva de volta para lá. */
export default function Sons({ aoFechar }: { aoFechar: () => void }) {
  const t = useT()
  const ligada = usar(funcoes, () => funcaoLigada('efeitos_sonoros'))
  // Fora da tela que a abriu: ela fica `inert`, e esta não pode ficar junto.
  return createPortal(
    <TelaInteira titulo={t('f.efeitos_sonoros.nome')} aoVoltar={aoFechar}>
      <Chave nome={t('sons.ligar')} nota={ligada ? undefined : t('sons.desligado')} ligada={ligada} aoMudar={(sim) => void ligarFuncao('efeitos_sonoros', sim)} />
      {ligada && <Controles />}
    </TelaInteira>,
    document.body,
  )
}

function Controles() {
  const t = useT()
  const mudo = usar(silencioso, (s) => s.ligado)
  const sons = usar(config, (c) => c.sons)
  // O seletor do sistema demora a aparecer. Dois toques abririam dois.
  const [escolhendo, setEscolhendo] = useState(false)
  const escolher = (tipo: TipoDeSom) => {
    setEscolhendo(true)
    void escolherMeu(tipo).finally(() => setEscolhendo(false))
  }
  return (
    <>
      {/* A região existe sempre: o leitor de tela só fala o que muda dentro dela. */}
      <div role="status">
        {mudo && (
          <p className="mx-borda my-2 flex items-center gap-3 rounded-item bg-campo px-4 py-3">
            <Aviso />
            <span className="min-w-0 flex-1">{t('sons.silencioso')}</span>
          </p>
        )}
      </div>
      <Volume />
      <p className="px-borda pt-4 pb-1 text-nota text-quieto">{t('sons.mp3_nota')}</p>
      <ul>
        {GRUPOS.map(([chave, tipos]) => (
          <li key={chave} className="border-b border-risco py-1 last:border-0">
            <Chave nome={t(`sons.${chave}`)} nota={t(`sons.${chave}_nota`)} ligada={sons[chave]} aoMudar={(sim) => void mudarSons({ [chave]: sim })} />
            {tipos.map((tipo) => (
              <Som key={tipo} tipo={tipo} comNome={tipos.length > 1} escolhendo={escolhendo} aoEscolher={() => escolher(tipo)} />
            ))}
          </li>
        ))}
      </ul>
    </>
  )
}

function Som({ tipo, comNome, escolhendo, aoEscolher }: { tipo: TipoDeSom; comNome: boolean; escolhendo: boolean; aoEscolher: () => void }) {
  const t = useT()
  const meu = usar(meus, (m) => m.nomes[tipo])
  const som = t(`sons.${tipo}`)
  // São seis botões iguais: para quem ouve a tela, cada um diz de que som é.
  const botao = (acao: string) => ({ children: acao, 'aria-label': t('sons.qual', { acao, som }) })
  // O texto deles se alinha com o de cima, e o toque vai até a borda da tela.
  const solto = 'foco-dentro px-borda! text-destaque!'
  return (
    <div className="px-borda">
      <div className="flex items-center gap-4">
        <p className="min-w-0 flex-1 text-nota text-quieto">
          {comNome && <span className="block text-botao font-semibold text-texto">{som}</span>}
          <bdi className="block truncate">{meu === undefined ? t('sons.do_app') : aparar(meu, 80) || t('sons.do_mp3')}</bdi>
        </p>
        <Botao {...botao(t('sons.ouvir'))} onClick={() => void ouvir(tipo)} />
      </div>
      <div className="-ml-4 flex flex-wrap">
        <Botao tipo="leve" className={solto} {...botao(t('sons.usar_mp3'))} disabled={escolhendo} onClick={aoEscolher} />
        {meu !== undefined && (
          <Botao
            tipo="leve"
            className={solto}
            {...botao(t('sons.original'))}
            onClick={(e) => {
              // Este botão vai sumir. O foco fica no vizinho, e não volta ao começo da tela.
              ;(e.currentTarget.previousElementSibling as HTMLElement).focus()
              void voltarAoOriginal(tipo)
            }}
          />
        )}
      </div>
    </div>
  )
}

/** Trilho e bolinha com as medidas da chave. A parte cheia acaba no meio da bolinha. */
const REGUA =
  'mt-1 min-h-toque w-full cursor-pointer appearance-none rounded-full bg-transparent ' +
  '[&::-webkit-slider-runnable-track]:h-2 [&::-webkit-slider-runnable-track]:rounded-full ' +
  '[&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--color-destaque)_var(--cheio),var(--color-apagado)_var(--cheio))] ' +
  '[&::-webkit-slider-thumb]:-mt-2.5 [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none ' +
  '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-solid ' +
  '[&::-webkit-slider-thumb]:border-superficie [&::-webkit-slider-thumb]:bg-destaque [&::-webkit-slider-thumb]:shadow-marca'

function Volume() {
  const t = useT()
  const guardado = usar(config, (c) => c.sons.volume)
  const [puxando, setPuxando] = useState<number | null>(null)
  const volume = puxando ?? guardado
  // O `onChange` do React vem a cada passo do dedo. O `change` do navegador, só quando ele solta: é
  // aí que o volume é guardado e que a pessoa ouve como ficou.
  const aoSoltar = useCallback((campo: HTMLInputElement) => {
    const soltou = () => {
      void mudarSons({ volume: Number(campo.value) })
      setPuxando(null)
      if (Number(campo.value)) void ouvir('botoes')
    }
    campo.addEventListener('change', soltou)
    return () => campo.removeEventListener('change', soltou)
  }, [])
  return (
    <div className="px-borda pt-2">
      <label className="block">
        <span className="flex justify-between gap-4 font-semibold">
          {t('sons.volume')}
          <span aria-hidden className="tabular-nums">
            {porcento(volume / 100)}
          </span>
        </span>
        <input
          ref={aoSoltar}
          type="range"
          min={0}
          max={100}
          step={5}
          value={volume}
          aria-valuetext={porcento(volume / 100)}
          onChange={(e) => setPuxando(Number(e.target.value))}
          style={{ '--cheio': `calc(14px + (100% - 28px) * ${volume / 100})` } as CSSProperties}
          className={REGUA}
        />
      </label>
      {!volume && <p className="text-nota text-quieto">{t('sons.volume_zero')}</p>}
    </div>
  )
}
