package dev.paginas

import app.tauri.plugin.JSObject

/**
 * Algo que o site quer e só a pessoa decide: aviso, permissão ou link para outro app.
 *
 * [sistema] são as permissões do Android que faltam depois do sim.
 */
class Pedido(
    val aba: Aba,
    val origem: String,
    val especie: String,
    val texto: String? = null,
    val valor: String? = null,
    val sistema: List<String> = emptyList(),
    private val aoResponder: (sim: Boolean, texto: String?) -> Unit,
) {
    private var respondido = false

    /** Aviso trava a página até a resposta. Permissão e link não travam. */
    val trava = especie in setOf("aviso", "confirma", "pergunta", "sairDaPagina")

    /** O motor fecha o app se receber duas respostas. */
    fun responder(sim: Boolean, texto: String? = null) {
        if (respondido) return
        respondido = true
        aoResponder(sim, texto)
    }

    /** Sem perguntar, tudo é negado. Em `sairDaPagina`, negar é não deixar o site prender a pessoa. */
    fun negarSemPerguntar() = responder(especie == "sairDaPagina")
}

/** Os pedidos à espera da pessoa. No máximo um que trava e um que não trava por vez. */
class Pedidos(private val avisar: (tipo: String, dados: JSObject) -> Unit) {
    private val abertos = LinkedHashMap<Int, Pedido>()
    private var proximo = 1

    /** Recebeu o sim da pessoa e espera a permissão do Android. */
    var noSistema: Pedido? = null

    fun pedir(p: Pedido) {
        if (abertos.values.any { it.trava == p.trava } || !p.trava && noSistema != null) {
            return p.negarSemPerguntar()
        }
        val id = proximo++
        abertos[id] = p
        avisar("pedido", JSObject().apply {
            put("pedido", id)
            put("aba", p.aba.id)
            put("origem", p.origem)
            put("especie", p.especie)
            p.texto?.let { put("texto", it.take(MAXIMO)) }
            p.valor?.let { put("valor", it.take(MAXIMO)) }
        })
    }

    /** `null` se já foi cancelado: a resposta chegou tarde. */
    fun tirar(id: Int): Pedido? = abertos.remove(id)

    fun cancelar(quais: (Pedido) -> Boolean) {
        abertos.filterValues(quais).forEach { (id, p) ->
            abertos.remove(id)
            p.responder(false)
            avisar("pedidoCancelado", JSObject().put("pedido", id))
        }
        noSistema?.takeIf(quais)?.let {
            noSistema = null
            it.responder(false)
        }
    }

    private companion object {
        /** O texto vem do site e pode ter megabytes. */
        const val MAXIMO = 4000
    }
}
