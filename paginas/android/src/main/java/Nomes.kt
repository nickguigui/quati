package dev.paginas

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.util.Base64

private const val MAXIMO_BYTES = 150
private const val PERDIDA = '\uFFFD'
private val ESPACOS = Regex("\\s+")
private val EXTENSAO = Regex("^[A-Za-z0-9]{1,10}$")
private val NOME_COM_IDIOMA = Regex("(?:^|;)\\s*filename\\*\\s*=\\s*([\\w-]+)'[^']*'([^;]*)", RegexOption.IGNORE_CASE)
private val NOME_COM_ASPAS = Regex("(?:^|;)\\s*filename\\s*=\\s*\"((?:\\\\.|[^\"\\\\])*)\"", RegexOption.IGNORE_CASE)
private val NOME_SOLTO = Regex("(?:^|;)\\s*filename\\s*=\\s*([^\";]+)", RegexOption.IGNORE_CASE)

/**
 * O nome vem de fora. Daqui sai um nome simples, que nunca é caminho, não começa com ponto e não
 * tem letra invisível, que serviria para esconder a extensão verdadeira.
 */
fun nomeLimpo(bruto: String): String {
    val nome = bruto.replace('\\', '/').trimEnd('/').substringAfterLast('/')
        .filterNot {
            it.isISOControl() && !it.isWhitespace() || it.category == CharCategory.FORMAT || it in "<>:\"|?*"
        }
        .replace(ESPACOS, " ")
        .trim(' ', '.')
        .ifEmpty { "arquivo" }
    val extensao = extensaoDe(nome)
    if (extensao.isEmpty()) return cortar(nome, MAXIMO_BYTES)
    val base = nome.dropLast(extensao.length + 1)
    return cortar(base, MAXIMO_BYTES - extensao.length - 1) + "." + extensao
}

fun extensaoDe(nome: String): String =
    nome.substringAfterLast('.', "").takeIf { EXTENSAO.matches(it) && nome.length > it.length + 1 }.orEmpty()

/** O sistema de arquivos conta bytes, e uma letra pode ter até quatro. Nunca corta no meio dela. */
private fun cortar(texto: String, maximo: Int): String {
    var bytes = 0
    var i = 0
    while (i < texto.length) {
        val letra = texto.codePointAt(i)
        bytes += when {
            letra < 0x80 -> 1
            letra < 0x800 -> 2
            letra < 0x10000 -> 3
            else -> 4
        }
        if (bytes > maximo) break
        i += Character.charCount(letra)
    }
    return texto.substring(0, i).trimEnd(' ', '.')
}

/** Nome de um download: o que o servidor disse, ou o fim do endereço, ou "arquivo". */
fun nomeDaBaixa(
    disposicao: String,
    endereco: String,
    tipo: String,
    extensaoDoTipo: (String) -> String?,
): String {
    val nome = nomeLimpo(doServidor(disposicao)?.let { comAcento(it, endereco) } ?: doEndereco(endereco))
    if (extensaoDe(nome).isNotEmpty()) return nome
    val extensao = extensaoDoTipo(tipo.substringBefore(';').trim().lowercase()) ?: return nome
    return nomeLimpo("$nome.$extensao")
}

private fun doServidor(disposicao: String): String? {
    NOME_COM_IDIOMA.find(disposicao)?.let { m ->
        val bytes = semPorcento(m.groupValues[2].trim())
        val nome = if (m.groupValues[1].equals("utf-8", true)) lerBytes(bytes) else String(bytes, Charsets.ISO_8859_1)
        return nome.ifBlank { null }
    }
    val achado = NOME_COM_ASPAS.find(disposicao)?.groupValues?.get(1)?.replace(Regex("\\\\(.)"), "$1")
        ?: NOME_SOLTO.find(disposicao)?.groupValues?.get(1)
        ?: return null
    // Se cada byte virou uma letra, volta aos bytes: podem ser UTF-8.
    val texto = if (achado.all { it.code < 0x100 }) lerBytes(achado.toByteArray(Charsets.ISO_8859_1)) else achado
    return lerBytes(semPorcento(texto)).ifBlank { null }
}

/** UTF-8 se for válido. Senão latin-1, que é o que servidor antigo manda. */
private fun lerBytes(bytes: ByteArray): String = try {
    Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
} catch (_: CharacterCodingException) {
    String(bytes, Charsets.ISO_8859_1)
}

/**
 * O motor lê o cabeçalho como UTF-8. Se o servidor mandou latin-1, o acento já chega aqui trocado
 * pelo sinal de letra perdida, e não há como saber qual era. Muitas vezes o endereço tem o mesmo nome
 * inteiro. Se não tiver, vai um traço no lugar.
 */
private fun comAcento(nome: String, endereco: String): String {
    if (PERDIDA !in nome) return nome
    val molde = Regex(nome.split(PERDIDA).joinToString("[^\\x00-\\x7F]") { Regex.escape(it) })
    return endereco.substringBefore('#').split('/', '?', '&', '=', ';')
        .flatMap { listOf(it, it.replace('+', ' ')) }
        .map { lerBytes(semPorcento(it)).substringAfterLast('/') }
        .firstOrNull { molde.matches(it) } ?: nome.replace(PERDIDA, '_')
}

private fun doEndereco(endereco: String): String {
    if (origemDe(endereco).isEmpty() || endereco.startsWith("blob:")) return ""
    val caminho = endereco.substringBefore('#').substringBefore('?').substringAfter("://").substringAfter('/', "")
    val fim = caminho.substringAfterLast('/')
    return lerBytes(semPorcento(fim))
}

private fun semPorcento(texto: String): ByteArray {
    val saida = ByteArrayOutputStream(texto.length)
    var i = 0
    while (i < texto.length) {
        val par = if (texto[i] == '%' && i + 2 < texto.length) texto.substring(i + 1, i + 3).toIntOrNull(16) else null
        if (par != null) {
            saida.write(par)
            i += 3
        } else {
            val letra = String(Character.toChars(texto.codePointAt(i)))
            saida.write(letra.toByteArray())
            i += letra.length
        }
    }
    return saida.toByteArray()
}

/** Tipo e conteúdo de um endereço `data:`. `null` se estiver malformado. */
fun lerData(endereco: String): Pair<String, ByteArray>? {
    val virgula = endereco.indexOf(',')
    if (!endereco.startsWith("data:", true) || virgula < 0) return null
    val cabeca = endereco.substring("data:".length, virgula)
    val corpo = semPorcento(endereco.substring(virgula + 1))
    val tipo = cabeca.substringBefore(';').ifBlank { "text/plain" }
    if (!cabeca.endsWith(";base64", true)) return tipo to corpo
    return try {
        tipo to Base64.getMimeDecoder().decode(corpo)
    } catch (_: IllegalArgumentException) {
        null
    }
}
