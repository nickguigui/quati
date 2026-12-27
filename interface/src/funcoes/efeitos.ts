import type { Modulo } from '../estado/funcoes'
import { silencioso } from '../estado/silencioso'
import { comecar } from '../sons'
import { trazerMeus } from '../sons/meus'

export default {
  ligar() {
    const parar = comecar(silencioso)
    const esquecer = trazerMeus()
    return () => {
      esquecer()
      parar()
    }
  },
} satisfies Modulo
