package dev.paginas

import android.webkit.WebViewClient
import java.net.URLDecoder
import java.net.URLEncoder

// Tudo aqui é conta com texto, sem Android, para os testes rodarem fora do celular.

private val ORIGEM = Regex("^(https?)://([^/?#\\\\]*)", RegexOption.IGNORE_CASE)
private val ESQUEMA = Regex("^[a-z][a-z0-9+.-]*$")
private val PACOTE = Regex("^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$")

/** `https://site.com:8080`, sem usuário nem caminho. Vazio se o endereço não é da web. */
fun origemDe(endereco: String): String {
    val m = ORIGEM.find(endereco.removePrefix("blob:")) ?: return ""
    val maquina = m.groupValues[2].substringAfterLast('@').lowercase()
    return if (maquina.isEmpty()) "" else "${m.groupValues[1].lowercase()}://$maquina"
}

/** Troca `%20` por espaço. `null` se o texto estiver malformado. */
fun decodificar(texto: String): String? = try {
    // O `+` só vale como espaço em formulário, não em caminho.
    URLDecoder.decode(texto.replace("+", "%2B"), "UTF-8")
} catch (_: IllegalArgumentException) {
    null
}

/** Caminho cru, com `/`, pronto para entrar em um endereço. */
fun codificarCaminho(caminho: String): String =
    caminho.split('/').joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }

/** O código que a interface traduz, a partir do erro do motor. */
fun codigoDoErro(codigo: Int, descricao: String, temRede: Boolean): String = when {
    "ERR_CERT_" in descricao -> "certificado"
    !temRede || "ERR_INTERNET_DISCONNECTED" in descricao -> "sem_internet"
    codigo == WebViewClient.ERROR_HOST_LOOKUP -> "nao_encontrado"
    codigo == WebViewClient.ERROR_TIMEOUT || "TIMED_OUT" in descricao -> "demorou"
    else -> "falhou"
}

/**
 * Link para outro app. Só entra aqui o que o site pode escolher: ação comum, endereço e pacote.
 * Componente, permissões, seletor, opções e dados extras de um `intent:` são descartados.
 */
class Externo(val acao: String, val endereco: String, val pacote: String?, val alternativa: String?)

private const val VER = "android.intent.action.VIEW"
private val ACOES = setOf(VER, "android.intent.action.SENDTO", "android.intent.action.DIAL")

/** Esquemas do próprio motor, do app ou de arquivos do aparelho. Nenhum sai por um link. */
private val INTERNOS = setOf(
    "about", "android-app", "asset", "blob", "chrome", "chrome-error", "chrome-extension", "content",
    "data", "devtools", "edge", "file", "filesystem", "intent", "ipc", "javascript", "tauri",
    "view-source", "ws", "wss",
)

/** `null`: o link não pode sair do navegador. */
fun lerExterno(link: String, meuApp: String): Externo? {
    val esquema = link.substringBefore(':', "").lowercase()
    if (esquema == "intent") return lerIntent(link, meuApp)
    return if (podeSair(esquema)) Externo(VER, link, null, null) else null
}

private fun podeSair(esquema: String) = ESQUEMA.matches(esquema) && esquema !in INTERNOS

/** Formato `intent:ENDERECO#Intent;scheme=x;package=y;end`. */
private fun lerIntent(link: String, meuApp: String): Externo? {
    val corte = link.lastIndexOf("#Intent;")
    if (corte < 0) return null
    var acao = VER
    var esquema = ""
    var pacote: String? = null
    var alternativa: String? = null
    for (parte in link.substring(corte + "#Intent;".length).split(';')) {
        if (parte == "end") break
        // Depois do seletor, os campos valem para outro alvo, escondido deste.
        if (parte == "SEL") return null
        val valor = decodificar(parte.substringAfter('=', "")) ?: return null
        when (parte.substringBefore('=')) {
            "action" -> acao = valor
            "scheme" -> esquema = valor.lowercase()
            "package" -> pacote = valor
            "S.browser_fallback_url" -> alternativa = valor.takeIf { origemDe(it).isNotEmpty() }
        }
    }
    if (acao !in ACOES || !podeSair(esquema)) return null
    if (pacote != null && (!PACOTE.matches(pacote) || pacote == meuApp)) return null
    return Externo(acao, "$esquema:" + link.substring("intent:".length, corte), pacote, alternativa)
}
