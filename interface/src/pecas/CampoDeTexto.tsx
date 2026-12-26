import type { InputHTMLAttributes, ReactNode, Ref } from 'react'

type Props = InputHTMLAttributes<HTMLInputElement> & { rotulo: string; icone?: ReactNode; ref?: Ref<HTMLInputElement>; mostrarRotulo?: boolean }

export function CampoDeTexto({ rotulo, icone, mostrarRotulo, className = '', ...resto }: Props) {
  return (
    <label className={`block ${className}`}>
      <span className={mostrarRotulo ? 'mb-1 block text-nota text-quieto' : 'sr-only'}>{rotulo}</span>
      <span className="flex min-h-toque items-center gap-2.5 rounded-full bg-campo px-4 has-focus-visible:outline-3 has-focus-visible:outline-destaque">
        {icone && <span className="text-quieto">{icone}</span>}
        <input autoComplete="off" autoCapitalize="off" spellCheck={false} className="min-h-toque w-full min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-quieto" {...resto} />
      </span>
    </label>
  )
}
