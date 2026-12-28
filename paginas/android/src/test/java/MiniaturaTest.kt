package dev.paginas

import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class MiniaturaTest {
    private val fatos = ArrayList<String>()
    private val marcados = ArrayList<() -> Unit>()
    private val miniatura = Miniatura({ fatos.add(if (it) "esconde" else "mostra") }, { marcados.add(it) })

    private fun trocar(anonima: Boolean, nome: String) = miniatura.durante(anonima) { fatos.add(nome) }

    private fun desenhou() {
        val agora = marcados.toList()
        marcados.clear()
        agora.forEach { it() }
    }

    private fun houve(vararg esperados: String) {
        assertEquals(esperados.toList(), fatos)
        fatos.clear()
    }

    /** Aberto agora, sem aba nenhuma. */
    @Before
    fun abrir() {
        trocar(false, "início")
        desenhou()
        houve("início", "mostra")
    }

    @Test
    fun escondeAntesESoMostraDepoisDeDesenhar() {
        trocar(true, "anônima")
        houve("esconde", "anônima")
        trocar(false, "comum")
        houve("comum")
        desenhou()
        houve("mostra")
    }

    @Test
    fun voltarDepressaParaAAnonimaNaoAbreBrecha() {
        trocar(true, "anônima")
        trocar(false, "comum")
        trocar(true, "anônima")
        desenhou()
        houve("esconde", "anônima", "comum", "anônima")
    }

    @Test
    fun variasTrocasMostramUmaVezSo() {
        trocar(true, "anônima")
        trocar(false, "comum")
        trocar(false, "outra")
        desenhou()
        houve("esconde", "anônima", "comum", "outra", "mostra")
        // Entre abas comuns, o Android nem fica sabendo.
        trocar(false, "comum")
        desenhou()
        houve("comum")
    }

    @Test
    fun telaRefeitaEscondeDeNovo() {
        trocar(true, "anônima")
        miniatura.esquecer()
        fatos.clear()
        trocar(true, "anônima")
        houve("esconde", "anônima")
    }

    @Test
    fun oQueATelaVelhaMarcouNaoMostraANova() {
        trocar(true, "anônima")
        trocar(false, "comum")
        miniatura.esquecer()
        desenhou()
        houve("esconde", "anônima", "comum")
    }

    @Test
    fun trocaQueFalhaFicaEscondida() {
        trocar(true, "anônima")
        runCatching { miniatura.durante(false) { error("motor") } }
        desenhou()
        houve("esconde", "anônima")
    }

    @Test
    fun gradeComAnonimaEscondeSobreUmaAbaComum() {
        miniatura.interfaceMostra(true)
        trocar(false, "comum")
        desenhou()
        houve("esconde", "comum")
        miniatura.interfaceMostra(false)
        desenhou()
        houve("mostra")
    }

    @Test
    fun fecharAGradeNaPaginaAnonimaContinuaEscondida() {
        miniatura.interfaceMostra(true)
        trocar(true, "anônima")
        miniatura.interfaceMostra(false)
        desenhou()
        houve("esconde", "anônima")
    }
}
