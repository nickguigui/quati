package dev.paginas

import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Log
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebStorage
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class PedidoOuvir {
    lateinit var canal: Channel
}

@InvokeArg
class PedidoAba {
    var aba: Int = 0
    var url: String = ""
    var js: String = ""
}

@InvokeArg
class PedidoLayout {
    var cima: Double = 0.0
    var baixo: Double = 0.0
}

@InvokeArg
class PedidoAreas {
    var modo: String = "cheia"
    var retangulos: List<List<Double>> = emptyList()
}

@InvokeArg
class PedidoToque {
    var x: Double = 0.0
    var y: Double = 0.0
}

@InvokeArg
class PedidoGirar {
    var paisagem: Boolean? = null
}

@InvokeArg
class PedidoTexto {
    var texto: String = ""
}

/** Cria e controla os WebViews de sites. Tudo aqui roda no fio da tela. */
@TauriPlugin
class PaginasPlugin(atividade: Activity) : Plugin(atividade), Dono {
    private var atividade = atividade
    private lateinit var tela: WebView
    private var palco: Palco? = null
    private var canal: Channel? = null
    private val abas = LinkedHashMap<Int, Aba>()
    private var ativa: Aba? = null
    private var proximo = 1
    private var medidor = Medidor(atividade)

    private var cheia: TelaCheia? = null

    private var respostaArquivo: ValueCallback<Array<Uri>>? = null
    private var seletor: ActivityResultLauncher<Intent>? = null

    private val escala: Float
        get() = atividade.resources.displayMetrics.density

    // ---------------------------------------------------------------- montagem

    override fun load(webView: WebView) {
        tela = webView
        webView.setBackgroundColor(Color.TRANSPARENT)
        // Neste momento o WebView ainda não está na tela. O `post` espera entrar.
        webView.post { montar() }
    }

    /**
     * O Android pode recriar a tela, por exemplo quando as cores do sistema mudam, e o Tauri não
     * chama `load` de novo. Este é o primeiro aviso que traz a interface nova.
     */
    override fun onWebViewHistoryChanged(webView: WebView) {
        val nova = webView.context as? Activity ?: return
        if (!atividade.isDestroyed || nova.isDestroyed) return
        atividade = nova
        medidor = Medidor(atividade)
        load(webView)
    }

    override fun onDestroy(activity: AppCompatActivity) {
        if (activity !== atividade) return
        canal = null
        sairDaTelaCheia()
        entregarArquivos(Activity.RESULT_CANCELED, null)
        seletor = null
        medidor.parar()
        abas.values.forEach { it.destruir() }
        abas.clear()
        ativa = null
        palco = null
    }

    private fun montar() {
        if (palco != null || atividade.isDestroyed) return
        (tela.parent as? ViewGroup)?.removeView(tela)
        val novo = Palco(atividade, tela) {
            cheia?.posicionar()
            avisarMargens()
        }
        atividade.findViewById<ViewGroup>(android.R.id.content).addView(
            novo,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        palco = novo
        novo.requestApplyInsets()

        val componente = atividade as ComponentActivity
        componente.onBackPressedDispatcher.addCallback(
            componente,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (cheia != null) sairDaTelaCheia()
                    else avisar("voltar", JSObject())
                }
            },
        )
        seletor = componente.activityResultRegistry.register(
            "paginas-arquivo",
            ActivityResultContracts.StartActivityForResult(),
        ) { r -> entregarArquivos(r.resultCode, r.data) }
    }

    private fun naTela(invoke: Invoke, acao: () -> JSObject?) {
        atividade.runOnUiThread {
            try {
                montar()
                checkNotNull(palco) { "tela_fechada" }
                invoke.resolve(acao() ?: JSObject())
            } catch (e: Exception) {
                invoke.reject(e.message ?: e.javaClass.simpleName)
            }
        }
    }

    private fun aba(id: Int) = abas[id] ?: throw IllegalArgumentException("aba_inexistente")

    // ------------------------------------------------------------------- avisos

    private fun avisar(tipo: String, dados: JSObject) {
        dados.put("tipo", tipo)
        canal?.send(dados)
    }

    private fun margensAtuais(): JSObject {
        val p = palco
        return JSObject().apply {
            put("cima", (p?.sistema?.top ?: 0) / escala)
            put("baixo", (p?.sistema?.bottom ?: 0) / escala)
            put("esquerda", (p?.sistema?.left ?: 0) / escala)
            put("direita", (p?.sistema?.right ?: 0) / escala)
            put("teclado", (p?.teclado ?: 0) / escala)
        }
    }

    private fun avisarMargens() = avisar("margens", margensAtuais())

    // ------------------------------------------------------------------ comandos

    @Command
    fun ouvir(invoke: Invoke) {
        val novo = invoke.parseArgs(PedidoOuvir::class.java).canal
        naTela(invoke) {
            canal = novo
            margensAtuais()
        }
    }

    @Command
    fun abrir(invoke: Invoke) {
        val url = invoke.parseArgs(PedidoAba::class.java).url
        naTela(invoke) {
            val nova = criar()
            nova.web.loadUrl(url)
            JSObject().put("aba", nova.id) as JSObject
        }
    }

    private fun criar(): Aba {
        val nova = Aba(proximo++, WebView(atividade), this)
        abas[nova.id] = nova
        palco!!.sites.addView(
            nova.web,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        ativar(nova)
        return nova
    }

    private fun ativar(nova: Aba?) {
        if (cheia?.dona !== nova) sairDaTelaCheia()
        abas.values.forEach { it.mostrar(it === nova) }
        ativa = nova
        avisar("abas", JSObject().apply {
            put("ativa", nova?.id ?: 0)
            put("lista", JSArray(abas.keys))
        })
        nova?.let { mudou(it) }
    }

    @Command
    fun trocar(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoAba::class.java).aba
        naTela(invoke) {
            ativar(if (id == 0) null else aba(id))
            null
        }
    }

    @Command
    fun fechar(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoAba::class.java).aba
        naTela(invoke) {
            fechou(aba(id))
            null
        }
    }

    @Command
    fun navegar(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoAba::class.java)
        naTela(invoke) {
            aba(a.aba).web.loadUrl(a.url)
            null
        }
    }

    @Command
    fun voltar(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoAba::class.java).aba
        naTela(invoke) {
            val web = aba(id).web
            val pode = web.canGoBack()
            if (pode) web.goBack()
            JSObject().put("voltou", pode) as JSObject
        }
    }

    @Command
    fun recarregar(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoAba::class.java).aba
        naTela(invoke) {
            aba(id).web.reload()
            null
        }
    }

    @Command
    fun layout(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoLayout::class.java)
        naTela(invoke) {
            palco!!.layout((a.cima * escala).toInt(), (a.baixo * escala).toInt())
            null
        }
    }

    @Command
    fun areas(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoAreas::class.java)
        naTela(invoke) {
            palco!!.areas(
                Camada.valueOf(a.modo.uppercase()),
                a.retangulos.map { (x, y, l, h) ->
                    RectF(
                        (x * escala).toFloat(),
                        (y * escala).toFloat(),
                        ((x + l) * escala).toFloat(),
                        ((y + h) * escala).toFloat(),
                    )
                },
            )
            null
        }
    }

    @Command
    fun margens(invoke: Invoke) = naTela(invoke) { margensAtuais() }

    @Command
    fun informacoes(invoke: Invoke) = naTela(invoke) {
        JSObject().apply {
            put("sistema", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            put("aparelho", "${Build.MANUFACTURER} ${Build.MODEL}")
            put("processador", Build.SUPPORTED_ABIS.firstOrNull().orEmpty())
            put("motor", WebViewCompat.getCurrentWebViewPackage(atividade)?.versionName.orEmpty())
            put("hertz", medidor.hertz().toDouble())
            put("local", "https://${Aba.MAQUINA_LOCAL}/")
            put("perfilSeparado", WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE))
            put("mesmoProcesso", processos())
            put("reabriu", Reabertura.reabriu(atividade))
        }
    }

    /** `interface`: um site divide o processo com a interface. `sites`: dois sites dividem entre si. */
    private fun processos(): JSObject {
        val r = JSObject()
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.GET_WEB_VIEW_RENDERER)) return r
        val daTela = WebViewCompat.getWebViewRenderProcess(tela)
        val dosSites = abas.values.filter { !it.caida }.mapNotNull { WebViewCompat.getWebViewRenderProcess(it.web) }
        if (daTela != null && dosSites.isNotEmpty()) r.put("interface", dosSites.any { it == daTela })
        if (dosSites.size > 1) r.put("sites", dosSites.distinct().size < dosSites.size)
        return r
    }

    @Command
    fun memoria(invoke: Invoke) = naTela(invoke) { medidor.memoria(abas.size) }

    @Command
    fun quadrosIniciar(invoke: Invoke) = naTela(invoke) {
        medidor.iniciar()
        null
    }

    @Command
    fun quadrosParar(invoke: Invoke) = naTela(invoke) { medidor.parar() }

    @Command
    fun limparDados(invoke: Invoke) = atividade.runOnUiThread {
        try {
            val separado = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
            val perfil = if (separado) ProfileStore.getInstance().getProfile(Aba.PERFIL) else null
            // Sem o perfil, nenhum site foi aberto ainda, e não há o que apagar.
            if (separado && perfil == null) return@runOnUiThread invoke.resolve(JSObject())
            (perfil?.webStorage ?: WebStorage.getInstance()).deleteAllData()
            val cookies = perfil?.cookieManager ?: CookieManager.getInstance()
            cookies.removeAllCookies {
                // Grava já no disco. Se o app fechasse antes disso, os cookies voltariam.
                cookies.flush()
                invoke.resolve(JSObject())
            }
        } catch (e: Exception) {
            invoke.reject(e.message ?: e.javaClass.simpleName)
        }
    }

    @Command
    fun sair(invoke: Invoke) = naTela(invoke) {
        atividade.moveTaskToBack(true)
        null
    }

    // ------------------------------------------------------- só para as provas

    @Command
    fun avaliar(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoAba::class.java)
        atividade.runOnUiThread {
            val alvo = abas[a.aba]
            if (alvo == null) invoke.reject("aba_inexistente")
            else alvo.web.evaluateJavascript(a.js) { r ->
                invoke.resolve(JSObject().put("valor", r) as JSObject)
            }
        }
    }

    /** Toque simulado, entregue pelo topo da janela, como um toque de verdade. */
    @Command
    fun tocar(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoToque::class.java)
        naTela(invoke) {
            val raiz = atividade.window.decorView
            val x = (a.x * escala).toFloat()
            val y = (a.y * escala).toFloat()
            val inicio = SystemClock.uptimeMillis()
            fun evento(acao: Int, quando: Long) = MotionEvent.obtain(inicio, quando, acao, x, y, 0).also {
                it.source = InputDevice.SOURCE_TOUCHSCREEN
                raiz.dispatchTouchEvent(it)
                it.recycle()
            }
            evento(MotionEvent.ACTION_DOWN, inicio)
            raiz.postDelayed({ evento(MotionEvent.ACTION_UP, SystemClock.uptimeMillis()) }, 60)
            null
        }
    }

    @Command
    fun girar(invoke: Invoke) {
        val paisagem = invoke.parseArgs(PedidoGirar::class.java).paisagem
        naTela(invoke) {
            atividade.requestedOrientation = when (paisagem) {
                true -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                false -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                null -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
            null
        }
    }

    @Command
    fun derrubar(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoAba::class.java).aba
        naTela(invoke) {
            aba(id).web.loadUrl("chrome://crash")
            null
        }
    }

    @Command
    fun registrar(invoke: Invoke) {
        val texto = invoke.parseArgs(PedidoTexto::class.java).texto
        texto.chunked(3000).forEach { Log.i("QuatiProva", it) }
        invoke.resolve()
    }

    // ---------------------------------------------------- pedidos vindos das abas

    override fun mudou(aba: Aba) = avisar("pagina", JSObject().apply {
        put("aba", aba.id)
        put("url", aba.web.url.orEmpty())
        put("titulo", aba.titulo)
        put("podeVoltar", aba.web.canGoBack())
    })

    override fun novaJanela(): WebView = criar().web

    override fun fechou(aba: Aba) {
        sairDaTelaCheia(aba)
        abas.remove(aba.id)
        aba.destruir()
        ativar(if (ativa === aba) abas.values.lastOrNull() else ativa)
    }

    override fun caiu(aba: Aba, quebrou: Boolean) {
        fechou(aba)
        avisar("caiu", JSObject().apply {
            put("aba", aba.id)
            put("quebrou", quebrou)
        })
    }

    override fun escolherArquivo(
        parametros: WebChromeClient.FileChooserParams,
        resposta: ValueCallback<Array<Uri>>,
    ) {
        respostaArquivo?.onReceiveValue(null)
        respostaArquivo = resposta
        val pedido = parametros.createIntent()
        if (parametros.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
            pedido.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        try {
            seletor!!.launch(pedido)
        } catch (e: Exception) {
            entregarArquivos(Activity.RESULT_CANCELED, null)
        }
    }

    /**
     * Só aceita `content://` de outros apps. Um seletor malicioso poderia devolver um arquivo
     * interno nosso, e ele seria enviado ao site.
     */
    private fun entregarArquivos(codigo: Int, dados: Intent?) {
        val resposta = respostaArquivo ?: return
        respostaArquivo = null
        val achados = ArrayList<Uri>()
        if (codigo == Activity.RESULT_OK && dados != null) {
            dados.clipData?.let { c -> (0 until c.itemCount).mapNotNullTo(achados) { c.getItemAt(it).uri } }
            if (achados.isEmpty()) dados.data?.let { achados.add(it) }
        }
        val seguros = achados.filter {
            it.scheme == "content" && it.authority?.contains(atividade.packageName) == false
        }
        resposta.onReceiveValue(if (seguros.isEmpty()) null else seguros.toTypedArray())
        avisar("arquivo", JSObject().put("quantos", seguros.size) as JSObject)
    }

    override fun telaCheia(aba: Aba, vista: View, resposta: WebChromeClient.CustomViewCallback) {
        if (aba !== ativa || cheia != null) {
            // Só depois desta chamada: o motor ainda está no meio da entrada em tela cheia.
            aba.web.post { resposta.onCustomViewHidden() }
            return
        }
        val nova = TelaCheia(aba, vista, resposta)
        atividade.findViewById<ViewGroup>(android.R.id.content).addView(
            nova,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        cheia = nova
        barrasDoSistema(false)
        avisarTelaCheia(true, nova.dominio)
    }

    override fun sairDaTelaCheia(aba: Aba) {
        if (cheia?.dona === aba) sairDaTelaCheia()
    }

    private fun sairDaTelaCheia() {
        val atual = cheia ?: return
        // Antes de soltar: o motor responde com `onHideCustomView`, que volta para cá.
        cheia = null
        (atual.parent as? ViewGroup)?.removeView(atual)
        atual.soltar()
        barrasDoSistema(true)
        avisarTelaCheia(false, atual.dominio)
    }

    private fun avisarTelaCheia(ligada: Boolean, dominio: String) = avisar("telaCheia", JSObject().apply {
        put("ligada", ligada)
        put("dominio", dominio)
    })

    private fun barrasDoSistema(mostrar: Boolean) {
        val janela = atividade.window
        val c = WindowCompat.getInsetsController(janela, janela.decorView)
        if (mostrar) {
            c.show(WindowInsetsCompat.Type.systemBars())
        } else {
            c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            c.hide(WindowInsetsCompat.Type.systemBars())
        }
    }
}
