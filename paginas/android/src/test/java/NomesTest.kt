package dev.paginas

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NomesTest {
    @Test
    fun nomeNuncaECaminho() {
        assertEquals("passwd", nomeLimpo("../../etc/passwd"))
        assertEquals("x.dll", nomeLimpo("..\\..\\windows\\x.dll"))
        assertEquals("b", nomeLimpo("a/b/"))
        for (vazio in listOf("", ".", "..", "/", "...", " . ", "\u0000", "\u202E")) {
            assertEquals("arquivo", nomeLimpo(vazio))
        }
        assertEquals("bashrc", nomeLimpo(".bashrc"))
        assertEquals("ab.txt", nomeLimpo("a\u0000<>:\"|?*b.txt"))
    }

    @Test
    fun extensaoVerdadeiraAparece() {
        // A letra invisível U+202E inverte a leitura, e "gpj.apk" apareceria como "kpa.jpg".
        assertEquals("fotogpj.apk", nomeLimpo("foto\u202Egpj.apk"))
        assertEquals("conta.pdf.apk", nomeLimpo("conta.pdf" + " ".repeat(200) + ".apk"))
        assertEquals("a b.txt", nomeLimpo("a\r\n\tb.txt"))
    }

    @Test
    fun nomeLongoGuardaAExtensao() {
        val n = nomeLimpo("á".repeat(500) + ".html")
        assertTrue(n, n.endsWith("á.html"))
        assertTrue(n.toByteArray().size <= 150)
        // Um desenho ocupa duas posições, e metade dele não é letra nenhuma.
        val emoji = nomeLimpo("🐾".repeat(100))
        assertFalse(emoji.last().isHighSurrogate())
        assertTrue(emoji.toByteArray().size <= 150)
        assertTrue(nomeLimpo("x." + "y".repeat(500)).length <= 150)
    }

    private fun nome(disposicao: String, url: String = "https://s.com/", tipo: String = "") =
        nomeDaBaixa(disposicao, url, tipo) { if (it == "application/pdf") "pdf" else null }

    @Test
    fun nomeDoServidorVemAntes() {
        assertEquals("a b.pdf", nome("attachment; filename=\"a b.pdf\"", "https://s.com/outro.zip"))
        assertEquals("nota.pdf", nome("attachment; filename=nota.pdf; size=3"))
        assertEquals("relatório.pdf", nome("attachment; filename=\"x.pdf\"; filename*=UTF-8''relat%C3%B3rio.pdf"))
        assertEquals("é.txt", nome("attachment; filename*=iso-8859-1'pt'%E9.txt"))
        assertEquals("senha.txt", nome("attachment; filename=\"..%2F..%2Fsenha.txt\""))
        assertEquals("aspas.txt", nome("attachment; filename=\"as\\\"pas.txt\""))
    }

    @Test
    fun semNomeDoServidorValeOEndereco() {
        assertEquals("foto 1.jpg", nome("", "https://s.com/a/foto%201.jpg?w=3#x"))
        assertEquals("baixar.pdf", nome("inline", "https://s.com/baixar?id=../x.exe", "application/pdf; q=1"))
        assertEquals("arquivo.pdf", nome("", "https://s.com", "application/pdf"))
        assertEquals("arquivo.pdf", nome("", "blob:https://s.com/1-2-3", "application/pdf"))
        assertEquals("arquivo", nome("", "data:application/x;base64,AA/BB.exe"))
        assertEquals("100%", nome("", "https://s.com/100%"))
    }

    @Test
    fun enderecoData() {
        val (tipo, bytes) = lerData("data:image/png;base64,AAEC")!!
        assertEquals("image/png", tipo)
        assertArrayEquals(byteArrayOf(0, 1, 2), bytes)
        assertEquals("oi, á", String(lerData("data:,oi%2C%20%C3%A1")!!.second))
        assertEquals("text/plain", lerData("data:,x")!!.first)
        assertNull(lerData("data:semvirgula"))
        assertNull(lerData("https://x,y"))
        assertNull(lerData("data:;base64,A"))
    }

    private fun comBytes(nome: String, letras: java.nio.charset.Charset, lidoComo: java.nio.charset.Charset) =
        "attachment; filename=\"" + String(nome.toByteArray(letras), lidoComo) + "\""

    @Test
    fun acentoEmUtf8Cru() {
        // Lido como UTF-8 pelo motor, e também com cada byte virando uma letra.
        for (lido in listOf(Charsets.UTF_8, Charsets.ISO_8859_1)) {
            assertEquals("foto das férias.bin", nome(comBytes("foto das férias.bin", Charsets.UTF_8, lido)))
            assertEquals("фото.jpg", nome(comBytes("фото.jpg", Charsets.UTF_8, lido)))
        }
    }

    @Test
    fun acentoEmLatin1() {
        assertEquals("ação é.txt", nome(comBytes("ação é.txt", Charsets.ISO_8859_1, Charsets.ISO_8859_1)))
        assertEquals("férias.txt", nome("attachment; filename=\"f%E9rias.txt\""))
        assertEquals("férias.pdf", nome("", "https://s.com/f%E9rias.pdf"))
    }

    /** É como chega do Android: o motor lê latin-1 como UTF-8, e a letra se perde. */
    @Test
    fun acentoPerdidoVemDoEndereco() {
        val perdido = comBytes("foto das férias.bin", Charsets.ISO_8859_1, Charsets.UTF_8)
        assertTrue(perdido.contains('\uFFFD'))
        for (url in listOf(
            "https://s.com/pequeno?nome=foto%20das%20f%C3%A9rias.bin", "https://s.com/x?a=1&nome=foto+das+f%C3%A9rias.bin",
            "https://s.com/foto%20das%20f%E9rias.bin?x#y", "https://s.com/ver?arquivo=%2Fdados%2Ffoto%20das%20f%C3%A9rias.bin",
        )) {
            assertEquals(url, "foto das férias.bin", nome(perdido, url))
        }
        // Sem o nome no endereço, ou com outro parecido, não inventa.
        for (url in listOf("https://s.com/baixar?id=3", "https://s.com/foto%20das%20feras.bin", "https://s.com/f%C3%A9rias.bin")) {
            assertEquals(url, "foto das f_rias.bin", nome(perdido, url))
        }
    }

    @Test
    fun acentoComIdioma() {
        assertEquals("férias.txt", nome("attachment; filename*=UTF-8''f%C3%A9rias.txt"))
        assertEquals("férias.txt", nome("attachment; filename*=ISO-8859-1''f%E9rias.txt"))
        // Diz UTF-8 e manda latin-1.
        assertEquals("férias.txt", nome("attachment; filename*=UTF-8''f%E9rias.txt"))
        // Vale mais que o nome simples, mesmo quebrado.
        assertEquals("férias.txt", nome("attachment; filename=\"f\uFFFDrias.txt\"; filename*=UTF-8''f%C3%A9rias.txt"))
    }
}
