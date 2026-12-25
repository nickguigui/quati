package dev.paginas

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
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

/** O que uma aba pede ao plugin. */
interface Dono {
    fun mudou(aba: Aba)
    fun novaJanela(): WebView
    fun fechou(aba: Aba)
    fun caiu(aba: Aba, quebrou: Boolean)
    fun escolherArquivo(parametros: WebChromeClient.FileChooserParams, resposta: ValueCallback<Array<Uri>>)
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
class Aba(val id: Int, val web: WebView, private val dono: Dono) {
    var titulo = ""
        private set
    var caida = false
        private set

    /**
     * Domínio da página que está mesmo na tela. O `web.url` não serve: ele já mostra o próximo
     * endereço enquanto a página antiga continua aberta.
     */
    var dominio = ""
        private set

    init {
        val perfilSeparado = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
        // Precisa vir antes de qualquer outro uso do WebView.
        if (perfilSeparado) WebViewCompat.setProfile(web, PERFIL)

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
            setGeolocationEnabled(false)
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
        }
        identificar(web)
        web.webViewClient = Cliente()
        web.webChromeClient = Janela()
    }

    fun mostrar(sim: Boolean) {
        web.visibility = if (sim) View.VISIBLE else View.GONE
        if (sim) web.onResume() else web.onPause()
    }

    fun destruir() {
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
    }

    /** O navegador se apresenta como ele mesmo, sem fingir ser o Chrome. */
    private fun identificar(web: WebView) {
        val original = web.settings.userAgentString
        val versao = Regex("Chrome/(\\d+)").find(original)?.groupValues?.get(1) ?: return
        web.settings.userAgentString =
            "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) " +
                "Chrome/$versao.0.0.0 Mobile Safari/537.36 Quati/0.0"
        if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
            fun marca(nome: String, v: String) = UserAgentMetadata.BrandVersion.Builder()
                .setBrand(nome).setMajorVersion(v).setFullVersion("$v.0.0.0").build()
            val atual = WebSettingsCompat.getUserAgentMetadata(web.settings)
            WebSettingsCompat.setUserAgentMetadata(
                web.settings,
                UserAgentMetadata.Builder(atual)
                    .setBrandVersionList(
                        listOf(marca("Not_A Brand", "24"), marca("Chromium", versao), marca("Quati", "0"))
                    )
                    .build(),
            )
        }
    }

    private inner class Cliente : WebViewClient() {
        private val locais = WebViewAssetLoader.Builder()
            .setDomain(MAQUINA_LOCAL)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(web.context).somente("paginas-locais/"))
            .build()

        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? =
            locais.shouldInterceptRequest(r.url)

        /** Só http e https. Links para outros apps ficam para a Fase 1. */
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean =
            r.url.scheme !in setOf("http", "https", "about", "blob", "data")

        override fun onPageStarted(v: WebView, url: String, icone: Bitmap?) {
            dono.sairDaTelaCheia(this@Aba)
            dono.mudou(this@Aba)
        }

        override fun onPageFinished(v: WebView, url: String) = dono.mudou(this@Aba)

        override fun doUpdateVisitedHistory(v: WebView, url: String, recarga: Boolean) {
            dominio = Uri.parse(url.removePrefix("blob:")).host.orEmpty()
            dono.mudou(this@Aba)
        }

        /** Sem isto, a queda de um site fecha o app inteiro. */
        override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean {
            caida = true
            dono.caiu(this@Aba, d.didCrash())
            return true
        }
    }

    private inner class Janela : WebChromeClient() {
        override fun onReceivedTitle(v: WebView, t: String?) {
            titulo = t.orEmpty()
            dono.mudou(this@Aba)
        }

        override fun onCreateWindow(v: WebView, dialogo: Boolean, toque: Boolean, msg: Message): Boolean {
            if (!toque) return false
            (msg.obj as WebView.WebViewTransport).webView = dono.novaJanela()
            msg.sendToTarget()
            return true
        }

        override fun onCloseWindow(v: WebView) = dono.fechou(this@Aba)

        override fun onShowFileChooser(
            v: WebView,
            resposta: ValueCallback<Array<Uri>>,
            parametros: FileChooserParams,
        ): Boolean {
            dono.escolherArquivo(parametros, resposta)
            return true
        }

        override fun onShowCustomView(vista: View, aviso: CustomViewCallback) =
            dono.telaCheia(this@Aba, vista, aviso)

        override fun onHideCustomView() = dono.sairDaTelaCheia(this@Aba)
    }

    companion object {
        const val PERFIL = "sites"

        /** O final `.invalid` nunca existe na internet, então não esconde um site de verdade. */
        const val MAQUINA_LOCAL = "prova.quati.invalid"

        /** Serve só uma pasta dos arquivos do app, e nunca o resto. */
        private fun WebViewAssetLoader.PathHandler.somente(pasta: String) =
            WebViewAssetLoader.PathHandler { caminho -> handle(pasta + caminho) }
    }
}
