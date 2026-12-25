package dev.paginas

import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.io.SequenceInputStream

/** Um HTML da pessoa: uma pasta do app, servida em uma origem que é só dela. */
class Local(id: String, val pasta: File) {
    val maquina = id + FINAL

    /** `caminho` vem do endereço, ainda codificado. */
    fun responder(caminho: String): WebResourceResponse {
        val arquivo = arquivoLocal(pasta, caminho) ?: return nada()
        return try {
            // Sem conjunto de letras: o próprio HTML diz o dele, e forçar um estragaria os antigos.
            WebResourceResponse(tipoDe(arquivo.name), null, 200, "OK", CABECALHOS, abrir(arquivo))
        } catch (_: java.io.IOException) {
            nada()
        }
    }

    /**
     * Os arquivos só vão para as páginas da própria pasta. Um quadro de outro site, dentro da mesma
     * aba, descobre o endereço por `location.ancestorOrigins`, e pode esconder de onde pede. Por isso
     * pedido sem `Referer` também é recusado. `Cross-Origin-Resource-Policy` não ajuda: o motor não
     * confere esse cabeçalho no que é servido por aqui.
     */
    fun podeLer(principal: Boolean, cabecalhos: Map<String, String>): Boolean {
        if (principal) return true
        val minha = "https://$maquina"
        val origens = cabecalhos.filterKeys { it.equals("origin", true) }.values
        val paginas = cabecalhos.filterKeys { it.equals("referer", true) }.values
        return paginas.isNotEmpty() && (paginas + origens).all { origemDe(it) == minha }
    }

    companion object {
        /** O final `.invalid` nunca existe na internet. */
        const val FINAL = ".local.quati.invalid"

        /** Com `same-origin`, a página diz quem é aos arquivos dela, e a mais ninguém. */
        private val CABECALHOS = mapOf(
            "Referrer-Policy" to "same-origin",
            "X-Content-Type-Options" to "nosniff",
            "Cache-Control" to "no-store",
        )

        /** Resposta para quem não é dono do endereço, ou para arquivo que não existe. */
        fun nada() = WebResourceResponse(
            "text/plain", "utf-8", 404, "Not Found", CABECALHOS, ByteArrayInputStream(ByteArray(0)),
        )
    }
}

/**
 * O arquivo que um endereço pede, só se estiver dentro da pasta. `null` para todo o resto.
 *
 * O caminho canônico resolve atalhos, então um que aponte para fora também fica de fora.
 */
fun arquivoLocal(pasta: File, caminho: String): File? {
    val partes = caminho.split('/').filter { it.isNotEmpty() }.map { decodificar(it) ?: return null }
    if (partes.any { it == "." || it == ".." || it.contains('/') || it.contains('\\') || it.contains('\u0000') }) {
        return null
    }
    return try {
        val raiz = pasta.canonicalFile
        var alvo = partes.fold(raiz) { ate, parte -> File(ate, parte) }.canonicalFile
        if (alvo.isDirectory) alvo = File(alvo, "index.html").canonicalFile
        alvo.takeIf { it.path.startsWith(raiz.path + File.separator) && it.isFile }
    } catch (_: java.io.IOException) {
        null
    }
}

private fun abrir(arquivo: File): InputStream {
    val entrada = FileInputStream(arquivo)
    if (!tipoDe(arquivo.name).contains("html")) return entrada
    val comeco = ByteArray(minOf(arquivo.length(), COMECO).toInt())
    DataInputStream(entrada).readFully(comeco)
    return SequenceInputStream(ByteArrayInputStream(semMetaReferrer(comeco)), entrada)
}

/**
 * Anula `<meta name="referrer">`, comum em página salva da internet. Com `no-referrer`, a página não
 * diria quem é e perderia os próprios arquivos. A privacidade não muda: para fora, o cabeçalho
 * `same-origin` já não diz nada. Uma letra vira uma letra, então as outras posições não mudam.
 */
fun semMetaReferrer(html: ByteArray): ByteArray =
    String(html, Charsets.ISO_8859_1).replace(META_REFERRER, "$1x-ignora").toByteArray(Charsets.ISO_8859_1)

private val META_REFERRER =
    Regex("(<meta\\b[^>]{0,500}?\\bname\\s{0,9}=\\s{0,9}[\"']?)referrer(?=[\"'\\s/>])", RegexOption.IGNORE_CASE)

/** Só o começo do arquivo: a `<meta>` fica no topo, e um HTML com imagens dentro pode ser enorme. */
private const val COMECO = 1024L * 1024

/** A tabela do Android não conhece alguns, como `.mjs` e `.wasm`, e o motor recusa o tipo errado. */
fun tipoDe(nome: String): String = TIPOS[nome.substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"

private val TIPOS = mapOf(
    "html" to "text/html", "htm" to "text/html", "xhtml" to "application/xhtml+xml",
    "css" to "text/css", "js" to "text/javascript", "mjs" to "text/javascript",
    "json" to "application/json", "map" to "application/json", "webmanifest" to "application/manifest+json",
    "wasm" to "application/wasm", "xml" to "text/xml", "txt" to "text/plain", "md" to "text/plain",
    "csv" to "text/csv", "vtt" to "text/vtt", "pdf" to "application/pdf",
    "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif",
    "webp" to "image/webp", "avif" to "image/avif", "svg" to "image/svg+xml", "ico" to "image/x-icon",
    "bmp" to "image/bmp",
    "mp3" to "audio/mpeg", "ogg" to "audio/ogg", "oga" to "audio/ogg", "opus" to "audio/ogg",
    "wav" to "audio/wav", "m4a" to "audio/mp4", "aac" to "audio/aac", "flac" to "audio/flac",
    "mp4" to "video/mp4", "m4v" to "video/mp4", "webm" to "video/webm", "ogv" to "video/ogg",
    "woff" to "font/woff", "woff2" to "font/woff2", "ttf" to "font/ttf", "otf" to "font/otf",
)
