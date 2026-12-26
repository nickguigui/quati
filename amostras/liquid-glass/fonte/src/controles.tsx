// Os controles do painel de ajustes. O painel é o vidro; o que fica sobre ele é liso, em todos os estilos.

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control'

export const Chave = ({ ligada, aoMudar, desligada }: { ligada: boolean; aoMudar: (ligada: boolean) => void; desligada?: boolean }) => (
  <input type="checkbox" role="switch" className="s-chave" checked={ligada} disabled={desligada} onChange={(e) => aoMudar(e.target.checked)} />
)

type Escolha<T extends string> = { nome: string; valor: T; opcoes: { valor: T; nome: string }[]; aoMudar: (valor: T) => void }

export const Opcoes = <T extends string>({ nome, valor, opcoes, aoMudar }: Escolha<T>) => (
  <SegmentedControl aria-label={nome} value={valor} onValueChange={(v) => v && aoMudar(v as T)} className="s-opcoes">
    <SegmentedControlIndicator className="s-opcoes-marca" />
    {opcoes.map((o) => (
      <SegmentedControlItem key={o.valor} value={o.valor}>
        {o.nome}
      </SegmentedControlItem>
    ))}
  </SegmentedControl>
)
