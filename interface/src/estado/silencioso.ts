import { criarLoja } from './loja'

/** O celular está no silencioso ou só vibrando. */
export const silencioso = criarLoja<{ ligado: boolean }>({ ligado: false })
