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

    @Test
    fun perguntaVelhaNaoAparece() {
        val volta = Volta(toques = 5, quando = 10_000)
        assertTrue(volta.recente(5, 10_050))
        assertTrue(volta.recente(5, 12_999))
        assertFalse(volta.recente(5, 13_000))
        // A pessoa tocou na página: o que vier agora é novo.
        assertFalse(volta.recente(6, 10_050))
    }

    @Test
    fun limpezaEsperaAPessoaEOMotor() {
        // Ninguém mexendo, e nenhuma antes: já.
        assertEquals(0, faltaParaLimpar(agora = 10_000, ultima = null, toque = 7_000))
        assertEquals(0, faltaParaLimpar(agora = 100, ultima = null, toque = -3_000))
        // O dedo acabou de sair da tela.
        assertEquals(2_900, faltaParaLimpar(agora = 10_100, ultima = null, toque = 10_000))
        // O motor ainda ignoraria a segunda, mesmo com a tela parada.
        assertEquals(50_000, faltaParaLimpar(agora = 30_000, ultima = 10_000, toque = 0))
        assertEquals(0, faltaParaLimpar(agora = 80_000, ultima = 10_000, toque = 0))
    }

    @Test
    fun soPastaDePerfilTemNumero() {
        assertEquals(1, numeroDaPasta("Profile 1"))
        assertEquals(12, numeroDaPasta("Profile 12"))
        for (outra in listOf("Default", "Profile", "Profile ", "Profile x", "Profiles 2", "2", "Profile 2.bak")) {
            assertEquals(outra, null, numeroDaPasta(outra))
        }
    }
}
