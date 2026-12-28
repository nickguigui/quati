// O conjunto simples: as mesmas formas e o mesmo comportamento, sem vidro. Cores chapadas, sem
// desfoque e sem WebGL. É o que aparece em celular fraco e em cima dos sites.

import { useEffect, useRef, useState } from 'react'
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@ui-sdk/react/menu'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar'
import { Certo, Fechar, Lupa } from './icones'
import type { Pecas } from './pecas'
import { useConvite } from './preferencias'

/** Falso no começo. Vira verdadeiro com a tela já aberta e parada, para não pesar na entrada. */
function useDepois(liga: boolean) {
  const [ja, setJa] = useState(false)
  useEffect(() => {
    if (!liga) return
    const t = setTimeout(() => setJa(true), 700)
    return () => clearTimeout(t)
  }, [liga])
  return ja
}

/** `montado`: os menus e o painel passam a existir fechados, e o toque só tem de abrir. */
const pecas = (montado: boolean): Pecas => ({
  Campo({ valor, aoEnviar }) {
    const [texto, setTexto] = useState(valor)
    const entrada = useRef<HTMLInputElement>(null)
    useEffect(() => setTexto(valor), [valor])
    return (
      <form
        role="search"
        className="campo s-campo"
        onSubmit={(e) => {
          e.preventDefault()
          if (!texto.trim()) return
          entrada.current?.blur()
          aoEnviar(texto)
          if (!valor) setTimeout(() => setTexto(''), 900)
        }}
      >
        <Lupa />
        <input
          ref={entrada}
          aria-label="Pesquisar ou digitar endereço"
          placeholder={useConvite()}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => valor && setTexto(valor)}
          inputMode="url"
          enterKeyHint="go"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
        />
        {texto && (
          <button
            type="button"
            aria-label="Limpar"
            // O toque não tira o foco do campo, para o teclado não fechar.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              setTexto('')
              entrada.current?.focus()
            }}
          >
            <Fechar />
          </button>
        )}
      </form>
    )
  },

  Botoes: ({ nome, acoes }) => (
    <Toolbar aria-label={nome} className="s-grupo">
      {acoes.map((a) => (
        <ToolbarButton key={a.nome} aria-label={a.nome} disabled={a.desligada} aria-current={a.atual ? 'page' : undefined} onClick={a.aoTocar}>
          {a.icone}
        </ToolbarButton>
      ))}
    </Toolbar>
  ),

  Menu: ({ nome, lado, aberto, aoMudar, escondido, itens, children }) => {
    const ja = useDepois(montado)
    return (
      <Menu modal={escondido ? false : undefined} open={aberto} onOpenChange={aoMudar}>
        <MenuTrigger aria-label={nome} className="s-redondo">
          {children}
        </MenuTrigger>
        <MenuContent keepMounted={ja} finalFocus={escondido ? 'none' : undefined} side={lado} align="end" sideOffset={8} className="s-solta s-menu">
          {itens.map((item, i) => {
            if (item.tipo === 'linha') return <MenuSeparator key={i} className="s-risco" />
            if (item.tipo === 'escolha')
              return (
                <MenuGroup key={i}>
                  <MenuGroupLabel className="s-titulo-grupo">{item.titulo}</MenuGroupLabel>
                  <MenuRadioGroup value={item.valor} onValueChange={item.aoMudar}>
                    {item.opcoes.map((o) => (
                      <MenuRadioItem key={o.valor} value={o.valor} closeOnSelect className="s-item">
                        {o.nome}
                        <MenuItemIndicator className="s-marca">
                          <span className="s-ponto" />
                        </MenuItemIndicator>
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuGroup>
              )
            if (item.tipo === 'marca')
              return (
                <MenuCheckboxItem key={i} value={item.nome} checked={item.ligado} disabled={item.desligado} onCheckedChange={item.aoMudar} className="s-item">
                  {item.icone}
                  {item.nome}
                  {montado ? (
                    // Sempre no lugar: trocar o tema não precisa montar nada no menu fechado.
                    <span aria-hidden className="s-marca">
                      <Certo />
                    </span>
                  ) : (
                    <MenuItemIndicator className="s-marca">
                      <Certo />
                    </MenuItemIndicator>
                  )}
                </MenuCheckboxItem>
              )
            return (
              <MenuItem key={i} disabled={item.desligado} onSelect={item.aoEscolher} className="s-item">
                {item.icone}
                {item.nome}
              </MenuItem>
            )
          })}
        </MenuContent>
      </Menu>
    )
  },

  Painel: ({ nome, aberto, aoMudar, escondido, icone, children }) => {
    const ja = useDepois(montado)
    return (
      <Popover open={aberto} onOpenChange={aoMudar}>
        <PopoverTrigger aria-label={nome} className="s-redondo">
          {icone}
        </PopoverTrigger>
        <PopoverContent keepMounted={ja} finalFocus={escondido ? 'none' : undefined} side="bottom" align="end" sideOffset={8} className="s-solta s-painel">
          <PopoverTitle className="s-titulo">{nome}</PopoverTitle>
          {children}
        </PopoverContent>
      </Popover>
    )
  },
})

export const simples = pecas(false)
/** As mesmas peças. Outra roupa em `estilo.css`. */
export const estudio = pecas(true)
