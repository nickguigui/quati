// O Rust atende os comandos em paralelo, então dois pedidos seguidos podem chegar trocados.

/** Um de cada vez, na ordem em que foram pedidos. */
export function criarFila() {
  let ultima: Promise<unknown> = Promise.resolve()
  return <T>(f: () => Promise<T>): Promise<T> => {
    const resposta = ultima.then(f)
    ultima = resposta.catch(() => {})
    return resposta
  }
}

/** Um de cada vez. Se chegarem vários no meio do caminho, só o mais novo vai. */
export function soOMaisNovo<T>(mandar: (dado: T) => Promise<unknown>) {
  let andando = false
  let proximo: { dado: T } | null = null
  return async (dado: T) => {
    proximo = { dado }
    if (andando) return
    andando = true
    while (proximo) {
      const { dado }: { dado: T } = proximo
      proximo = null
      await mandar(dado).catch(() => {})
    }
    andando = false
  }
}
