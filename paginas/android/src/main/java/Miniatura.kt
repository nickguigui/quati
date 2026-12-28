package dev.paginas

/**
 * A miniatura do app na lista de apps recentes não pode mostrar nada anônimo: nem a página, nem o que
 * a interface desenha dela, como o cartão na grade.
 *
 * Ela se esconde antes de a página aparecer, e só volta depois de tudo sumir. [esconder] fala com
 * o Android, e [depois] roda algo quando a troca já foi desenhada.
 */
class Miniatura(private val esconder: (Boolean) -> Unit, private val depois: (() -> Unit) -> Unit) {
    /** `null` se não se sabe: o Android guarda a última escolha, mesmo de quando o app foi morto. */
    private var escondida: Boolean? = null
    private var vez = 0
    private var naPagina = false
    private var naInterface = false

    /** [trocar] tira da tela a aba de antes e põe a nova. */
    fun durante(anonima: Boolean, trocar: () -> Unit) {
        naPagina = anonima
        acertar(trocar)
    }

    /** Só a interface sabe quando a grade ou o início mostram algo anônimo. */
    fun interfaceMostra(sim: Boolean) {
        naInterface = sim
        acertar {}
    }

    private fun acertar(trocar: () -> Unit) {
        val esta = ++vez
        val anonimo = naPagina || naInterface
        if (anonimo) mudar(true)
        trocar()
        // Outra troca pode chegar antes. Aí é ela que decide.
        if (!anonimo && escondida != false) depois { if (vez == esta) mudar(false) }
    }

    /** A tela do app acabou. A próxima começa do zero, e o que estava marcado não vale para ela. */
    fun esquecer() {
        vez++
        naPagina = false
        naInterface = false
        escondida = null
    }

    private fun mudar(sim: Boolean) {
        if (escondida == sim) return
        esconder(sim)
        escondida = sim
    }
}
