package dev.paginas

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import java.io.File
import java.nio.file.Files

class LocalTest {
    private lateinit var base: File
    private lateinit var pasta: File

    @Before
    fun montar() {
        base = Files.createTempDirectory("local").toFile()
        pasta = File(base, "site").apply { mkdirs() }
        File(base, "segredo.txt").writeText("não")
        File(base, "site-vizinho").mkdirs()
        File(base, "site-vizinho/x.txt").writeText("não")
        File(pasta, "index.html").writeText("raiz")
        File(pasta, "meu site").mkdirs()
        File(pasta, "meu site/página #1.html").writeText("sim")
        File(pasta, "meu site/index.html").writeText("dentro")
        File(pasta, "vazia").mkdirs()
    }

    @After
    fun limpar() {
        base.deleteRecursively()
    }

    private fun ler(caminho: String) = arquivoLocal(pasta, caminho)?.readText()

    @Test
    fun entregaOQueEstaNaPasta() {
        assertEquals("raiz", ler("/index.html"))
        assertEquals("raiz", ler("/"))
        assertEquals("dentro", ler("/meu%20site/"))
        assertEquals("sim", ler("/" + codificarCaminho("meu site/página #1.html")))
    }

    @Test
    fun naoSaiDaPasta() {
        for (ruim in listOf(
            "/../segredo.txt", "/%2e%2e/segredo.txt", "/..%2fsegredo.txt", "/..%5csegredo.txt",
            "/meu%20site/../../segredo.txt", "/../site-vizinho/x.txt", "/%00", "/index.html%00.png", "/%zz",
            "/vazia", "/nada.html", "/./index.html", "/" + base.path + "/segredo.txt",
        )) {
            assertNull(ruim, ler(ruim))
        }
    }

    @Test
    fun atalhoParaForaNaoVale() {
        Files.createSymbolicLink(File(pasta, "fuga.txt").toPath(), File(base, "segredo.txt").toPath())
        Files.createSymbolicLink(File(pasta, "pasta").toPath(), base.toPath())
        Files.createSymbolicLink(File(pasta, "bom.html").toPath(), File(pasta, "index.html").toPath())
        assertNull(ler("/fuga.txt"))
        assertNull(ler("/pasta/segredo.txt"))
        assertEquals("raiz", ler("/bom.html"))
    }

    @Test
    fun tipoCerto() {
        assertEquals("text/html", tipoDe("A.HTM"))
        assertEquals("text/javascript", tipoDe("m.mjs"))
        assertEquals("application/octet-stream", tipoDe("semextensao"))
        assertEquals("application/octet-stream", tipoDe("x.exe"))
    }
}
