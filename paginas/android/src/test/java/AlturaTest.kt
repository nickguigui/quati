package dev.paginas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AlturaTest {
    @Test
    fun soNumeroQueCabeEmUmaPagina() {
        assertEquals(2500f, lerAltura("2500"))
        assertEquals(899.81f, lerAltura("899.8095092773438")!!, 0.01f)
        assertEquals(0f, lerAltura("0"))
        val ruins = listOf(
            null, "", "null", "undefined", "NaN", "Infinity", "-1", "1e30", "33554433000", "\"2500\"", "[2500]",
            "{}", "true", "9".repeat(5_000_000),
        )
        for (ruim in ruins) assertNull(ruim?.take(20), lerAltura(ruim))
    }

    @Test
    fun paginaTravadaNaoSeguraNinguem() {
        val a = Altura(quando = 10_000)
        assertEquals(400, a.falta(10_100))
        assertEquals(0, a.falta(10_500))
        // Suspensa quinze minutos depois: o prazo já acabou, e não se espera nada.
        assertEquals(0, a.falta(910_000))
        var vezes = 0
        a.esperar { vezes++ }
        assertEquals(0, vezes)
        a.encerrar()
        assertEquals(1, vezes)
        assertNull(a.valor)
        // Quem já seguiu não segue de novo com a resposta atrasada.
        a.responder("2500")
        assertEquals(1, vezes)
    }

    @Test
    fun aRespostaSoltaTodosQueEsperam() {
        val a = Altura(quando = 0)
        val ordem = ArrayList<String>()
        a.esperar { ordem.add("um ${a.valor}") }
        a.esperar { ordem.add("dois ${a.valor}") }
        a.responder("2500")
        a.esperar { ordem.add("depois") }
        assertEquals(listOf("um 2500.0", "dois 2500.0", "depois"), ordem)
        assertEquals(0, a.falta(1))
    }
}
