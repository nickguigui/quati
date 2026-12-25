package dev.paginas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FreiosTest {
    @Test
    fun umaVezPorToque() {
        val f = Freio(1, 6000)
        assertTrue(f.passa(1, 100))
        assertFalse(f.passa(1, 100))
        assertFalse(f.passa(1, 5000))
        assertTrue(f.passa(2, 5001))
    }

    @Test
    fun quemInsisteNaoDescansa() {
        val f = Freio(3, 1000)
        assertEquals(3, (0L..50_000L step 500).count { f.passa(0, it) })
        assertTrue(f.passa(0, 60_000))
    }

    @Test
    fun reabrirTemLimite() {
        val agora = 1_000_000_000L
        assertTrue(podeReabrir(emptyList(), agora))
        assertFalse(podeReabrir(listOf(agora - 9_000), agora))
        assertTrue(podeReabrir(listOf(agora - 11_000), agora))
        assertFalse(podeReabrir(listOf(agora - 300_000, agora - 200_000, agora - 100_000), agora))
        assertTrue(podeReabrir(listOf(agora - 900_000, agora - 200_000, agora - 100_000), agora))
        // Relógio que voltou no tempo não pode travar o app para sempre.
        assertTrue(podeReabrir(listOf(agora + 50_000), agora))
    }
}
