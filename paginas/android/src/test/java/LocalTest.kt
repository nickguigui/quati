package dev.paginas

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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

    private val local get() = Local("0123456789abcdef0123456789abcdef", pasta)
    private val eu = "https://0123456789abcdef0123456789abcdef.local.quati.invalid"

    @Test
    fun soAPropriaPaginaPede() {
        assertTrue(local.podeLer(true, emptyMap()))
        assertTrue(local.podeLer(false, mapOf("Referer" to "$eu/meu%20site/index.html")))
        assertTrue(local.podeLer(false, mapOf("referer" to "$eu/", "origin" to eu)))
    }

    @Test
    fun quadroDeForaNaoPede() {
        for (ruim in listOf(
            emptyMap(),
            mapOf("Accept" to "*/*"),
            mapOf("Referer" to ""),
            mapOf("Referer" to "https://site.com/"),
            mapOf("Referer" to "https://site.com/?$eu/"),
            mapOf("Referer" to "$eu.site.com/"),
            mapOf("Referer" to "https://a@site.com/$eu"),
            mapOf("Referer" to eu.replace("https", "http") + "/"),
            mapOf("Origin" to eu),
            mapOf("Referer" to "$eu/", "Origin" to "https://site.com"),
            mapOf("Referer" to "$eu/", "Origin" to "null"),
        )) {
            assertFalse(ruim.toString(), local.podeLer(false, ruim))
        }
    }

    @Test
    fun metaReferrerPerdeOEfeito() {
        fun limpar(html: String) = String(semMetaReferrer(html.toByteArray()))
        for (tem in listOf(
            "<meta name=\"referrer\" content=\"no-referrer\">", "<META content='never' NAME = 'Referrer'>",
            "<meta name=referrer content=no-referrer>", "<meta\n  name=\"referrer\"\n  content=\"origin\"/>",
        )) {
            val depois = limpar("é $tem oi")
            assertFalse(depois, Regex("name\\s*=\\s*['\"]?referrer", RegexOption.IGNORE_CASE).containsMatchIn(depois))
            assertEquals("é $tem oi".length, depois.length)
            assertTrue(depois, depois.startsWith("é <") && depois.endsWith("> oi"))
        }
        for (fica in listOf(
            "<meta name=\"description\" content=\"referrer\">", "<a rel=\"noreferrer\" href=x>", "name=\"referrer\"",
            "<meta name=\"referrer-x\">", "<p>é ção 🐾</p>",
        )) {
            assertEquals(fica, limpar(fica))
        }
        // Qualquer byte passa inteiro, seja qual for o conjunto de letras do arquivo.
        val bytes = ByteArray(256) { it.toByte() }
        assertArrayEquals(bytes, semMetaReferrer(bytes))
    }
}
