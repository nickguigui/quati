// O que se mostra de um endereço. Ele vem de site: é sempre texto, e nunca vira comando.

/** O domínio de verdade, sem usuário nem caminho. Letra de outro alfabeto aparece como `xn--`. */
export function maquina(url: string) {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

/** Texto de site: sem fim não cabe na tela, e letras que invertem a leitura poderiam disfarçar algo. */
export const aparar = (texto: string, maximo = 300) =>
  (texto.length > maximo ? texto.slice(0, maximo) + '…' : texto).replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g, '')

/** O que a barra mostra parada: o domínio, ou o começo do que a pessoa pediu enquanto abre. */
export const semProtocolo = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
