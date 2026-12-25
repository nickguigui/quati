package dev.paginas

import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * Lê um `blob:`, que só existe dentro da página, pedindo um pedaço de cada vez.
 *
 * Não abre ponte: a página não ganha nada para chamar, e a resposta dela é só conteúdo de arquivo.
 * `web` devolve `null` quando a aba já não está viva.
 */
class Blob(private val b: Baixa, private val url: String, private val web: () -> WebView?) : InputStream() {
    private val tela = Handler(Looper.getMainLooper())
    private var pedaco = ByteArray(0)
    private var lido = 0
    private var inicio = 0L

    override fun read(): Int {
        val um = ByteArray(1)
        return if (read(um, 0, 1) < 0) -1 else um[0].toInt() and 0xff
    }

    override fun read(para: ByteArray, onde: Int, quantos: Int): Int {
        if (lido == pedaco.size) {
            if (b.total in 0..inicio) return -1
            pedaco = buscar()
            lido = 0
            inicio += pedaco.size
            if (pedaco.isEmpty()) return -1
        }
        val n = minOf(quantos, pedaco.size - lido)
        pedaco.copyInto(para, onde, lido, lido + n)
        lido += n
        return n
    }

    private fun buscar(): ByteArray {
        val resposta = LinkedBlockingQueue<String>()
        val js = "($LER)(${JSONObject.quote(url)}, $inicio, ${inicio + PEDACO - 1})"
        tela.post {
            val viva = web()
            if (viva == null) resposta.offer("null") else viva.evaluateJavascript(js) { resposta.offer(it ?: "null") }
        }
        val texto = resposta.poll(30, TimeUnit.SECONDS) ?: throw IOException("a página não respondeu")
        val dados = JSONTokener(texto).nextValue() as? JSONArray ?: throw IOException("a página não entregou")
        b.total = dados.getLong(0)
        return Base64.decode(dados.getString(1), Base64.DEFAULT)
    }

    private companion object {
        const val PEDACO = 512 * 1024

        /** Pedido síncrono, para a resposta voltar na mesma chamada sem deixar nada na página. */
        const val LER = """function (u, de, ate) {
  try {
    var x = new XMLHttpRequest();
    x.open('GET', u, false);
    x.setRequestHeader('Range', 'bytes=' + de + '-' + ate);
    x.overrideMimeType('text/plain; charset=x-user-defined');
    x.send();
    if (x.status === 416) return [0, ''];
    var t = x.responseText, p = [];
    for (var i = 0; i < t.length; i += 8192) {
      var c = [];
      for (var j = i; j < Math.min(i + 8192, t.length); j++) c.push(t.charCodeAt(j) & 255);
      p.push(String.fromCharCode.apply(null, c));
    }
    var m = /\/(\d+)$/.exec(x.getResponseHeader('Content-Range') || '');
    return [m ? +m[1] : t.length, btoa(p.join(''))];
  } catch (e) {
    return null;
  }
}"""
    }
}
