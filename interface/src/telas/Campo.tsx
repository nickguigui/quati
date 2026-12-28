import { useIsPresent } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type FormEvent, type MouseEvent } from 'react'
import { digitou } from '../acoes'
import { parar, recarregar, useAbaNaTela, useAnonimo } from '../estado/abas'
import { naBarra } from '../estado/endereco'
import { usar } from '../estado/loja'
import { useCamada } from '../estado/pilha'
import { tela } from '../estado/tela'
import * as I from '../marca/icones'
import { BotaoIcone } from '../pecas/Botao'
import { Dominio } from '../pecas/Dominio'
import { useT } from '../textos'
import { usePecas } from '../vidro/encaixe'

type Digitado = Pick<HTMLInputElement, 'value' | 'selectionStart' | 'selectionEnd' | 'selectionDirection'>
/**
 * O vidro e a versão simples têm cada um o seu campo. Se um sai com a pessoa digitando, o texto e o cursor ficam aqui
 * até o outro receber o foco, na mesma hora.
 */
let passagem: Digitado | null = null

/** A barra de endereço. Parada, mostra só o domínio; com o foco, o endereço inteiro. Na enxuta, Recarregar fica no menu. */
export function Campo({ solto, enxuta, curto }: { solto: boolean; enxuta: boolean; curto: boolean }) {
  const t = useT()
  const presente = useIsPresent()
  const pecas = usePecas()
  const naTela = useAbaNaTela()
  const aba = pecas ? undefined : naTela
  const anonimo = useAnonimo() && !pecas
  const teclado = usar(tela, (e) => e.margens.teclado > 0)
  const entrada = useRef<HTMLInputElement>(null)
  /** O que está sendo digitado, ou `null` com o campo parado. */
  const [texto, setTexto] = useState<string | null>(null)
  const editando = texto !== null
  /** Ganhou o foco agora, e a pessoa ainda não mexeu no texto. */
  const recem = useRef(false)

  useLayoutEffect(() => {
    const el = entrada.current
    return () => {
      if (!el || document.activeElement !== el) return
      const { value, selectionStart, selectionEnd, selectionDirection } = el
      passagem = { value, selectionStart, selectionEnd, selectionDirection }
      // Quem não pega agora não pega mais: o texto não pode aparecer em outro toque no campo.
      queueMicrotask(() => (passagem = null))
    }
  }, [])
  /** O que chegou do outro campo. O cursor só pode voltar depois de o texto estar escrito. */
  const recebido = useRef<Digitado>(null)
  useLayoutEffect(() => {
    const { selectionStart, selectionEnd, selectionDirection } = recebido.current ?? {}
    if (recebido.current) entrada.current?.setSelectionRange(selectionStart!, selectionEnd!, selectionDirection!)
    recebido.current = null
  }, [texto])

  useCamada(editando, () => entrada.current?.blur())
  // No Android, o Voltar fecha o teclado sem passar por aqui. O campo sai junto, mas só se nada foi
  // digitado: o teclado também some sozinho, e sair apagaria o texto.
  const tinhaTeclado = useRef(false)
  useEffect(() => {
    if (tinhaTeclado.current && !teclado && entrada.current?.value === endereco) entrada.current.blur()
    tinhaTeclado.current = teclado
  }, [teclado])

  const endereco = aba?.arquivo != null ? '' : (aba?.url ?? '')
  const parado = aba ? naBarra(aba, t(aba.carregando ? 'endereco.abrindo' : 'abas.sem_titulo')) : ''
  const Sinal = !aba || editando ? (anonimo ? I.AbaAnonima : I.Buscar) : aba.arquivo != null ? I.Arquivo : anonimo ? I.AbaAnonima : !aba.url ? I.Buscar : aba.segura && !aba.erro ? I.Cadeado : I.SemCadeado

  const aoEnviar = (e: FormEvent) => {
    e.preventDefault()
    const digitado = texto ?? ''
    entrada.current?.blur()
    digitou(digitado)
  }
  const mudar = (novo: string) => {
    recem.current = false
    setTexto(novo)
  }
  const campo = {
    ref: entrada,
    'aria-label': t('endereco.nome'),
    placeholder: aba ? '' : t(curto && !editando ? 'endereco.convite_curto' : anonimo ? 'endereco.convite_anonimo' : 'endereco.nome'),
    value: texto ?? (aba ? endereco || parado : ''),
    onFocus: (e: FocusEvent<HTMLInputElement>) => {
      if (passagem) {
        recebido.current = passagem
        return setTexto(passagem.value)
      }
      // A pessoa foi a outro app e voltou: o que ela digitava continua aqui.
      if (editando) return
      setTexto(endereco)
      e.target.select()
      recem.current = true
    },
    onClick: (e: MouseEvent<HTMLInputElement>) => {
      // O primeiro toque põe o cursor no meio do texto e desfaz a seleção.
      const { selectionStart, selectionEnd } = e.currentTarget
      if (recem.current && selectionStart === selectionEnd) e.currentTarget.select()
      recem.current = false
    },
    // Ao ir a outro app, o campo é avisado, mas continua sendo o escolhido da página.
    onBlur: (e: FocusEvent<HTMLInputElement>) => document.activeElement !== e.target && setTexto(null),
    inputMode: 'url',
    enterKeyHint: 'go',
    autoCapitalize: 'off',
    autoCorrect: 'off',
    autoComplete: 'off',
    spellCheck: false,
  } as const

  if (pecas)
    return (
      <form role="search" data-campo={presente || undefined} className="flex min-w-0 flex-1" onSubmit={aoEnviar}>
        <pecas.Campo {...campo} aoMudar={mudar} sinal={<Sinal />} limpar={t('endereco.limpar')} />
      </form>
    )

  return (
    <form
      role="search"
      data-campo={presente || undefined}
      className={`troca-cor relative flex min-h-toque min-w-0 flex-1 items-center rounded-full pl-4 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-destaque ${solto ? 'bg-superficie shadow-barra' : 'bg-campo'}`}
      onSubmit={aoEnviar}
    >
      <span className="text-quieto">
        <Sinal />
        {aba && !editando && (
          <span className="sr-only">
            {aba.arquivo != null ? t('endereco.arquivo') : aba.segura ? t('endereco.segura') : t('endereco.insegura')}
          </span>
        )}
      </span>
      <span className="relative ml-2.5 flex min-w-0 flex-1 items-center self-stretch">
        <input
          {...campo}
          onChange={(e) => mudar(e.target.value)}
          className={`absolute inset-0 w-full truncate bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-quieto placeholder:opacity-100 ${editando || !aba ? '' : 'text-transparent'}`}
        />
        {aba && !editando && (
          <span aria-hidden className="pointer-events-none flex min-w-0 flex-1 items-center gap-2">
            {!aba.segura && aba.url && <span className="shrink-0 text-nota font-semibold text-perigo max-[340px]:hidden">{t('endereco.insegura')}</span>}
            <Dominio className="min-w-0 flex-1 font-medium">{parado}</Dominio>
          </span>
        )}
      </span>
      {editando && texto ? (
        <BotaoIcone
          nome={t('endereco.limpar')}
          className="text-quieto"
          // O toque não tira o foco do campo: o teclado continua aberto.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            setTexto('')
            entrada.current?.focus()
          }}
        >
          <I.Fechar />
        </BotaoIcone>
      ) : aba && !editando && (aba.carregando || !enxuta) ? (
        <BotaoIcone nome={aba.carregando ? t('endereco.parar') : t('endereco.recarregar')} className="text-quieto" onClick={aba.carregando ? parar : recarregar}>
          {aba.carregando ? <I.Parar /> : <I.Recarregar />}
        </BotaoIcone>
      ) : (
        <span className="w-4" />
      )}
    </form>
  )
}
