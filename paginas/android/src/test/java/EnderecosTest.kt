package dev.paginas

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

private const val EU = "app.exemplo"

class EnderecosTest {
    @Test
    fun origemSoTemEsquemaEMaquina() {
        assertEquals("https://site.com", origemDe("https://site.com/caminho?q=1#x"))
        assertEquals("http://site.com:8080", origemDe("HTTP://Site.COM:8080"))
        assertEquals("https://site.com", origemDe("blob:https://site.com/123"))
        // O que vem antes do @ é usuário, e serve para enganar.
        assertEquals("https://ruim.com", origemDe("https://banco.com@ruim.com/"))
        assertEquals("https://ruim.com", origemDe("https://ruim.com\\@banco.com/"))
        for (sem in listOf("", "about:blank", "data:text/html,oi", "file:///x", "https:///x", "javascript:1")) {
            assertEquals(sem, "", origemDe(sem))
        }
    }

    @Test
    fun errosViramCodigos() {
        assertEquals("nao_encontrado", codigoDoErro(-2, "net::ERR_NAME_NOT_RESOLVED", true))
        assertEquals("sem_internet", codigoDoErro(-2, "net::ERR_NAME_NOT_RESOLVED", false))
        assertEquals("sem_internet", codigoDoErro(-1, "net::ERR_INTERNET_DISCONNECTED", true))
        assertEquals("demorou", codigoDoErro(-8, "net::ERR_CONNECTION_TIMED_OUT", true))
        assertEquals("falhou", codigoDoErro(-6, "net::ERR_CONNECTION_REFUSED", true))
        assertEquals("certificado", codigoDoErro(-1, "net::ERR_CERT_DATE_INVALID", true))
    }

    @Test
    fun caminhoCruViraEndereco() {
        assertEquals("meu%20site/p%C3%A1gina%20%231.html", codificarCaminho("meu site/página #1.html"))
        assertEquals("a%2Bb%3F.html", codificarCaminho("a+b?.html"))
    }

    @Test
    fun linksParaOutrosApps() {
        for (bom in listOf("tel:+5511999999999", "mailto:a@b.com?subject=oi", "market://details?id=x", "whatsapp://send?text=oi")) {
            assertEquals(bom, lerExterno(bom, EU)?.endereco)
        }
        for (ruim in listOf(
            "file:///data/data/x", "content://x/y", "javascript:alert(1)", "chrome://crash", "tauri://localhost",
            "data:text/html,oi", "android-app://com.x", "semesquema", "", ":", "1a:b", "FILE:///x",
        )) {
            assertNull(ruim, lerExterno(ruim, EU))
        }
    }

    @Test
    fun intentLevaSoOQuePode() {
        val e = lerExterno(
            "intent://video/1?a=b#Intent;scheme=App;package=com.loja;component=com.loja/.Secreta;" +
                "launchFlags=0x3;S.browser_fallback_url=https%3A%2F%2Floja.com%2Fx;S.segredo=1;end",
            EU,
        )
        assertNotNull(e)
        assertEquals("app://video/1?a=b", e!!.endereco)
        assertEquals("com.loja", e.pacote)
        assertEquals("https://loja.com/x", e.alternativa)
        assertEquals("android.intent.action.VIEW", e.acao)
    }

    @Test
    fun intentPerigosoNaoSai() {
        for (ruim in listOf(
            "intent://x",
            "intent://x#Intent;end",
            "intent:///data/x#Intent;scheme=file;end",
            "intent://x/y#Intent;scheme=content;package=com.x;end",
            "intent://x#Intent;scheme=intent;end",
            "intent://x#Intent;scheme=app;action=android.intent.action.CALL;end",
            "intent://x#Intent;scheme=app;action=android.intent.action.DELETE;end",
            "intent://x#Intent;scheme=app;package=$EU;end",
            "intent://x#Intent;scheme=app;package=com.x/.Y;end",
            "intent://x#Intent;scheme=app;SEL;component=com.x/.Y;end",
            "intent://x#Intent;scheme=app;S.a=%zz;end",
        )) {
            assertNull(ruim, lerExterno(ruim, EU))
        }
        val e = lerExterno("intent://x#Intent;scheme=app;S.browser_fallback_url=javascript:alert(1);end", EU)
        assertNull(e!!.alternativa)
    }
}
