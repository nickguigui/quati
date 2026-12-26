import { AnimatePresence } from 'motion/react'
import { useRef, useState, type FC } from 'react'
import { fechar, useAbaNaTela } from '../estado/abas'
import { aparar, maquina } from '../estado/endereco'
import { usar } from '../estado/loja'
import { pedidos, responder } from '../estado/pedidos'
import { aberto } from '../estado/tela'
import * as I from '../marca/icones'
import { voo } from '../movimento/voo'
import { Botao } from '../pecas/Botao'
import { CampoDeTexto } from '../pecas/CampoDeTexto'
import { Dominio } from '../pecas/Dominio'
import { Dialogo } from '../pecas/Janela'
import type { Especie, EventoPedido } from '../ponte/tipos'
import { useT, type Chave } from '../textos'

type Jeito = { titulo: Chave; nota?: Chave; sim: Chave; nao?: Chave; Icone?: FC<{ className?: string }> }
const PERMISSAO = { nota: 'pedido.so_agora', sim: 'pedido.permitir', nao: 'pedido.negar' } as const
const JEITOS: Record<Especie, Jeito> = {
  aviso: { titulo: 'pedido.aviso', sim: 'geral.ok' },
  confirma: { titulo: 'pedido.aviso', sim: 'geral.ok', nao: 'geral.cancelar' },
  pergunta: { titulo: 'pedido.aviso', sim: 'geral.ok', nao: 'geral.cancelar' },
  sairDaPagina: { titulo: 'pedido.sair', nota: 'pedido.sair_nota', sim: 'pedido.sair_sim', nao: 'pedido.sair_nao' },
  camera: { ...PERMISSAO, titulo: 'pedido.camera', Icone: I.Camera },
  microfone: { ...PERMISSAO, titulo: 'pedido.microfone', Icone: I.Microfone },
  cameraMicrofone: { ...PERMISSAO, titulo: 'pedido.camera_microfone', Icone: I.Camera },
  local: { ...PERMISSAO, titulo: 'pedido.local', Icone: I.Local },
  externo: { titulo: 'pedido.externo', nota: 'pedido.externo_nota', sim: 'pedido.abrir', nao: 'geral.cancelar', Icone: I.AbrirFora },
}

/** O pedido espera a pessoa voltar para a página: um site não aparece por cima do que é do app. */
export function Pedido() {
  const aba = useAbaNaTela()
  const ocupada = usar(aberto, (a) => a.menu || a.grade || !!a.tela || a.motorAntigo)
  const voando = usar(voo, (v) => !!v.voo)
  const atual = usar(pedidos, (p) => p.lista.find((x) => aba?.nativa && x.aba === aba.nativa))
  return <AnimatePresence>{atual && !ocupada && !voando && <Janela key={atual.pedido} pedido={atual} aba={aba!.id} />}</AnimatePresence>
}

/** Um site pode fazer a pessoa tocar rápido e trocar o que está sob o dedo. */
const CEDO_DEMAIS = 500

function Janela({ pedido, aba }: { pedido: EventoPedido; aba: number }) {
  const t = useT()
  const { titulo, nota, sim, nao, Icone } = JEITOS[pedido.especie] ?? JEITOS.confirma
  const insiste = usar(pedidos, (p) => p.seguidos > 1)
  const [resposta, setResposta] = useState(pedido.valor ?? '')
  const [abriu] = useState(() => performance.now())
  const respondido = useRef(false)
  /** A fala é da página, e não do app: `alert`, `confirm` e `prompt`. */
  const fala = titulo === 'pedido.aviso'

  const mandar = (aceita: boolean) => {
    if (respondido.current || (aceita && Icone && performance.now() - abriu < CEDO_DEMAIS)) return
    respondido.current = true
    responder(pedido, aceita, aceita && pedido.especie === 'pergunta' ? resposta : undefined)
  }

  return (
    <Dialogo
      urgente
      titulo={
        <>
          {Icone && (
            <span className="mb-3 grid size-12 place-items-center rounded-full bg-campo text-destaque [&>svg]:size-6">
              <Icone />
            </span>
          )}
          {/* De quem é o pedido vem antes, sempre com o fim do endereço à vista. */}
          <Dominio className="text-botao">{maquina(pedido.origem) || aparar(pedido.origem, 253)}</Dominio>
          <span className={fala ? 'block text-nota font-normal text-quieto' : 'mt-0.5 block'}>{t(titulo)}</span>
        </>
      }
      aoFechar={() => mandar(false)}
      botoes={
        <>
          {insiste && (
            <Botao tipo="leve" className="order-last w-full" onClick={() => fechar(aba)}>
              {t('abas.fechar_esta')}
            </Botao>
          )}
          {nao && (
            <Botao data-foco={fala ? undefined : ''} onClick={() => mandar(false)}>
              {t(nao)}
            </Botao>
          )}
          <Botao tipo="principal" data-foco={fala && pedido.especie !== 'pergunta' ? '' : undefined} onClick={() => mandar(true)}>
            {t(sim)}
          </Botao>
        </>
      }
    >
      {nota && <p className="mt-2 text-quieto">{t(nota)}</p>}
      {pedido.texto && pedido.especie !== 'sairDaPagina' && (
        <p dir="auto" className="mt-3 [overflow-wrap:anywhere] whitespace-pre-wrap">
          {aparar(pedido.texto, Icone ? 200 : 2000)}
        </p>
      )}
      {pedido.especie === 'externo' && pedido.valor && <p className="mt-1 text-nota [overflow-wrap:anywhere] text-quieto">{aparar(pedido.valor, 100)}</p>}
      {pedido.especie === 'pergunta' && (
        <form
          className="mt-3 mb-1"
          onSubmit={(e) => {
            e.preventDefault()
            mandar(true)
          }}
        >
          <CampoDeTexto data-foco="" rotulo={t('pedido.resposta')} value={resposta} onChange={(e) => setResposta(e.target.value)} />
        </form>
      )}
    </Dialogo>
  )
}
