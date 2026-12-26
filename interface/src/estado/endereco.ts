// O que se mostra de um endereço. Ele vem de site: é sempre texto, e nunca vira comando.

/**
 * O domínio de verdade, sem usuário nem caminho. Letra de outro alfabeto aparece como `xn--`. Um `blob:` é
 * um documento que o site montou na memória, e o dono dele é esse site.
 */
export function maquina(url: string) {
  try {
    return new URL(url.replace(/^blob:/, '')).host
  } catch {
    return ''
  }
}

/** Texto de site: sem fim não cabe na tela, e letras que invertem a leitura poderiam disfarçar algo. */
export const aparar = (texto: string, maximo = 300) =>
  (texto.length > maximo ? texto.slice(0, maximo) + '…' : texto).replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g, '')

/**
 * O que a barra mostra parada: o arquivo, o domínio, ou o que a pessoa pediu enquanto abre. O título é da
 * página e nunca entra aqui: uma janela em branco poderia se chamar "banco.com.br".
 */
export const naBarra = (aba: { arquivo: string | null; url: string; titulo: string; contou: boolean }, semNome: string) =>
  aba.arquivo || maquina(aba.url) || (aba.contou ? aparar(aba.url, 60) || semNome : aparar(aba.titulo))

export const semProtocolo = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
