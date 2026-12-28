package dev.paginas

import dev.paginas.Sentido.Companion.BAIXO
import dev.paginas.Sentido.Companion.CIMA
import dev.paginas.Sentido.Companion.TOPO
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Uma página de 5000, em uma tela de 1000, com barras de 50 em cima e 40 embaixo. Folga de 20. */
class SentidoTest {
    private val s = Sentido(20)
    private var y = 0
    private var fim = 4000

    @Before
    fun barras() {
        s.layout(50, 40, 0)
    }

    /** Vai até `para` em passos de 10, como o dedo faz, e devolve tudo o que foi dito. */
    private fun rolar(para: Int, dela: Boolean = true, podeSumir: Boolean = true): List<String> {
        val dito = ArrayList<String>()
        while (y != para) {
            y += (para - y).coerceIn(-10, 10)
            s.andou(y, fim - y, dela, podeSumir)?.let { dito.add(it) }
        }
        return dito
    }

    private fun layout(cima: Int, baixo: Int): Int {
        val ajuste = s.layout(cima, baixo, y)
        y += ajuste
        return ajuste
    }

    @Test
    fun soFalaQuandoOSentidoMuda() {
        assertEquals(listOf(BAIXO), rolar(1000))
        assertEquals(listOf(CIMA), rolar(500))
        assertEquals(listOf(BAIXO, CIMA, TOPO), rolar(800) + rolar(0))
        assertTrue(rolar(0).isEmpty())
    }

    @Test
    fun menosQueAFolgaNaoConta() {
        rolar(1000)
        assertTrue(rolar(985).isEmpty())
        assertTrue("subiu 15 e desceu de novo", rolar(1200).isEmpty())
        assertEquals(listOf(CIMA), rolar(1180))
    }

    @Test
    fun scriptDoSiteNaoConta() {
        assertTrue(rolar(2000, dela = false).isEmpty())
        assertTrue("um pulo só", s.andou(3000, 1000, false, true) == null)
        y = 3000
        // Soma do script não sobra para a pessoa: ela ainda precisa da folga inteira.
        assertTrue(rolar(3010).isEmpty())
        assertEquals(listOf(BAIXO), rolar(3020))
        assertTrue("nem para cima", rolar(2000, dela = false).isEmpty())
        assertEquals("o topo só mostra a barra", listOf(TOPO), rolar(0, dela = false))
    }

    @Test
    fun comLeitorDeTelaNuncaSome() {
        assertTrue(rolar(2000, podeSumir = false).isEmpty())
        rolar(2100)
        assertEquals("mas volta", listOf(CIMA), rolar(2000, podeSumir = false))
    }

    @Test
    fun pertoDoTopoEDoFimNaoSome() {
        // Precisa passar da barra e da folga, para o texto poder ficar parado.
        assertTrue(rolar(60).isEmpty())
        assertEquals(listOf(BAIXO), rolar(70))

        s.esquecer(y)
        fim = y + 55
        assertTrue("passada a folga, sobram menos que os 40 de baixo", rolar(fim).isEmpty())
    }

    @Test
    fun paginaCurtaNaoSome() {
        fim = 80
        assertTrue(rolar(80).isEmpty())
    }

    @Test
    fun oTextoFicaParadoQuandoABarraSomeEVolta() {
        rolar(1000)
        assertEquals("a área sobe 50, e a página volta 50", -50, layout(0, 0))
        assertTrue("e isso não é sentido", rolar(1200).isEmpty())
        assertEquals(listOf(CIMA), rolar(1100))
        assertEquals(50, layout(50, 40))
        assertEquals(1150, y)
    }

    @Test
    fun noFimOMotorPuxaENinguemSubiu() {
        rolar(1000)
        layout(0, 0)
        y = 3990
        s.esquecer(y)
        fim = 3910
        // Mesmo com o dedo na tela: a página encolheu, e não a pessoa que subiu.
        assertNull(s.andou(3910, 0, true, true))
    }

    @Test
    fun layoutSemBarraEscondidaNaoMexeNaPagina() {
        rolar(60)
        assertEquals("outra barra, com o texto onde está", 0, layout(80, 40))
        assertEquals(0, layout(50, 40))
        assertEquals("sumiu por outro motivo", 0, layout(0, 0))
    }

    @Test
    fun noTopoAPaginaDesceComABarra() {
        rolar(1000)
        layout(0, 0)
        assertEquals(listOf(CIMA, TOPO), rolar(0))
        assertEquals(0, layout(50, 40))
    }

    @Test
    fun quemSubiuAntesDeABarraSumirNaoFicaPresoNoTopo() {
        rolar(70)
        y = 30
        s.andou(30, fim - 30, false, true)
        assertEquals(-29, layout(0, 0))
        assertEquals("ainda dá para subir e trazer a barra", listOf(TOPO), rolar(0))
    }

    @Test
    fun esqueceQuandoAsBarrasVoltam() {
        rolar(1000)
        layout(0, 0)
        // A interface trouxe a barra por conta própria, para fazer uma pergunta.
        layout(50, 40)
        assertEquals("e ela pode sumir de novo", listOf(BAIXO), rolar(1200))
    }

    /** O site troca a página por uma lista que rola por dentro, com uma barra falsa no alto. */
    @Test
    fun aBarraVoltaMesmoQueAPaginaNaoRole() {
        val dedo = Gesto(20f)
        rolar(1000)
        layout(0, 0)
        dedo.tocou(300f)
        assertFalse("o dedo tremeu", dedo.arrastou(315f, 0))
        assertTrue("puxou para voltar", dedo.arrastou(325f, 16))
        assertEquals(CIMA, s.mostrar())
        assertNull("uma vez só", s.mostrar())
        assertEquals("e o texto fica parado", 50, layout(50, 40))
        assertEquals("depois, some como sempre", listOf(BAIXO), rolar(1200))
    }

    /** O site chama a barra com `pushState` e a esconde logo em seguida, com o dedo da pessoa ainda rolando. */
    private fun cruzar() {
        rolar(1000)
        layout(0, 0)
        assertEquals(CIMA, s.mostrar())
        assertEquals("some antes de a altura dela chegar", listOf(BAIXO), rolar(1200))
        layout(50, 40)
        assertFalse("o motor esqueceu", s.escondeu)
        layout(0, 0)
    }

    @Test
    fun oAvisoQueCruzaComAAlturaNaoPrendeABarra() {
        cruzar()
        assertEquals("puxar traz", CIMA, s.mostrar())
        layout(50, 40)
        assertNull("já está à vista", s.mostrar())
        assertEquals("depois, some como sempre", listOf(BAIXO), rolar(1400))
    }

    @Test
    fun oAvisoQueCruzaComAAlturaNaoImpedeSubir() {
        cruzar()
        assertEquals("subir traz", listOf(CIMA), rolar(1000))
    }

    @Test
    fun oSiteNaoPrendeABarraRepetindo() {
        cruzar()
        repeat(5) {
            assertEquals("vez $it", CIMA, s.mostrar())
            assertEquals(listOf(BAIXO), rolar(y + 100))
            layout(50, 40)
            layout(0, 0)
        }
        assertEquals(CIMA, s.mostrar())
    }

    @Test
    fun semBarraEscondidaNaoHaOQueMostrar() {
        assertNull(s.mostrar())
        rolar(1000)
        rolar(900)
        assertNull(s.mostrar())
    }

    @Test
    fun esqueceNaPaginaENaAbaNova() {
        rolar(1000)
        layout(0, 0)
        y = 700
        s.esquecer(y)
        assertFalse(s.escondeu)
        assertEquals("a volta é de outra página", 0, layout(50, 40))
        assertEquals(listOf(BAIXO), rolar(900))
    }
}

class GestoTest {
    private val g = Gesto(10f)

    private fun arrastar(de: Float, para: Float, inicio: Long = 0): Long {
        g.tocou(de)
        g.arrastou(para, inicio + 16)
        return inicio + 16
    }

    @Test
    fun contaSoNoSentidoDoDedo() {
        val t = arrastar(500f, 400f)
        assertTrue("dedo sobe, página desce", g.moveu(5, t))
        assertFalse(g.moveu(-5, t))
        g.arrastou(450f, t)
        assertTrue(g.moveu(-5, t))
        assertFalse(g.moveu(5, t))
    }

    @Test
    fun toqueNaoE() {
        assertFalse("ninguém tocou", g.moveu(500, 0))
        val t = arrastar(500f, 495f)
        assertFalse("o dedo tremeu", g.moveu(500, t))
        g.soltou(t)
        assertFalse(g.moveu(500, t + 1))
    }

    @Test
    fun dedoParadoNaoRola() {
        val t = arrastar(500f, 400f)
        assertFalse(g.moveu(500, t + 1_000))
        g.arrastou(399f, t + 1_000)
        assertTrue("mexeu de novo", g.moveu(5, t + 1_001))
    }

    @Test
    fun embaloDuraEnquantoAPaginaAnda() {
        var t = arrastar(500f, 400f)
        g.soltou(t)
        repeat(20) {
            t += 100
            assertTrue(g.moveu(30, t))
        }
        assertFalse("parou, e depois um script", g.moveu(30, t + 1_000))
        assertFalse(g.moveu(30, t + 1_001))
    }

    @Test
    fun scriptNaoEmendaNoEmbaloParaSempre() {
        var t = arrastar(500f, 400f)
        g.soltou(t)
        val inicio = t
        while (g.moveu(30, t)) t += 16
        assertTrue(t - inicio in 1_000..5_000)
    }

    @Test
    fun oToqueSeguinteParaOEmbalo() {
        val t = arrastar(500f, 400f)
        g.soltou(t)
        g.tocou(300f)
        assertFalse(g.moveu(30, t + 10))
    }

    @Test
    fun puxarParaVoltarContaSemAPaginaRolar() {
        g.tocou(500f)
        assertFalse("a página desce", g.arrastou(400f, 16))
        assertFalse("menos que a folga", g.arrastou(408f, 32))
        assertTrue("mudou de ideia no mesmo toque", g.arrastou(412f, 48))
        g.tocou(500f)
        assertFalse(g.arrastou(400f, 64))
    }

    @Test
    fun rodaETecla() {
        g.impulso(DESCE, 0)
        assertTrue(g.moveu(100, 200))
        assertFalse(g.moveu(-100, 200))
        assertFalse(g.moveu(100, 2_000))
        g.impulso(SOBE, 3_000)
        assertTrue(g.moveu(-100, 3_100))
    }
}

class PontoTest {
    private val p = Ponto()

    @Test
    fun pontoNovoConta() {
        assertTrue(p.mudou(0, 1))
        assertTrue("pushState", p.mudou(1, 2))
        assertTrue("voltou", p.mudou(0, 2))
        assertTrue("e foi a outro lugar", p.mudou(1, 2))
    }

    @Test
    fun trocarOEnderecoNoMesmoPontoNaoConta() {
        p.mudou(3, 4)
        repeat(5) { assertFalse("replaceState", p.mudou(3, 4)) }
    }

    @Test
    fun comOHistoricoCheioContaSempre() {
        p.mudou(49, 50)
        assertTrue("os números não mudam mais", p.mudou(49, 50))
    }
}
