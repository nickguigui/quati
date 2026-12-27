import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { aplicarPacote, ligarFuncao, PACOTES, pacoteDe, voltarAoPadrao } from '../estado/funcoes'
import { funcoes } from '../estado/ligadas'
import { usar } from '../estado/loja'
import { aberto, SITES_NA_FRENTE } from '../estado/tela'
import { Buscar } from '../marca/icones'
import { Botao } from '../pecas/Botao'
import { CampoDeTexto } from '../pecas/CampoDeTexto'
import { Chave } from '../pecas/Escolhas'
import { Dialogo, TelaInteira } from '../pecas/Janela'
import { nomeDaFuncao, notaDaFuncao, Previa, Rabo } from '../pecas/Pacotes'
import type { Funcao } from '../ponte/tipos'
import { useT } from '../textos'

export function Funcoes() {
  const t = useT()
  const lista = usar(funcoes, (f) => f.lista)
  const [busca, setBusca] = useState('')
  const [padrao, setPadrao] = useState(false)
  const pacote = pacoteDe(lista)

  const procura = busca.trim().toLocaleLowerCase()
  const acha = ({ id }: Funcao) => `${t(nomeDaFuncao(id))} ${t(notaDaFuncao(id))}`.toLocaleLowerCase().includes(procura)
  // No computador não há o que vibrar, e a barra não sai da tela: sem chave, para não ser um botão que não faz nada.
  const soCelular = (f: Funcao) => SITES_NA_FRENTE && ['vibracao', 'barra_some'].includes(f.id)
  const agora = lista.filter((f) => f.disponivel && !soCelular(f) && acha(f))
  const semChave = lista.filter((f) => soCelular(f) && acha(f))
  const depois = lista.filter((f) => !f.disponivel && acha(f))

  return (
    <TelaInteira titulo={t('funcoes.titulo')} aoVoltar={() => aberto.mudar({ tela: null })}>
      <CampoDeTexto className="px-borda" rotulo={t('funcoes.buscar')} placeholder={t('funcoes.buscar')} icone={<Buscar />} enterKeyHint="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {!procura && (
        <section aria-label={t('funcoes.pacotes')} className="mt-4 px-borda">
          <div role="radiogroup" aria-label={t('funcoes.pacotes')} className="flex flex-wrap rounded-painel bg-campo p-1">
            {PACOTES.map((p) => (
              <label key={p} className="troca-cor flex min-h-toque flex-auto cursor-pointer items-center justify-center rounded-[20px] px-2 text-botao font-semibold has-checked:bg-superficie has-checked:shadow-marca has-focus-visible:outline-3 has-focus-visible:-outline-offset-3">
                <input type="radio" name="pacote" className="sr-only" checked={pacote === p} onChange={() => void aplicarPacote(p)} />
                {t(`pacote.${p}`)}
              </label>
            ))}
          </div>
          <div className="px-1 pt-1" aria-live="polite">
            {pacote ? (
              <>
                <p className="mt-2 mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                  {t(`pacote.${pacote}_nota`)}
                  <Rabo pacote={pacote} />
                </p>
                <Previa pacote={pacote} />
              </>
            ) : (
              <p className="mt-2">{t('funcoes.seu_jeito')}</p>
            )}
          </div>
        </section>
      )}
      {agora.length > 0 && (
        <section className="mt-7">
          <h2 className="px-borda text-titulo font-semibold">{t('funcoes.agora')}</h2>
          <ul className="mt-1">
            {agora.map((f) => (
              <li key={f.id} className="border-b border-risco last:border-0">
                <Chave nome={t(nomeDaFuncao(f.id))} nota={t(notaDaFuncao(f.id))} ligada={f.ligada} aoMudar={(ligada) => void ligarFuncao(f.id, ligada)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {semChave.map((f) => (
        <SemChave key={f.id} funcao={f} extra={t('funcoes.so_celular')} />
      ))}
      {depois.length > 0 && (
        <section className="mt-7">
          <h2 className="px-borda text-titulo font-semibold">{t('funcoes.depois')}</h2>
          <p className="mt-1 px-borda text-nota text-quieto">{t('funcoes.depois_nota')}</p>
          <ul className="mt-1 divide-y divide-risco">
            {depois.map((f) => (
              <li key={f.id}>
                <SemChave funcao={f} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {agora.length + semChave.length + depois.length === 0 && (
        <p role="status" className="mt-7 px-borda [overflow-wrap:anywhere]">
          {t('funcoes.nada', { busca: busca.trim() })}
        </p>
      )}
      {!procura && (
        <div className="px-borda">
          <Botao className="mt-7 w-full" onClick={() => setPadrao(true)}>
            {t('funcoes.padrao')}
          </Botao>
        </div>
      )}
      <AnimatePresence>
        {padrao && (
          <Dialogo
            titulo={t('funcoes.padrao_titulo')}
            aoFechar={() => setPadrao(false)}
            botoes={
              <>
                <Botao onClick={() => setPadrao(false)}>{t('geral.cancelar')}</Botao>
                <Botao
                  tipo="principal"
                  onClick={() => {
                    setPadrao(false)
                    void voltarAoPadrao()
                  }}
                >
                  {t('funcoes.padrao')}
                </Botao>
              </>
            }
          >
            <p className="mt-2 text-quieto">{t('funcoes.padrao_nota')}</p>
          </Dialogo>
        )}
      </AnimatePresence>
    </TelaInteira>
  )
}

function SemChave({ funcao: { id }, extra }: { funcao: Funcao; extra?: string }) {
  const t = useT()
  return (
    <div className="px-borda py-3 text-quieto">
      <span className="block font-semibold hyphens-auto">{t(nomeDaFuncao(id))}</span>
      <span className="mt-0.5 block text-nota">
        {t(notaDaFuncao(id))} {extra}
      </span>
    </div>
  )
}
