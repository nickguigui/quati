package dev.paginas

/**
 * A altura em que a página diz estar quando sai da frente.
 *
 * A do motor só muda no quadro seguinte, e página escondida pode não ter quadro seguinte. Quem
 * responde é o site, no tempo dele: a resposta pode ser qualquer coisa, ou nunca vir.
 */
class Altura(private val quando: Long) {
    /** Em medida de página. `null` se ela não respondeu, ou se a resposta não serve. */
    var valor: Float? = null
        private set
    private var encerrada = false
    private val esperam = ArrayList<() -> Unit>()

    /** O que ainda vale a pena esperar. O prazo corre desde a pergunta, e não desde a espera. */
    fun falta(agora: Long) = if (encerrada) 0 else (quando + PRAZO_MS - agora).coerceIn(0, PRAZO_MS)

    fun esperar(fim: () -> Unit) {
        if (encerrada) fim() else esperam.add(fim)
    }

    fun responder(texto: String?) {
        valor = lerAltura(texto)
        encerrar()
    }

    /** Respondida ou sem prazo: quem esperava segue, uma vez só. */
    fun encerrar() {
        encerrada = true
        val todos = esperam.toList()
        esperam.clear()
        todos.forEach { it() }
    }

    companion object {
        const val PRAZO_MS = 500L

        /** A soma com sinal obriga a resposta a ser um número, por mais que a página troque a medida. */
        const val PERGUNTA = "+visualViewport.pageTop"
    }
}

/** A maior página que o motor monta tem 2^25 pontos. */
private const val MAIOR_PAGINA = 33_554_432f

internal fun lerAltura(texto: String?): Float? =
    texto?.takeIf { it.length <= 40 }?.toFloatOrNull()?.takeIf { it in 0f..MAIOR_PAGINA }
