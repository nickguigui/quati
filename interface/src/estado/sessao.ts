/** Como o app começou. Quem escreve é `main.tsx`; quem lê é a função `abas`, para saber o que devolver. */
export const sessao = {
  /** Resolve quando o motor já disse se tem abas. Antes disso, não dá para saber quais voltam. */
  motor: Promise.resolve() as Promise<void>,
  /** A interface recomeçou, e as abas continuam abertas no motor. */
  viva: false,
  /** O app caiu e abriu de novo sozinho: a última página pode ter sido a culpada. */
  reabriu: false,
}
