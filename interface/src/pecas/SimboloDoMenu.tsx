import { MaisOpcoes } from '../marca/icones'
import { Logo } from '../marca/Logo'

/**
 * Os três pontinhos giram e viram a logo enquanto o menu está aberto. Para trocar o desenho, é só aqui.
 * É o CSS que move (`.vira`, em `interface.css`): pode mudar de ideia no meio e não ocupa o JavaScript.
 */
export function SimboloDoMenu({ aberto }: { aberto: boolean }) {
  return (
    <span aria-hidden data-aberto={aberto || undefined} className="vira grid place-items-center *:col-start-1 *:row-start-1">
      <MaisOpcoes />
      <Logo width={24} height={24} />
    </span>
  )
}
