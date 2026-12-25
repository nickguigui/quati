// O conjunto de vidro. Só usa os componentes de `components/liquid-glass`, que não são alterados:
// aqui entram apenas propriedades previstas e classes de tamanho.

import { useEffect, useState } from 'react'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import {
  GlassMenu,
  GlassMenuCheckboxItem,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuItem,
  GlassMenuLabel,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from '@/components/liquid-glass/glass-menu'
import { GlassPopover, GlassPopoverContent, GlassPopoverTitle, GlassPopoverTrigger } from '@/components/liquid-glass/glass-popover'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { Lupa } from './icones'
import type { Pecas } from './pecas'
import { useConvite, usePreferencias } from './preferencias'

/** A cor de "ligado", em cada tema. Os controles pedem um valor, não uma variável de CSS. */
const useLigado = () => (usePreferencias().tema === 'escuro' ? '#F08B4E' : '#B8481C')

const LINHA = 'min-h-12'

export const vidro: Pecas = {
  Campo({ valor, aoEnviar }) {
    const [texto, setTexto] = useState(valor)
    useEffect(() => setTexto(valor), [valor])
    return (
      <form
        role="search"
        className="campo"
        onSubmit={(e) => {
          e.preventDefault()
          if (texto.trim()) aoEnviar(texto)
        }}
      >
        <GlassInput
          size="lg"
          className="w-full"
          inputClassName="placeholder:text-current/80!"
          start={<Lupa />}
          aria-label="Pesquisar ou digitar endereço"
          placeholder={useConvite()}
          clearLabel="Limpar"
          value={texto}
          onValueChange={setTexto}
          inputMode="url"
          enterKeyHint="go"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
        />
      </form>
    )
  },

  Botoes: ({ nome, acoes }) => (
    <GlassButtonGroup aria-label={nome} size="lg" className="flex-1 deitado:flex-none">
      {acoes.map((a) => (
        <GlassButtonGroupItem key={a.nome} aria-label={a.nome} disabled={a.desligada} onClick={a.aoTocar} className="toque flex-1 px-0 deitado:w-14">
          {a.icone}
        </GlassButtonGroupItem>
      ))}
    </GlassButtonGroup>
  ),

  Menu: ({ nome, lado, aberto, aoMudar, itens, children }) => (
    <GlassMenu open={aberto} onOpenChange={aoMudar}>
      <GlassMenuTrigger aria-label={nome} className="w-12 px-0">
        {children}
      </GlassMenuTrigger>
      <GlassMenuContent side={lado} align="end" className="min-w-60">
        {itens.map((item, i) => {
          if (item.tipo === 'linha') return <GlassMenuSeparator key={i} />
          if (item.tipo === 'escolha')
            return (
              <GlassMenuGroup key={i}>
                <GlassMenuLabel className="text-[13px] opacity-80">{item.titulo}</GlassMenuLabel>
                <GlassMenuRadioGroup value={item.valor} onValueChange={item.aoMudar}>
                  {item.opcoes.map((o) => (
                    <GlassMenuRadioItem key={o.valor} value={o.valor} closeOnSelect className={LINHA}>
                      {o.nome}
                    </GlassMenuRadioItem>
                  ))}
                </GlassMenuRadioGroup>
              </GlassMenuGroup>
            )
          if (item.tipo === 'marca')
            return (
              <GlassMenuCheckboxItem key={i} value={item.nome} checked={item.ligado} disabled={item.desligado} onCheckedChange={item.aoMudar} className={LINHA}>
                {item.icone}
                {item.nome}
              </GlassMenuCheckboxItem>
            )
          return (
            <GlassMenuItem key={i} disabled={item.desligado} onSelect={item.aoEscolher} className={LINHA}>
              {item.icone}
              {item.nome}
            </GlassMenuItem>
          )
        })}
      </GlassMenuContent>
    </GlassMenu>
  ),

  Painel: ({ nome, aberto, aoMudar, icone, children }) => (
    <GlassPopover open={aberto} onOpenChange={aoMudar} from="top">
      <GlassPopoverTrigger aria-label={nome} className="w-12 px-0">
        {icone}
      </GlassPopoverTrigger>
      <GlassPopoverContent over="edge" align="end" className="w-[21.5rem]">
        <GlassPopoverTitle>{nome}</GlassPopoverTitle>
        {children}
      </GlassPopoverContent>
    </GlassPopover>
  ),

  Chave({ ligada, aoMudar, desligada }) {
    const cor = useLigado()
    return <Switch size="md" label="" color={cor} checked={ligada} onChange={aoMudar} disabled={desligada} />
  },

  Opcoes: ({ nome, valor, opcoes, aoMudar }) => (
    <GlassTabs aria-label={nome} size="lg" className="opcoes" value={valor} onValueChange={aoMudar} options={opcoes.map((o) => ({ value: o.valor, label: o.nome }))} />
  ),
}
