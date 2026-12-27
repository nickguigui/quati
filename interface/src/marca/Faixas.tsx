import { Palco, type NoPalco } from './Palco'
import { TONS, aneis, bordasDoRabo, type Tom } from './rabo'

/** O fundo da tela inicial no Vidro: o rabo listrado, que atravessa a tela e afina até a ponta. */
export function Faixas({ children, ...palco }: NoPalco) {
  const { deitado, margens } = palco
  const antes: Tom[] = deitado ? ['palha'] : ['ruivo', 'palha']
  return (
    <Palco
      {...palco}
      className="bg-palha text-sobre-palha"
      desenho={({ largura, altura, nome }) => {
        const rabo = bordasDoRabo(nome, deitado ? largura : altura, deitado ? 108 : 84)
        rabo[rabo.length - 1] += 200
        // Em pé, uma faixa a mais no alto, por trás da barra de endereço.
        const bordas = [...(deitado ? [-400] : [-160, (margens?.cima ?? 0) + 44]), nome, ...rabo]
        return aneis({ largura, altura, bordas, deitado }).map(({ caixa, forma }, i) => (
          <div
            key={i}
            aria-hidden
            className="absolute"
            style={{ ...caixa, background: `var(--color-${antes[i] ?? TONS[(i - antes.length) % TONS.length]})`, clipPath: `path("${forma}")` }}
          />
        ))
      }}
    >
      {children}
    </Palco>
  )
}
