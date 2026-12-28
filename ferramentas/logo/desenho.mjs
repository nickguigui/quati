// O desenho parado da logo, tirado de quem a anima no app. Quem usa é o gerar.py.
import { CABECA, LINGUA, OLHO, OLHOS, preparar, VAO, VAO_DA_CABECA } from '../../interface/src/marca/cobra.ts'

console.log(JSON.stringify({ ...preparar()(1), desenhoDaCabeca: CABECA, vaoDaCabeca: VAO_DA_CABECA, desenhoDaLingua: LINGUA, olhos: OLHOS, olho: OLHO, larguraDoVao: VAO }))
