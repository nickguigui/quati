package dev.paginas

import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.FileUriExposedException
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import androidx.annotation.RequiresApi
import app.tauri.plugin.JSObject
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** O que se sabe de um download antes de começar. `abrir` roda fora do fio da tela. */
class NovaBaixa(
    val aba: Int,
    val url: String,
    val nome: String,
    val anonima: Boolean,
    val abrir: (Baixa) -> InputStream,
)

/** Um download em andamento. */
class Baixa(val id: Int, val dados: NovaBaixa) {
    var nome = dados.nome
    var recebido = 0L

    /** -1 enquanto ninguém disser. */
    var total = -1L

    @Volatile
    var cancelada = false

    /** Para cortar a espera pela rede na hora de cancelar. */
    @Volatile
    var conexao: HttpURLConnection? = null
}

/**
 * Downloads para a pasta Downloads do sistema.
 *
 * O gerenciador do Android não serve: ele repassa os cookies do site a qualquer endereço para onde o
 * servidor redirecionar, e guarda em uma lista própria até o que veio de aba anônima.
 */
class Baixas(private val app: Context, private val avisar: (JSObject) -> Unit) {
    private val tela = Handler(Looper.getMainLooper())
    private val fila = ThreadPoolExecutor(JUNTAS, JUNTAS, 30, TimeUnit.SECONDS, LinkedBlockingQueue())
        .apply { allowCoreThreadTimeOut(true) }
    private val andando = HashMap<Int, Pair<Baixa, Runnable>>()

    /** De aba anônima, o lugar do arquivo só fica na memória. */
    private val lugares = HashMap<Int, String>()
    private val guardados = app.getSharedPreferences("paginas-baixas", Context.MODE_PRIVATE)

    /** O número é chave no banco e não pode se repetir na próxima abertura, então parte da hora. */
    private var proximo = (System.currentTimeMillis() / 1000).toInt()

    fun daAba(aba: Int) = andando.values.any { (b) -> b.dados.aba == aba }

    fun comecar(dados: NovaBaixa) {
        val b = Baixa(proximo++, dados)
        val tarefa = Runnable { baixar(b) }
        andando[b.id] = b to tarefa
        contar(b, "andando")
        fila.execute(tarefa)
    }

    /** Recusado antes de começar, mas a pessoa precisa saber. */
    fun recusar(dados: NovaBaixa) = contar(Baixa(proximo++, dados), "falhou")

    fun cancelar(id: Int) {
        val (b, tarefa) = andando[id] ?: return
        b.cancelada = true
        if (fila.remove(tarefa)) return terminar(b, "cancelada", null)
        // Fechar uma conexão segura escreve na rede, e o Android proíbe isso no fio da tela.
        Thread { b.conexao?.disconnect() }.start()
    }

    /** Abre no programa que a pessoa escolher no sistema. */
    fun abrir(id: Int, contexto: Context) {
        val uri = Uri.parse(lugares[id] ?: guardados.getString(id.toString(), null) ?: throw IOException(SUMIU))
        try {
            app.contentResolver.openFileDescriptor(uri, "r")!!.close()
        } catch (_: Exception) {
            throw IOException(SUMIU)
        }
        val tipo = app.contentResolver.getType(uri) ?: "application/octet-stream"
        val pedido = Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            contexto.startActivity(pedido)
        } catch (_: ActivityNotFoundException) {
            throw IOException("sem_suporte")
        } catch (_: FileUriExposedException) {
            throw IOException("sem_suporte")
        }
    }

    // ------------------------------------------------------- fora do fio da tela

    private fun baixar(b: Baixa) {
        var destino: Destino? = null
        val estado = try {
            b.dados.abrir(b).use { entrada ->
                val novo = if (Build.VERSION.SDK_INT >= 29) NaColecao(b.nome) else NaPasta(b.nome)
                destino = novo
                novo.saida().use { copiar(b, entrada, it) }
            }
            if (b.total >= 0 && b.recebido != b.total) throw IOException("faltou um pedaço")
            b.total = b.recebido
            "pronta"
        } catch (_: Exception) {
            // Rede, disco cheio ou página fechada: para a pessoa, é tudo "não deu".
            if (b.cancelada) "cancelada" else "falhou"
        }
        val lugar = if (estado == "pronta") destino!!.concluir(b) else null
        if (lugar == null) destino?.apagar()
        tela.post { terminar(b, if (estado == "pronta" && lugar == null) "falhou" else estado, lugar) }
    }

    private fun copiar(b: Baixa, de: InputStream, para: OutputStream) {
        val bloco = ByteArray(64 * 1024)
        var ultimoAviso = 0L
        while (true) {
            if (b.cancelada) throw IOException("cancelada")
            val lidos = de.read(bloco)
            if (lidos < 0) return
            para.write(bloco, 0, lidos)
            b.recebido += lidos
            val agora = System.nanoTime() / 1_000_000
            if (agora - ultimoAviso >= INTERVALO_MS) {
                ultimoAviso = agora
                val evento = evento(b, "andando")
                tela.post { if (b.id in andando) avisar(evento) }
            }
        }
    }

    // ------------------------------------------------------------ no fio da tela

    private fun terminar(b: Baixa, estado: String, lugar: Uri?) {
        andando.remove(b.id)
        if (lugar != null) guardar(b, lugar)
        contar(b, estado)
    }

    private fun guardar(b: Baixa, lugar: Uri) {
        if (b.dados.anonima) {
            lugares[b.id] = lugar.toString()
            return
        }
        val edicao = guardados.edit().putString(b.id.toString(), lugar.toString())
        // Os números crescem com o tempo, então os menores são os mais antigos.
        guardados.all.keys.mapNotNull { it.toIntOrNull() }.sortedDescending().drop(LEMBRADAS)
            .forEach { edicao.remove(it.toString()) }
        edicao.apply()
    }

    private fun contar(b: Baixa, estado: String) = avisar(evento(b, estado))

    private fun evento(b: Baixa, estado: String) = JSObject().apply {
        put("id", b.id)
        put("aba", b.dados.aba)
        put("nome", b.nome)
        // Um `data:` leva o arquivo inteiro dentro do endereço.
        put("url", if (b.dados.url.startsWith("data:", true)) "data:" else b.dados.url.take(2048))
        put("recebido", b.recebido)
        put("total", b.total)
        put("estado", estado)
        put("anonima", b.dados.anonima)
    }

    // ------------------------------------------------------------- pasta Downloads

    private interface Destino {
        fun saida(): OutputStream

        /** O endereço para abrir depois. O sistema pode ter mudado o nome, se já havia um igual. */
        fun concluir(b: Baixa): Uri?
        fun apagar()
    }

    /** Android 10 em diante: não pede permissão, e o arquivo só aparece quando fica pronto. */
    @RequiresApi(29)
    private inner class NaColecao(nome: String) : Destino {
        private val arquivos = app.contentResolver
        private val uri = arquivos.insert(
            MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY),
            ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, nome)
                put(MediaStore.MediaColumns.MIME_TYPE, tipoDoNome(nome))
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            },
        ) ?: throw IOException("o sistema recusou o arquivo")

        override fun saida() = arquivos.openOutputStream(uri, "w") ?: throw IOException("sem saída")

        override fun concluir(b: Baixa): Uri? = try {
            val pronto = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
            arquivos.update(uri, pronto, null, null)
            arquivos.query(uri, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null }?.let { b.nome = it }
            uri
        } catch (_: Exception) {
            null
        }

        override fun apagar() {
            try {
                arquivos.delete(uri, null, null)
            } catch (_: Exception) {
                // O sistema apaga sozinho o que ficou pendente.
            }
        }
    }

    /** Android 8 e 9: arquivo comum, com a permissão de gravar que o plugin já pediu. */
    private inner class NaPasta(nome: String) : Destino {
        private val arquivo = livre(nome)

        private fun livre(nome: String): File {
            @Suppress("DEPRECATION")
            val pasta = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            pasta.mkdirs()
            val extensao = extensaoDe(nome).let { if (it.isEmpty()) "" else ".$it" }
            val base = nome.removeSuffix(extensao)
            // `createNewFile` recusa se já existe, então nunca escreve por cima de um arquivo da pessoa.
            return (0..999).asSequence()
                .map { File(pasta, if (it == 0) nome else "$base ($it)$extensao") }
                .firstOrNull { it.createNewFile() } ?: throw IOException("sem nome livre")
        }

        override fun saida() = arquivo.outputStream()

        /** O registro no sistema dá um endereço que outros apps podem abrir. */
        override fun concluir(b: Baixa): Uri? {
            b.nome = arquivo.name
            val resposta = LinkedBlockingQueue<List<Uri>>()
            MediaScannerConnection.scanFile(app, arrayOf(arquivo.path), arrayOf(tipoDoNome(arquivo.name))) { _, uri ->
                resposta.offer(listOfNotNull(uri))
            }
            // Sem registro, o arquivo está lá, mas só o gerenciador de arquivos consegue abrir.
            return resposta.poll(20, TimeUnit.SECONDS)?.firstOrNull() ?: Uri.fromFile(arquivo)
        }

        override fun apagar() {
            arquivo.delete()
        }
    }

    private fun tipoDoNome(nome: String): String =
        MimeTypeMap.getSingleton().getMimeTypeFromExtension(extensaoDe(nome).lowercase())
            ?: "application/octet-stream"

    companion object {
        private const val SUMIU = "nao_encontrado"
        private const val JUNTAS = 4
        private const val LEMBRADAS = 500
        private const val INTERVALO_MS = 250

        /**
         * Abre o endereço com os cookies de cada servidor por onde passa, e só os dele. `pagina` é a
         * origem do site que pediu.
         */
        fun daRede(url: String, agente: String, pagina: String, cookies: CookieManager) = { b: Baixa ->
            var alvo = URL(url)
            var entrada: InputStream? = null
            var saltos = 0
            while (entrada == null) {
                if (++saltos > 20) throw IOException("redirecionou demais")
                val c = alvo.openConnection() as HttpURLConnection
                b.conexao = c
                c.instanceFollowRedirects = false
                c.connectTimeout = 20_000
                c.readTimeout = 60_000
                c.setRequestProperty("User-Agent", agente)
                // Compactado, o servidor não diria o tamanho verdadeiro.
                c.setRequestProperty("Accept-Encoding", "identity")
                cookies.getCookie(alvo.toString())?.let { c.setRequestProperty("Cookie", it) }
                if (pagina.isNotEmpty() && !(pagina.startsWith("https:") && alvo.protocol == "http")) {
                    c.setRequestProperty("Referer", "$pagina/")
                }
                val codigo = c.responseCode
                val proximo = c.getHeaderField("Location")
                if (codigo in 300..399 && proximo != null) {
                    // Alguns servidores só entregam o arquivo a quem devolve o cookie deste passo.
                    c.headerFields.filterKeys { it.equals("Set-Cookie", true) }.values.flatten()
                        .forEach { cookies.setCookie(alvo.toString(), it) }
                    val seguinte = URL(alvo, proximo)
                    val desce = alvo.protocol == "https" && seguinte.protocol == "http"
                    c.disconnect()
                    if (desce || seguinte.protocol !in setOf("http", "https")) throw IOException("saída insegura")
                    alvo = seguinte
                } else if (codigo == 200) {
                    b.total = c.contentLengthLong
                    entrada = c.inputStream
                } else {
                    c.disconnect()
                    throw IOException("resposta $codigo")
                }
            }
            entrada
        }
    }
}
