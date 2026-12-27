package dev.paginas

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import app.tauri.plugin.JSObject
import java.io.File
import java.io.IOException
import java.util.UUID

/** Copia para uma pasta do app o arquivo que a pessoa escolheu ou que outro app mandou. */
class Recebidos(private val app: Context) {
    private val pasta = File(app.cacheDir, "recebidos")

    /** Cópias de outra vez, que ninguém chegou a usar. */
    fun limpar() {
        pasta.deleteRecursively()
    }

    /**
     * Só aceita `content://` de outros apps. Um app malicioso poderia apontar para um arquivo
     * interno nosso, e ele iria parar em um site ou em uma página local.
     */
    fun seguro(uri: Uri): Boolean =
        uri.scheme == "content" && uri.authority?.contains(app.packageName) == false

    /** Demora: nunca chame no fio da tela. O nome da cópia é sorteado, e o original só vai como texto. */
    fun copiar(uri: Uri, maximo: Long = MAXIMO): JSObject {
        if (!seguro(uri)) throw IOException("arquivo_recusado")
        pasta.mkdirs()
        val copia = File(pasta, UUID.randomUUID().toString())
        try {
            val entrada = app.contentResolver.openInputStream(uri) ?: throw IOException("arquivo_recusado")
            entrada.use { de -> copia.outputStream().use { para -> copiarAte(maximo, de, para) } }
        } catch (e: Exception) {
            copia.delete()
            // O outro app pode falhar de qualquer jeito. A interface só entende estes dois códigos.
            throw IOException(if (e.message == GRANDE) GRANDE else "arquivo_recusado")
        }
        return JSObject().put("caminho", copia.path).put("nome", nome(uri))
    }

    private fun copiarAte(maximo: Long, de: java.io.InputStream, para: java.io.OutputStream) {
        val bloco = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
            val lidos = de.read(bloco)
            if (lidos < 0) return
            total += lidos
            if (total > maximo) throw IOException(GRANDE)
            para.write(bloco, 0, lidos)
        }
    }

    private fun nome(uri: Uri): String = nomeLimpo(
        try {
            app.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null }.orEmpty()
        } catch (_: Exception) {
            ""
        }
    )

    companion object {
        private const val GRANDE = "arquivo_grande"

        /** Só protege o aparelho. O limite de cada formato é do núcleo. */
        private const val MAXIMO = 200L * 1024 * 1024
        const val MAXIMO_SOM = 1024L * 1024
    }
}
