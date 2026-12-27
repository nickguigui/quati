import type { Modulo } from '../estado/funcoes'
import { silencioso } from '../estado/silencioso'
import { comecar } from '../sons'

export default { ligar: () => comecar(silencioso) } satisfies Modulo
