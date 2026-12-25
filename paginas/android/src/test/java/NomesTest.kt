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
}
