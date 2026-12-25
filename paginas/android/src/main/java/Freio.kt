package dev.paginas

/**
 * Impede um site de repetir sem parar algo que incomoda.
 *
 * Deixa passar [maximo] vezes. Volta a deixar quando a pessoa toca de novo na página, ou depois de
 * [descanso] milissegundos sem tentativa: quem usa leitor de tela aciona links sem gerar toque.
 */
class Freio(private val maximo: Int, private val descanso: Long) {
    private var usados = 0
    private var ultimoToque = -1
    private var ultimaVez = 0L

    fun passa(toque: Int, agora: Long): Boolean {
        if (toque != ultimoToque || agora - ultimaVez > descanso) usados = 0
        ultimoToque = toque
        ultimaVez = agora
        if (usados >= maximo) return false
        usados++
        return true
    }
}
