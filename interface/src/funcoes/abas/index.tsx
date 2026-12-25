import { AnimatePresence } from 'motion/react'
import { abaNova, fecharGrade } from '../../acoes'
import { abas } from '../../estado/abas'
import { fotografar } from '../../estado/fotos'
import type { Modulo } from '../../estado/funcoes'
import { usar } from '../../estado/loja'
import { aberto } from '../../estado/tela'
import { Abas, NovaAba } from '../../marca/icones'
import { BotaoIcone } from '../../pecas/Botao'
import { ItemDeMenu } from '../../pecas/ItemDeMenu'
import { useT } from '../../textos'
import { Grade } from './Grade'
import { ligar } from './ligar'

function NaBarra() {
  const t = useT()
  const total = usar(abas, (e) => e.lista.length)
  const grade = usar(aberto, (a) => a.grade)
  return (
    <BotaoIcone
      nome={t('abas.botao', { n: total })}
      aria-expanded={grade}
      onClick={() => {
        if (grade) return fecharGrade()
        const { atual, vista } = abas.ler()
        // A foto chega depois da tela: o toque não espera por ela.
        if (vista === 'pagina') void fotografar(atual)
        aberto.mudar({ grade: true, menu: false })
      }}
    >
      <Abas total={total} />
    </BotaoIcone>
  )
}

function NoMenu() {
  return <ItemDeMenu icone={<NovaAba />} nome={useT()('abas.nova')} aoTocar={() => abaNova()} />
}

function NaPagina() {
  const grade = usar(aberto, (a) => a.grade)
  return <AnimatePresence>{grade && <Grade />}</AnimatePresence>
}

export default { ligar, NaBarra, NoMenu, NaPagina } satisfies Modulo
