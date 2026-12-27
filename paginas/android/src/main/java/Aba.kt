package dev.paginas

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.Manifest.permission.CAMERA
import android.Manifest.permission.RECORD_AUDIO
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebViewMediaIntegrityApiStatusConfig
import androidx.webkit.WebViewMediaIntegrityApiStatusConfig.WEBVIEW_MEDIA_INTEGRITY_API_DISABLED
import app.tauri.plugin.JSObject
import java.io.ByteArrayInputStream
import kotlin.math.abs

/** O que uma aba pede ao plugin. */
interface Dono {
    val temRede: Boolean

    /** Quantas vezes a pessoa tocou em uma página. */
    val toques: Int

    /** Se a barra some ao rolar. Sem isso, ninguém escuta a rolagem. */
    val ouveRolagem: Boolean
    fun rolou(aba: Aba, de: Int, para: Int)
    fun paginaNova(aba: Aba)

    /** A mesma página entrou em outro ponto do histórico, sem carregar nada. */
    fun outroPonto(aba: Aba)
    fun mudou(aba: Aba)
    fun icone(aba: Aba, imagem: Bitmap)
    fun novaJanela(de: Aba): WebView?
    fun abrirFora(de: Aba, url: String)
    fun devolver(janela: Aba, url: String)
    fun outroApp(de: Aba, link: String)
    fun baixar(de: Aba, url: String, disposicao: String, tipo: String)
    fun pedir(pedido: Pedido)
    fun cancelarPedidos(qual: (Pedido) -> Boolean)
    fun fechou(aba: Aba)
    fun caiu(aba: Aba, quebrou: Boolean)
    fun escolherArquivo(aba: Aba, parametros: WebChromeClient.FileChooserParams, resposta: ValueCallback<Array<Uri>>)
    fun telaCheia(aba: Aba, vista: View, resposta: WebChromeClient.CustomViewCallback)
    fun sairDaTelaCheia(aba: Aba)
}

/**
 * Um site em seu próprio WebView.
 *
 * Nada do app é entregue à página: não há `addJavascriptInterface`, `addWebMessageListener`
 * nem script de início. Quem mexer aqui não pode criar nenhum dos três.
 */
@SuppressLint("SetJavaScriptEnabled")
class Aba(
    val id: Int,
    val anonima: Boolean,
    private val dono: Dono,
    /** Preenchido se a aba é de um HTML da pessoa. */
    val local: Local? = null,
    /** A aba que abriu esta janela, ou zero. */
    val abridora: Int = 0,
) {
    /** `null` enquanto suspensa. */
    var web: WebView? = null
        private set
    var caida = false
        private set

    private var titulo = ""
    private var carregando = false
    private var progresso = 0.0
    private var falha: Falha? = null
    private val ponto = Ponto()

    // O que fica de uma aba suspensa.
    private var estado: Bundle? = null
    private var endereco = ""
    private var voltava = false
    private var avancava = false
    private var rolagem: Rolagem? = null

    /** Em medida de página, que não muda com a ampliação nem com a tela. */
    private class Rolagem(val x: Float, val y: Float)

    private var escondidaEm = 0L
    private var naFrente = false

    /** A pergunta feita à página quando ela saiu da frente. */
    private var altura: Altura? = null

    /** Preenchida se a página estava escondida e voltou para a frente. */
    private var volta: Volta? = null

    /** Origem da página que está mesmo na tela. */
    var origem = ""
        private set

    /**
     * Domínio da página que está mesmo na tela. O `web.url` não serve: ele já mostra o próximo
     * endereço enquanto a página antiga continua aberta.
     */
    @Volatile
    var dominio = ""
        private set

    /** Origem do último endereço que a aba pediu para si, e não para uma imagem ou script. */
    @Volatile
    private var pedida = ""

    /**
     * `solta`: o motor largou a navegação e deixou a página anterior aberta. Ela fica escondida,
     * porque a barra mostra outro endereço.
     */
    private class Falha(val codigo: String, val url: String, var solta: Boolean = false)

    /** Cria o WebView, ou refaz o de uma aba suspensa. */
    fun acordar(contexto: Context): WebView {
        web?.let { return it }
        val novo = WebView(contexto)
        // Precisa vir antes de qualquer outro uso do WebView.
        Perfis.para(anonima)?.let { WebViewCompat.setProfile(novo, it) }
        configurar(novo)
        web = novo
        if (dono.ouveRolagem) ouvirRolagem(true)
        val guardado = estado
        estado = null
        val voltou = guardado != null && novo.restoreState(guardado) != null
        if (!voltou && endereco.isNotEmpty()) novo.loadUrl(endereco)
        rolagem?.let { rolar(it, dono.toques) }
        return novo
    }

    /**
     * O motor anota a rolagem com atraso, e a última pode não ter entrado no estado que ele guardou.
     * Esta insiste até a página ter altura para a posição certa, e desiste se a pessoa já mexeu.
     */
    @Suppress("DEPRECATION")
    private fun rolar(alvo: Rolagem, toques: Int, vezes: Int = 50) {
        val w = web ?: return
        if (rolagem !== alvo) return
        val x = (alvo.x * w.scale).toInt()
        val y = (alvo.y * w.scale).toInt()
        // Para o topo, qualquer página serve, mas já com conteúdo.
        val cabe = w.contentHeight > 0 && (y == 0 || w.contentHeight * w.scale + 2 >= y + w.height)
        val chegou = cabe && abs(w.scrollY - y) <= 2
        if (dono.toques != toques || vezes == 0 || chegou && !carregando) {
            rolagem = null
            return
        }
        if (cabe && !chegou) w.scrollTo(x, y)
        w.postDelayed({ rolar(alvo, toques, vezes - 1) }, 100)
    }

    fun ouvirRolagem(sim: Boolean) {
        web?.setOnScrollChangeListener(
            if (sim) View.OnScrollChangeListener { _, _, para, _, de -> dono.rolou(this, de, para) } else null
        )
    }

    /** Quanto a página ainda desce, na medida da tela. */
    @Suppress("DEPRECATION")
    fun resto(): Int {
        val w = web ?: return 0
        // A altura que o motor conta vem arredondada: só o "não desce mais" é exato.
        if (!w.canScrollVertically(1)) return 0
        return ((w.contentHeight * w.scale).toInt() - w.height - w.scrollY).coerceAtLeast(1)
    }

    /** Solta a memória. Ficam endereço, histórico e rolagem. */
    fun suspender() {
        val w = web ?: return
        val dita = altura?.valor
        altura = null
        // Se a de antes ainda não foi reposta, é ela que vale.
        @Suppress("DEPRECATION")
        if (rolagem == null && w.scale > 0 && (dita != null || w.scrollX > 0 || w.scrollY > 0)) {
            rolagem = Rolagem(w.scrollX / w.scale, dita ?: (w.scrollY / w.scale))
        }
        // Uma janela que ainda espera o site guarda para onde ia. Refeita, ela já não é de quem a abriu.
        endereco = falha?.url ?: w.url.orEmpty().ifEmpty { endereco }
        voltava = w.canGoBack()
        avancava = w.canGoForward()
        estado = Bundle().takeIf { falha?.solta != true && w.saveState(it) != null }
        falha = null
        carregando = false
        destruir()
    }

    /** Espera a página dizer onde estava, mas só um instante: travada, ela não segura ninguém. */
    fun comAltura(fim: () -> Unit) {
        val esta = altura
        val falta = esta?.falta(SystemClock.uptimeMillis()) ?: 0
        if (esta == null || falta == 0L) return fim()
        val fio = Handler(Looper.getMainLooper())
        // Fora da resposta: o motor ainda está no meio dela, e quem espera pode destruir a aba.
        esta.esperar { fio.post(fim) }
        fio.postDelayed({ esta.encerrar() }, falta)
    }

    private fun perguntarAltura(w: WebView) {
        val esta = Altura(SystemClock.uptimeMillis())
        altura = esta
        w.evaluateJavascript(Altura.PERGUNTA) { esta.responder(it) }
    }

    fun mostrar(sim: Boolean) {
        val w = web ?: return
        val escondida = w.visibility == View.GONE
        if (!sim && !escondida) escondidaEm = SystemClock.uptimeMillis()
        // Aba nova também nasce escondida, mas só por um instante.
        if (sim && escondida && SystemClock.uptimeMillis() - escondidaEm > 1_000) voltou()
        w.visibility = if (!sim) View.GONE else if (falha?.solta == true) View.INVISIBLE else View.VISIBLE
        if (sim) w.onResume() else w.onPause()
        // Com a rolagem de antes ainda por repor, a página diria a altura errada.
        if (sim) altura = null else if (naFrente && rolagem == null && falha == null) perguntarAltura(w)
        naFrente = sim
    }

    /** A página ficou um tempo sem ninguém ver, e agora está na frente. */
    fun voltou() {
        if (dominio.isNotEmpty()) volta = Volta(dono.toques, SystemClock.uptimeMillis())
    }

    fun destruir() {
        val w = web ?: return
        // Motor que não apaga tudo de uma vez ao fechar a última anônima: ao menos o cache sai aqui.
        if (anonima && !caida) w.clearCache(true)
        web = null
        naFrente = false
        (w.parent as? ViewGroup)?.removeView(w)
        w.destroy()
    }

    fun dados() = JSObject().apply {
        val w = web
        put("aba", id)
        put("url", url())
        put("titulo", titulo)
        put("podeVoltar", if (w == null) voltava else w.canGoBack() || falha?.solta == true && temPagina(w))
        put("podeAvancar", w?.canGoForward() ?: avancava)
        put("carregando", carregando)
        put("progresso", progresso)
        put("segura", falha == null && url().startsWith("https://"))
        put("anonima", anonima)
        falha?.let { put("erro", it.codigo) }
    }

    /**
     * Enquanto a janela que um site abriu não tem página, quem a abriu pode escrever nela. O motor já conta o
     * endereço de destino, e a barra mostraria o domínio de um site com o texto de outro.
     */
    fun url(): String {
        falha?.let { return it.url }
        val w = web ?: return endereco
        if (abridora != 0 && !temPagina(w)) return ""
        return w.url.orEmpty().ifEmpty { endereco }
    }

    private fun temPagina(w: WebView) = w.copyBackForwardList().currentItem != null

    // ------------------------------------------------- comandos da pessoa

    fun navegar(url: String) {
        esquecerFalha()
        web?.loadUrl(url)
    }

    fun voltar(): Boolean {
        val w = web ?: return false
        if (falha?.solta == true && temPagina(w)) {
            esquecerFalha()
            dono.mudou(this)
            return true
        }
        esquecerFalha()
        val pode = w.canGoBack()
        if (pode) w.goBack()
        return pode
    }

    fun avancar() {
        esquecerFalha()
        web?.takeIf { it.canGoForward() }?.goForward()
    }

    fun recarregar() {
        val solta = falha?.takeIf { it.solta }
        esquecerFalha()
        if (solta != null) web?.loadUrl(solta.url) else web?.reload()
    }

    fun parar() {
        web?.stopLoading()
        carregando = false
        dono.mudou(this)
    }

    private fun esquecerFalha() {
        falha = null
        reaparecer()
    }

    /** Só a aba da frente fica invisível por falha. As de trás estão fora da tela, e continuam. */
    private fun reaparecer() {
        web?.takeIf { it.visibility == View.INVISIBLE }?.visibility = View.VISIBLE
    }

    // ---------------------------------------------------------- montagem

    private fun configurar(web: WebView) {
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = false
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
        }
        identificar(web)
        // De fábrica, o motor oferece a todo site uma prova de integridade que leva o nome do app.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEBVIEW_MEDIA_INTEGRITY_API_STATUS)) {
            WebSettingsCompat.setWebViewMediaIntegrityApiStatus(
                web.settings,
                WebViewMediaIntegrityApiStatusConfig.Builder(WEBVIEW_MEDIA_INTEGRITY_API_DISABLED).build(),
            )
        }
        web.webViewClient = Cliente(web.context)
        web.webChromeClient = Janela()
        web.setDownloadListener { url, _, disposicao, tipo, _ ->
            carregando = false
            dono.baixar(this, url, disposicao.orEmpty(), tipo.orEmpty())
        }
    }

    /** O navegador se apresenta como ele mesmo, sem fingir ser o Chrome. */
    private fun identificar(web: WebView) {
        val original = web.settings.userAgentString
        val versao = Regex("Chrome/(\\d+)").find(original)?.groupValues?.get(1) ?: return
        web.settings.userAgentString =
            "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) " +
                "Chrome/$versao.0.0.0 Mobile Safari/537.36 Qoto/0.0"
        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            fun marca(nome: String, v: String) = UserAgentMetadata.BrandVersion.Builder()
                .setBrand(nome).setMajorVersion(v).setFullVersion("$v.0.0.0").build()
            val atual = WebSettingsCompat.getUserAgentMetadata(web.settings)
            WebSettingsCompat.setUserAgentMetadata(
                web.settings,
                UserAgentMetadata.Builder(atual)
                    .setBrandVersionList(
                        listOf(marca("Not_A Brand", "24"), marca("Chromium", versao), marca("Qoto", "0"))
                    )
                    .build(),
            )
        }
    }

    // ----------------------------------------------------------- navegação

    private inner class Cliente(contexto: Context) : WebViewClient() {
        private val internas = WebViewAssetLoader.Builder()
            .setDomain(MAQUINA_LOCAL)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(contexto).somente("paginas-locais/"))
            .build()

        /** Roda fora do fio da tela. */
        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
            // Um formulário em POST não passa por `shouldOverrideUrlLoading`. De um arquivo local, ele só
            // sai com toque. O 204 deixa a página onde está.
            if (r.isForMainFrame && r.method == "POST" && local != null && dominio == local.maquina && !r.hasGesture()) {
                return WebResourceResponse("text/plain", "utf-8", 204, "No Content", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            if (r.isForMainFrame) pedida = origemDe(r.url.toString())
            if (!r.url.host.orEmpty().endsWith(Local.FINAL, true)) return internas.shouldInterceptRequest(r.url)
            return if (podeLer(r)) local!!.responder(r.url.encodedPath.orEmpty()) else Local.nada()
        }

        /** Os arquivos da pessoa só vão para a aba que os abriu, e com a página deles aberta nela. */
        private fun podeLer(r: WebResourceRequest): Boolean {
            val minha = "https://" + (local ?: return false).maquina
            return origemDe(r.url.toString()) == minha && (pedida == minha || dominio == local.maquina) &&
                local.podeLer(r.isForMainFrame, r.requestHeaders)
        }

        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            val destino = r.url.toString()
            if (r.url.scheme?.lowercase() !in DA_WEB) {
                // Dentro de um quadro não dá para saber quem pede, então nem pergunta.
                if (r.isForMainFrame && r.hasGesture()) dono.outroApp(this@Aba, destino)
                return true
            }
            val origemNova = origemDe(destino)
            if (!r.isForMainFrame || origemNova.isEmpty()) return false
            // De um arquivo local para a internet: abre em uma aba comum, e só se a pessoa tocou.
            if (local != null && dominio == local.maquina && origemNova != "https://$dominio") {
                if (r.hasGesture()) dono.abrirFora(this@Aba, destino)
                return true
            }
            // Uma janela aberta por um arquivo local, para outra página dele: só a aba dona consegue ler.
            if (abridora != 0 && dominio.isEmpty() && r.url.host.orEmpty().endsWith(Local.FINAL)) {
                dono.devolver(this@Aba, destino)
                return true
            }
            pedida = origemNova
            return false
        }

        override fun onPageStarted(v: WebView, url: String, icone: Bitmap?) {
            dono.sairDaTelaCheia(this@Aba)
            dono.cancelarPedidos { it.aba === this@Aba }
            if (falha?.url != url) esquecerFalha()
            if (url != endereco) rolagem = null
            volta = null
            altura = null
            carregando = true
            dono.paginaNova(this@Aba)
            dono.mudou(this@Aba)
        }

        override fun onPageFinished(v: WebView, url: String) {
            carregando = false
            progresso = 1.0
            dono.mudou(this@Aba)
        }

        override fun doUpdateVisitedHistory(v: WebView, url: String, recarga: Boolean) {
            origem = origemDe(url)
            dominio = Uri.parse(url.removePrefix("blob:")).host.orEmpty()
            // O motor pôs a página de erro no histórico: Voltar já funciona sozinho.
            falha?.takeIf { it.solta && it.url == url }?.let {
                it.solta = false
                reaparecer()
            }
            dono.mudou(this@Aba)
            if (dono.ouveRolagem) {
                val historico = v.copyBackForwardList()
                if (ponto.mudou(historico.currentIndex, historico.size)) dono.outroPonto(this@Aba)
            }
        }

        override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) {
            // O motor também conta aqui o certificado que `onReceivedSslError` já recusou.
            if (!r.isForMainFrame || falha?.let { it.codigo == "certificado" && it.url == r.url.toString() } == true) return
            falhar(Falha(codigoDoErro(e.errorCode, e.description?.toString().orEmpty(), dono.temRede), r.url.toString()))
        }

        /** Só para o que é servido aqui dentro. Um site mostra a própria página de erro. */
        override fun onReceivedHttpError(v: WebView, r: WebResourceRequest, resposta: WebResourceResponse) {
            if (r.isForMainFrame && r.url.host.orEmpty().endsWith(Local.FINAL)) {
                falhar(Falha("nao_encontrado", r.url.toString()))
            }
        }

        /** Certificado inválido nunca abre, e não há botão para insistir. */
        @SuppressLint("WebViewClientOnReceivedSslError")
        override fun onReceivedSslError(v: WebView, resposta: SslErrorHandler, e: SslError) {
            resposta.cancel()
            // Uma imagem com certificado ruim só some. A página inteira vira erro.
            if (origemDe(e.url.orEmpty()) != pedida) return
            falhar(Falha("certificado", e.url, solta = true))
            if (v.visibility == View.VISIBLE) v.visibility = View.INVISIBLE
        }

        private fun falhar(nova: Falha) {
            falha = nova
            carregando = false
            dono.mudou(this@Aba)
        }

        /** Sem isto, a queda de um site fecha o app inteiro. */
        override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
            caida = true
            dono.caiu(this@Aba, d.didCrash())
            return true
        }
    }

    // ------------------------------------------------- o que a página pede

    private inner class Janela : WebChromeClient() {
        private val permissoes = HashMap<PermissionRequest, Pedido>()
        private var lugar: Pedido? = null

        override fun onProgressChanged(v: WebView, porcento: Int) {
            progresso = porcento / 100.0
            carregando = porcento < 100
            dono.mudou(this@Aba)
        }

        override fun onReceivedTitle(v: WebView, t: String?) {
            titulo = t.orEmpty().take(1000)
            dono.mudou(this@Aba)
        }

        override fun onReceivedIcon(v: WebView, imagem: Bitmap?) {
            if (imagem != null) dono.icone(this@Aba, imagem)
        }

        override fun onCreateWindow(v: WebView, dialogo: Boolean, toque: Boolean, msg: Message): Boolean {
            if (!toque) return false
            (msg.obj as WebView.WebViewTransport).webView = dono.novaJanela(this@Aba) ?: return false
            msg.sendToTarget()
            return true
        }

        override fun onCloseWindow(v: WebView) = dono.fechou(this@Aba)

        override fun onJsAlert(v: WebView, url: String?, texto: String?, r: JsResult) =
            avisar(url, "aviso", texto, r)

        override fun onJsConfirm(v: WebView, url: String?, texto: String?, r: JsResult) =
            avisar(url, "confirma", texto, r)

        /** O texto do aviso é sempre genérico, então não vai: a interface tem a frase dela. */
        override fun onJsBeforeUnload(v: WebView, url: String?, texto: String?, r: JsResult) =
            avisar(url, "sairDaPagina", null, r)

        override fun onJsPrompt(v: WebView, url: String?, texto: String?, padrao: String?, r: JsPromptResult): Boolean {
            dono.pedir(Pedido(this@Aba, origemDe(url.orEmpty()), "pergunta", texto.orEmpty(), padrao.orEmpty()) { sim, dito ->
                if (sim) r.confirm(dito ?: padrao.orEmpty()) else r.cancel()
            })
            return true
        }

        private fun avisar(url: String?, especie: String, texto: String?, r: JsResult): Boolean {
            dono.pedir(Pedido(this@Aba, origemDe(url.orEmpty()), especie, texto) { sim, _ ->
                if (sim) r.confirm() else r.cancel()
            })
            return true
        }

        override fun onPermissionRequest(r: PermissionRequest) {
            val camera = PermissionRequest.RESOURCE_VIDEO_CAPTURE
            val microfone = PermissionRequest.RESOURCE_AUDIO_CAPTURE
            val (especie, sistema) = when (r.resources.toSet()) {
                setOf(camera) -> "camera" to listOf(CAMERA)
                setOf(microfone) -> "microfone" to listOf(RECORD_AUDIO)
                setOf(camera, microfone) -> "cameraMicrofone" to listOf(CAMERA, RECORD_AUDIO)
                else -> return r.deny()
            }
            val quem = origemDe(r.origin.toString())
            if (!quem.startsWith("https://")) return r.deny()
            val pedido = Pedido(this@Aba, quem, especie, sistema = sistema) { sim, _ ->
                permissoes.remove(r)
                if (sim) r.grant(r.resources) else r.deny()
            }
            permissoes[r] = pedido
            dono.pedir(pedido)
        }

        override fun onPermissionRequestCanceled(r: PermissionRequest) {
            val pedido = permissoes[r] ?: return
            dono.cancelarPedidos { it === pedido }
        }

        override fun onGeolocationPermissionsShowPrompt(quem: String, r: GeolocationPermissions.Callback) {
            val origem = origemDe(quem)
            // O último `false` é para o motor não lembrar da resposta depois desta visita.
            if (!origem.startsWith("https://")) return r.invoke(quem, false, false)
            // Com a página escondida, o motor segura o pedido e só o solta na volta.
            if (volta?.recente(dono.toques, SystemClock.uptimeMillis()) == true) return r.invoke(quem, false, false)
            val sistema = listOf(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION)
            val pedido = Pedido(this@Aba, origem, "local", sistema = sistema) { sim, _ ->
                lugar = null
                r.invoke(quem, sim, false)
            }
            lugar = pedido
            dono.pedir(pedido)
        }

        override fun onGeolocationPermissionsHidePrompt() {
            val pedido = lugar ?: return
            dono.cancelarPedidos { it === pedido }
        }

        override fun onShowFileChooser(
            v: WebView,
            resposta: ValueCallback<Array<Uri>>,
            parametros: FileChooserParams,
        ): Boolean {
            dono.escolherArquivo(this@Aba, parametros, resposta)
            return true
        }

        override fun onShowCustomView(vista: View, aviso: CustomViewCallback) =
            dono.telaCheia(this@Aba, vista, aviso)

        override fun onHideCustomView() = dono.sairDaTelaCheia(this@Aba)
    }

    companion object {
        /** O final `.invalid` nunca existe na internet, então não esconde um site de verdade. */
        const val MAQUINA_LOCAL = "prova.qoto.invalid"

        private val DA_WEB = setOf("http", "https", "about", "blob", "data")

        /** Serve só uma pasta dos arquivos do app, e nunca o resto. */
        private fun WebViewAssetLoader.PathHandler.somente(pasta: String) =
            WebViewAssetLoader.PathHandler { caminho -> handle(pasta + caminho) }
    }
}
