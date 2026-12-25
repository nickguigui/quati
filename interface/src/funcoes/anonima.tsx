import { abaNova } from '../acoes'
import { abas, estaAnonimo, fechar, novaAba } from '../estado/abas'
import type { Modulo } from '../estado/funcoes'
import { AbaAnonima } from '../marca/icones'
import { ItemDeMenu } from '../pecas/ItemDeMenu'
import { useT } from '../textos'

function NoMenu() {
  return <ItemDeMenu icone={<AbaAnonima />} nome={useT()('anonima.nova')} aoTocar={() => abaNova(true)} />
}

export default {
  NoMenu,
  ligar: () => () => {
    for (const aba of abas.ler().lista) if (aba.anonima) fechar(aba.id)
    if (estaAnonimo(abas.ler())) novaAba()
  },
} satisfies Modulo
