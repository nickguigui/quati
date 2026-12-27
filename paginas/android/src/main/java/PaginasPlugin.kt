package dev.paginas

import android.Manifest.permission.WRITE_EXTERNAL_STORAGE
import android.app.Activity
import android.app.UiModeManager
import android.content.ActivityNotFoundException
import android.content.ComponentCallbacks2
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.RectF
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.webkit.MimeTypeMap
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.graphics.createBitmap
import androidx.core.graphics.scale
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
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
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

@InvokeArg
class PedidoOuvir {
    lateinit var canal: Channel
}

@InvokeArg
class PedidoAba {
    var aba: Int = 0
    var url: String = ""
    var js: String = ""
    var largura: Int = 0
}

@InvokeArg
class PedidoAbrir {
    var url: String = ""
    var anonima: Boolean = false
    var fundo: Boolean = false
}

@InvokeArg
class PedidoLocal {
    var id: String = ""
    var pasta: String = ""
    var inicio: String = ""
}

@InvokeArg
class PedidoResposta {
    var pedido: Int = 0
    var sim: Boolean = false
    var texto: String? = null
}

@InvokeArg
class PedidoBarra {
    var escura: Boolean = false
}

@InvokeArg
class PedidoMiniatura {
    var sim: Boolean = false
}

@InvokeArg
class PedidoTema {
    /** `null` segue o aparelho. */
    var escuro: Boolean? = null
}

@InvokeArg
class PedidoEscutas {
    var rolagem: Boolean = false
    var silencioso: Boolean = false
}

@InvokeArg
class PedidoEscolha {
    /** Um MP3, e não um HTML. */
    var som: Boolean = false
}

@InvokeArg
class PedidoBaixa {
    var id: Int = 0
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

    /** Só a interface sabe a cor que está atrás do relógio. Até ela dizer, vale a do tema do sistema. */
    private var barraEscura: Boolean? = null

    private val sentido = Sentido((FOLGA * atividade.resources.displayMetrics.density).toInt())
    private val silencio = Silencio(atividade.applicationContext) { avisar("silencioso", JSObject().put("ligado", it) as JSObject) }

    private val leitorDeTela = atividade.getSystemService(AccessibilityManager::class.java)
    private val aoLigarLeitor = AccessibilityManager.TouchExplorationStateChangeListener { if (it) mostrarBarra() }

    override var ouveRolagem = false
        private set

    private val pedidos = Pedidos(::avisar)
    private val baixas = Baixas(atividade.applicationContext) { avisar("baixa", it) }
    private val recebidos = Recebidos(atividade.applicationContext)

    /** O arquivo do "Abrir com", já copiado, ou o motivo de não ter dado. */
    private var recebido: Result<JSObject>? = null

    private val freioJanela = Freio(1, DESCANSO_MS)
    private val freioOutroApp = Freio(1, DESCANSO_MS)
    private val freioAviso = Freio(3, 60_000)
    private val freioBaixa = Freio(10, 60_000)

    private var respostaArquivo: ValueCallback<Array<Uri>>? = null
    private var escolha: Invoke? = null
    private var escolheSom = false
    private var aoSistema: (() -> Unit)? = null
    private var seletor: ActivityResultLauncher<Intent>? = null
    private var seletorDaPessoa: ActivityResultLauncher<Array<String>>? = null
    private var permissoes: ActivityResultLauncher<Array<String>>? = null

    private val relogio = Handler(Looper.getMainLooper())
    private var ultimaLimpeza: Long? = null
    private val miniatura = Miniatura(::taparMiniatura) { relogio.postDelayed(it, 500) }

    /** A interface nova, se chegou antes de a tela velha acabar. */
    private var proximaTela: WebView? = null
    private var primeiraVez = true

    /** Do `tauri.conf.json`: recusa abrir sites se eles dividiriam o processo com a interface. */
    private val exigirSeparado: Boolean by lazy {
        val config = handle?.config.orEmpty()
        config.startsWith("{") && JSObject(config).getBoolean("exigirProcessoSeparado")
    }

    private val escala: Float
        get() = atividade.resources.displayMetrics.density

    // ---------------------------------------------------------------- montagem

    override fun load(webView: WebView) {
        tela = webView
        webView.setBackgroundColor(Color.TRANSPARENT)
        // Neste momento o WebView ainda não está na tela. O `post` espera entrar.
        webView.post { montar() }
        if (!primeiraVez) return
        primeiraVez = false
        recebidos.limpar()
        // Lê já, para a marca não sobrar para outra abertura.
        Reabertura.reabriu(atividade)
        receber(atividade.intent)
    }

    /**
     * O Android pode recriar a tela, por exemplo quando as cores do sistema mudam, e o Tauri não
     * chama `load` de novo. Este é o primeiro aviso que traz a interface nova.
     */
    override fun onWebViewHistoryChanged(webView: WebView) {
        val nova = webView.context as? Activity ?: return
        if (nova === atividade || nova.isDestroyed) return
        if (atividade.isDestroyed) assumir(webView) else proximaTela = webView
    }

    private fun assumir(webView: WebView) {
        proximaTela = null
        atividade = webView.context as Activity
        medidor = Medidor(atividade)
        load(webView)
    }

    override fun onDestroy(activity: AppCompatActivity) {
        if (activity !== atividade) return
        pedidos.cancelar { true }
        canal = null
        sairDaTelaCheia()
        entregarArquivos(Activity.RESULT_CANCELED, null)
        escolha?.resolve(JSObject())
        escolha = null
        aoSistema = null
        listOf(seletor, seletorDaPessoa, permissoes).forEach { it?.unregister() }
        seletor = null
        seletorDaPessoa = null
        permissoes = null
        medidor.parar()
        relogio.removeCallbacks(limpar)
        miniatura.esquecer()
        // A interface nova pede de novo o que precisar.
        silencio.ouvir(false)
        ouvirRolagem(false)
        if (activity.isFinishing) {
            abas.values.forEach { it.destruir() }
            if (abas.values.any { it.anonima }) Perfis.encerrarAnonimo()
            abas.clear()
            ativa = null
        } else {
            // O Android só está refazendo a tela. As abas esperam a nova, com histórico e rolagem.
            abas.values.forEach { it.suspender() }
        }
        palco = null
        proximaTela?.let { assumir(it) }
    }

    override fun onNewIntent(intent: Intent) = receber(intent)

    /** O app voltou para a frente, e a página com ele. */
    override fun onRestart(activity: AppCompatActivity) {
        if (activity === atividade) ativa?.voltou()
    }

    override fun onResume(activity: AppCompatActivity) {
        if (activity === atividade) silencio.naTela(true)
    }

    override fun onStop(activity: AppCompatActivity) {
        if (activity === atividade) silencio.naTela(false)
    }

    /** O tema do sistema trocou, e a tela acertou as barras por ele. */
    override fun onConfigurationChanged(newConfig: Configuration) = pintarBarras()

    private fun montar() {
        if (palco != null || atividade.isDestroyed) return
        (tela.parent as? ViewGroup)?.removeView(tela)
        val novo = Palco(atividade, tela, aoSubir = ::mostrarBarra) {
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
        Perfis.limparSobras(atividade)
        pintarBarras()
        // Sem isto, o motor não baixa os ícones dos sites.
        @Suppress("DEPRECATION")
        android.webkit.WebIconDatabase.getInstance().open(atividade.cacheDir.path)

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
        seletorDaPessoa = componente.activityResultRegistry.register(
            "paginas-html",
            ActivityResultContracts.OpenDocument(),
        ) { uri -> entregarEscolha(uri) }
        permissoes = componente.activityResultRegistry.register(
            "paginas-permissoes",
            ActivityResultContracts.RequestMultiplePermissions(),
        ) { aoSistema.also { aoSistema = null }?.invoke() }

        // Tela refeita: a aba que estava na frente volta. Sem aba, acerta só a miniatura.
        ativar(ativa)
    }

    /** Roda no fio da tela. A ação responde ao `invoke` quando terminar. */
    private fun depois(invoke: Invoke, acao: () -> Unit) {
        atividade.runOnUiThread {
            try {
                montar()
                checkNotNull(palco) { "tela_fechada" }
                acao()
            } catch (e: Exception) {
                invoke.reject(e.message ?: e.javaClass.simpleName)
            }
        }
    }

    private fun naTela(invoke: Invoke, acao: () -> JSObject?) =
        depois(invoke) { invoke.resolve(acao() ?: JSObject()) }

    private fun aba(id: Int) = abas[id] ?: throw IllegalArgumentException("aba_inexistente")

    /** A aba com o WebView dela, mesmo que estivesse suspensa. */
    private fun viva(id: Int): Aba = aba(id).also { porNaTela(it) }

    private fun conferirMotor() = check(!exigirSeparado || Perfis.separado) { "motor_antigo" }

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

    /** Devolve também as abas abertas, para uma interface que recarregou não abrir tudo de novo. */
    @Command
    fun ouvir(invoke: Invoke) {
        val novo = invoke.parseArgs(PedidoOuvir::class.java).canal
        naTela(invoke) {
            // Quem ia responder era a interface de antes.
            pedidos.cancelar { true }
            sentido.esquecer(alturaAtual)
            canal = novo
            if (abas.isNotEmpty()) {
                avisarAbas()
                abas.values.forEach { mudou(it) }
            }
            if (recebido != null) avisar("arquivoRecebido", JSObject())
            margensAtuais().put("ativa", ativa?.id ?: 0).put("lista", JSArray(abas.keys))
        }
    }

    @Command
    fun abrir(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoAbrir::class.java)
        naTela(invoke) {
            conferirMotor()
            check(!a.anonima || Perfis.separado) { "sem_suporte" }
            val nova = criar(a.anonima, a.fundo)
            nova.navegar(a.url)
            JSObject().put("aba", nova.id)
        }
    }

    @Command
    fun abrirLocal(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoLocal::class.java)
        naTela(invoke) {
            conferirMotor()
            // O número vira nome de máquina. Outra letra mudaria de quem são os arquivos.
            check(a.id.matches(Regex("[0-9a-f]{32}"))) { "endereco_recusado" }
            val pasta = File(a.pasta).canonicalFile
            val caminho = codificarCaminho(a.inicio)
            check(pasta.startsWith(atividade.dataDir.canonicalFile) && arquivoLocal(pasta, caminho) != null) {
                "endereco_recusado"
            }
            val local = Local(a.id, pasta)
            val nova = criar(local = local)
            nova.navegar("https://${local.maquina}/${caminho.trimStart('/')}")
            JSObject().put("aba", nova.id)
        }
    }

    private fun criar(
        anonima: Boolean = false,
        fundo: Boolean = false,
        local: Local? = null,
        abridora: Int = 0,
    ): Aba {
        val nova = Aba(proximo++, anonima, this, local, abridora)
        abas[nova.id] = nova
        porNaTela(nova)
        if (fundo) {
            avisarAbas()
            mudou(nova)
        } else {
            ativar(nova)
        }
        return nova
    }

    private fun porNaTela(aba: Aba) {
        if (aba.web != null) return
        val sites = palco!!.sites
        val web = aba.acordar(atividade)
        sites.addView(
            web,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        aba.mostrar(false)
        // Fora da tela, o Android não daria tamanho nenhum, e a página se montaria com largura zero.
        fun exata(n: Int) = View.MeasureSpec.makeMeasureSpec(n, View.MeasureSpec.EXACTLY)
        web.measure(exata(sites.width), exata(sites.height))
        web.layout(0, 0, sites.width, sites.height)
    }

    private fun ativar(nova: Aba?) = miniatura.durante(nova?.anonima == true) {
        if (nova !== ativa) pedidos.cancelar { it.aba === ativa }
        if (cheia?.dona !== nova) sairDaTelaCheia()
        nova?.let { porNaTela(it) }
        abas.values.forEach { it.mostrar(it === nova) }
        val trocou = nova !== ativa
        ativa = nova
        avisarAbas()
        nova?.let { mudou(it) }
        if (trocou) comecarDeNovo()
    }

    /** No Android 13, só a miniatura some. Antes dele, a captura de tela também fica proibida. */
    private fun taparMiniatura(sim: Boolean) {
        if (Build.VERSION.SDK_INT >= 33) return atividade.setRecentsScreenshotEnabled(!sim)
        val protegida = WindowManager.LayoutParams.FLAG_SECURE
        atividade.window.setFlags(if (sim) protegida else 0, protegida)
    }

    private fun avisarAbas() = avisar("abas", JSObject().apply {
        put("ativa", ativa?.id ?: 0)
        put("lista", JSArray(abas.keys))
    })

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

    /** O que a pessoa manda a aba fazer. O que a página perguntava deixa de valer. */
    private fun mandar(invoke: Invoke, acao: Aba.(PedidoAba) -> JSObject?) {
        val a = invoke.parseArgs(PedidoAba::class.java)
        naTela(invoke) {
            val alvo = viva(a.aba)
            pedidos.cancelar { it.aba === alvo }
            alvo.acao(a)
        }
    }

    @Command
    fun navegar(invoke: Invoke) = mandar(invoke) {
        navegar(it.url)
        null
    }

    @Command
    fun voltar(invoke: Invoke) = mandar(invoke) { JSObject().put("voltou", voltar()) }

    @Command
    fun avancar(invoke: Invoke) = mandar(invoke) {
        avancar()
        null
    }

    @Command
    fun recarregar(invoke: Invoke) = mandar(invoke) {
        recarregar()
        null
    }

    @Command
    fun parar(invoke: Invoke) = mandar(invoke) {
        parar()
        null
    }

    /** A aba da frente não suspende, nem a que está baixando: o `blob:` mora dentro da página. */
    @Command
    fun suspender(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoAba::class.java).aba
        depois(invoke) {
            val alvo = aba(id)
            alvo.comAltura {
                naTela(invoke) {
                    // Durante a espera, a aba pode ter fechado, voltado à frente ou começado a baixar.
                    if (abas[id] === alvo && alvo !== ativa && !baixas.daAba(id)) {
                        alvo.suspender()
                        pedirLimpeza()
                    }
                    null
                }
            }
        }
    }

    /** Várias abas suspensas em seguida pedem uma limpeza só. */
    private fun pedirLimpeza() {
        relogio.removeCallbacks(limpar)
        relogio.postDelayed(limpar, 1_000)
    }

    /**
     * A página destruída mora em um processo dividido com as outras, e a memória dela só volta na
     * próxima limpeza do motor. Com a aba da frente parada, essa limpeza pode não vir nunca.
     *
     * Este é o aviso que o Android daria com a memória no fim, e o mais leve que o motor atende.
     * Os níveis acima dele também soltam o desenho da aba da frente. O Android 14 parou de dar este
     * aviso sozinho, mas o motor continua a ouvi-lo.
     */
    private val limpar = object : Runnable {
        @Suppress("DEPRECATION")
        override fun run() {
            val agora = SystemClock.uptimeMillis()
            val falta = faltaParaLimpar(agora, ultimaLimpeza, palco?.ultimoToque ?: 0)
            if (falta > 0) {
                relogio.postDelayed(this, falta)
                return
            }
            ultimaLimpeza = agora
            atividade.application.onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)
        }
    }

    /** Só a aba da frente está desenhada. Para as outras, a resposta é vazia. */
    @Command
    fun foto(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoAba::class.java)
        depois(invoke) {
            val web = aba(a.aba).takeIf { it === ativa }?.web
            if (web == null || web.width == 0 || web.height == 0 || web.visibility != View.VISIBLE) {
                invoke.resolve(JSObject().put("foto", ""))
            } else {
                val largura = a.largura.coerceIn(64, web.width.coerceAtLeast(64))
                val escala = largura.toFloat() / web.width
                val imagem = createBitmap(largura, (web.height * escala).toInt().coerceAtLeast(1), Bitmap.Config.RGB_565)
                Canvas(imagem).run {
                    drawColor(Color.WHITE)
                    scale(escala, escala)
                    // O WebView desenha a partir do começo da página, e não do que está na tela.
                    translate(-web.scrollX.toFloat(), -web.scrollY.toFloat())
                    web.draw(this)
                }
                thread {
                    val dados = emTexto(imagem, Bitmap.CompressFormat.JPEG, "image/jpeg")
                    invoke.resolve(JSObject().put("foto", dados))
                }
            }
        }
    }

    private fun emTexto(imagem: Bitmap, formato: Bitmap.CompressFormat, tipo: String): String {
        val saida = ByteArrayOutputStream()
        imagem.compress(formato, 75, saida)
        return "data:$tipo;base64," + Base64.encodeToString(saida.toByteArray(), Base64.NO_WRAP)
    }

    @Command
    fun responder(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoResposta::class.java)
        naTela(invoke) {
            pedidos.tirar(a.pedido)?.let { p ->
                if (a.sim && !temNoSistema(p)) perguntarAoSistema(p) else p.responder(a.sim, a.texto)
            }
            null
        }
    }

    /** Para o local, a pessoa pode dar só o aproximado. O resto precisa de tudo. */
    private fun temNoSistema(p: Pedido): Boolean =
        if (p.especie == "local") p.sistema.any(::tem) else p.sistema.all(::tem)

    private fun tem(permissao: String) =
        atividade.checkSelfPermission(permissao) == PackageManager.PERMISSION_GRANTED

    private fun perguntarAoSistema(p: Pedido) {
        pedidos.noSistema = p
        pedirPermissoes(p.sistema) {
            if (pedidos.noSistema === p) pedidos.noSistema = null
            p.responder(temNoSistema(p))
        }
    }

    /** O Android mostra uma pergunta por vez. Quem chega no meio fica com o que já tem. */
    private fun pedirPermissoes(quais: List<String>, fim: () -> Unit) {
        val lancador = permissoes
        if (aoSistema != null || lancador == null) return fim()
        aoSistema = fim
        lancador.launch(quais.toTypedArray())
    }

    @Command
    fun baixaCancelar(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoBaixa::class.java).id
        naTela(invoke) {
            baixas.cancelar(id)
            null
        }
    }

    @Command
    fun baixaAbrir(invoke: Invoke) {
        val id = invoke.parseArgs(PedidoBaixa::class.java).id
        naTela(invoke) {
            baixas.abrir(id, atividade)
            null
        }
    }

    @Command
    fun motorAtualizar(invoke: Invoke) = naTela(invoke) {
        // Até o Android 9, quem desenha as páginas pode ser o Chrome. O do próprio Android, sem
        // Google, não está na loja.
        val motor = WebViewCompat.getCurrentWebViewPackage(atividade)?.packageName
            ?.takeIf { it != "com.android.webview" } ?: "com.google.android.webview"
        try {
            atividade.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$motor")))
        } catch (_: ActivityNotFoundException) {
            val pagina = Uri.parse("https://play.google.com/store/apps/details?id=$motor")
            try {
                atividade.startActivity(Intent(Intent.ACTION_VIEW, pagina))
            } catch (_: ActivityNotFoundException) {
                throw IllegalStateException("sem_suporte")
            }
        }
        null
    }

    // -------------------------------------------------------- arquivos da pessoa

    @Command
    fun escolherArquivo(invoke: Invoke) {
        val som = invoke.parseArgs(PedidoEscolha::class.java).som
        depois(invoke) {
            escolha?.resolve(JSObject())
            escolha = invoke
            escolheSom = som
            try {
                seletorDaPessoa!!.launch(if (som) TIPOS_SOM else TIPOS_HTML)
            } catch (_: ActivityNotFoundException) {
                escolha = null
                throw IllegalStateException("sem_suporte")
            }
        }
    }

    private fun entregarEscolha(uri: Uri?) {
        val invoke = escolha ?: return
        escolha = null
        if (uri == null) return invoke.resolve(JSObject())
        val som = escolheSom
        thread {
            try {
                invoke.resolve(if (som) recebidos.copiar(uri, Recebidos.MAXIMO_SOM) else recebidos.copiar(uri))
            } catch (e: IOException) {
                invoke.reject(e.message)
            }
        }
    }

    @Command
    fun arquivoRecebido(invoke: Invoke) = naTela(invoke) {
        val atual = recebido
        recebido = null
        atual?.getOrThrow()
    }

    /** "Abrir com": outro app mandou um arquivo. O pedido pode vir de qualquer um. */
    private fun receber(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        // Aberto de novo pela lista de apps recentes: o arquivo já foi entregue.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val uri = intent.data ?: return
        thread {
            val copia = runCatching { recebidos.copiar(uri) }
            atividade.runOnUiThread {
                recebido?.getOrNull()?.let { File(it.getString("caminho")).delete() }
                recebido = copia
                avisar("arquivoRecebido", JSObject())
            }
        }
    }

    // ------------------------------------------------------------ tela e medidas

    @Command
    fun layout(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoLayout::class.java)
        naTela(invoke) {
            val cima = (a.cima * escala).toInt()
            val baixo = (a.baixo * escala).toInt()
            val ajuste = sentido.layout(cima, baixo, alturaAtual)
            palco!!.layout(cima, baixo)
            // No mesmo quadro em que a área muda de lugar: o texto fica parado na tela.
            if (ajuste != 0) ativa?.web?.scrollBy(0, ajuste)
            null
        }
    }

    // ------------------------------------------------------- a barra que some

    /** O que a interface precisa ouvir. Com a função desligada, a escuta dela nem existe. */
    @Command
    fun escutar(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoEscutas::class.java)
        naTela(invoke) {
            ouvirRolagem(a.rolagem)
            silencio.ouvir(a.silencioso)
            null
        }
    }

    private fun ouvirRolagem(sim: Boolean) {
        if (sim == ouveRolagem) return
        ouveRolagem = sim
        recomecarRolagem()
        abas.values.forEach { it.ouvirRolagem(sim) }
        if (sim) leitorDeTela.addTouchExplorationStateChangeListener(aoLigarLeitor)
        else leitorDeTela.removeTouchExplorationStateChangeListener(aoLigarLeitor)
    }

    private val alturaAtual: Int
        get() = ativa?.web?.scrollY ?: 0

    override fun rolou(aba: Aba, de: Int, para: Int) {
        if (aba !== ativa) return
        val dela = palco?.gesto?.moveu(para - de, SystemClock.uptimeMillis()) == true
        sentido.andou(para, aba.resto(), dela, !leitorDeTela.isTouchExplorationEnabled)?.let { avisarRolagem(aba, it) }
    }

    override fun paginaNova(aba: Aba) {
        if (aba === ativa) comecarDeNovo()
    }

    override fun outroPonto(aba: Aba) {
        if (aba === ativa) mostrarBarra()
    }

    /** A pessoa precisa ver a barra, mesmo sem a página ter rolado. */
    private fun mostrarBarra() {
        val dito = sentido.mostrar() ?: return
        ativa?.let { avisarRolagem(it, dito) }
    }

    /** Outra página ou outra aba. */
    private fun comecarDeNovo() {
        mostrarBarra()
        recomecarRolagem()
    }

    private fun recomecarRolagem() {
        sentido.esquecer(alturaAtual)
        palco?.gesto?.esquecer()
    }

    private fun avisarRolagem(aba: Aba, para: String) = avisar("rolagem", JSObject().apply {
        put("aba", aba.id)
        put("sentido", para)
    })

    @Command
    fun barraDoSistema(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoBarra::class.java)
        naTela(invoke) {
            barraEscura = a.escura
            pintarBarras()
            null
        }
    }

    /** Os sites veem este tema em `prefers-color-scheme`. */
    @Command
    fun tema(invoke: Invoke) {
        val escuro = invoke.parseArgs(PedidoTema::class.java).escuro
        naTela(invoke) {
            vestir(escuro)
            null
        }
    }

    /**
     * O motor lê o tema da tela, e a tela lê o do app. Nada se refaz nem recarrega: `uiMode` está no
     * `configChanges` do manifesto, e as páginas só recebem o aviso de que a cor mudou.
     */
    private fun vestir(escuro: Boolean?) {
        if (Build.VERSION.SDK_INT >= 31) {
            // O sistema guarda a escolha: o app já abre nela. `AUTO`, aqui, quer dizer seguir o aparelho.
            atividade.getSystemService(UiModeManager::class.java).setApplicationNightMode(
                when (escuro) {
                    true -> UiModeManager.MODE_NIGHT_YES
                    false -> UiModeManager.MODE_NIGHT_NO
                    null -> UiModeManager.MODE_NIGHT_AUTO
                },
            )
            return
        }
        AppCompatDelegate.setDefaultNightMode(
            when (escuro) {
                true -> AppCompatDelegate.MODE_NIGHT_YES
                false -> AppCompatDelegate.MODE_NIGHT_NO
                null -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
            },
        )
        // Este caminho muda a tela, mas não conta aos WebViews.
        atividade.window.decorView.dispatchConfigurationChanged(atividade.resources.configuration)
    }

    @Command
    fun esconderMiniatura(invoke: Invoke) {
        val a = invoke.parseArgs(PedidoMiniatura::class.java)
        naTela(invoke) {
            miniatura.interfaceMostra(a.sim)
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
            put("perfilSeparado", Perfis.separado)
            put("mesmoProcesso", processos())
            put("reabriu", Reabertura.reabriu(atividade))
            put("silencioso", silencio.ligado)
        }
    }

    /** `interface`: um site divide o processo com a interface. `sites`: dois sites dividem entre si. */
    private fun processos(): JSObject {
        val r = JSObject()
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.GET_WEB_VIEW_RENDERER)) return r
        val daTela = WebViewCompat.getWebViewRenderProcess(tela)
        val dosSites = abas.values.filter { !it.caida }.mapNotNull { it.web }
            .mapNotNull { WebViewCompat.getWebViewRenderProcess(it) }
        if (daTela != null && dosSites.isNotEmpty()) r.put("interface", dosSites.any { it == daTela })
        if (dosSites.size > 1) r.put("sites", dosSites.distinct().size < dosSites.size)
        return r
    }

    @Command
    fun memoria(invoke: Invoke) = naTela(invoke) { medidor.memoria(abas.values.count { it.web != null }) }

    @Command
    fun quadrosIniciar(invoke: Invoke) = naTela(invoke) {
        medidor.iniciar()
        null
    }

    @Command
    fun quadrosParar(invoke: Invoke) = naTela(invoke) { medidor.parar() }

    @Command
    fun limparDados(invoke: Invoke) = depois(invoke) { Perfis.limpar { invoke.resolve(JSObject()) } }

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
            val alvo = abas[a.aba]?.web
            if (alvo == null) invoke.reject("aba_inexistente")
            else alvo.evaluateJavascript(a.js) { r ->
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
            aba(id).web?.loadUrl("chrome://crash")
            null
        }
    }

    @Command
    fun registrar(invoke: Invoke) {
        val texto = invoke.parseArgs(PedidoTexto::class.java).texto
        texto.chunked(3000).forEach { Log.i("QotoProva", it) }
        invoke.resolve()
    }

    // ---------------------------------------------------- pedidos vindos das abas

    override val temRede: Boolean
        get() = atividade.getSystemService(ConnectivityManager::class.java).activeNetwork != null

    override fun mudou(aba: Aba) = avisar("pagina", aba.dados())

    override fun icone(aba: Aba, imagem: Bitmap) {
        val maior = maxOf(imagem.width, imagem.height)
        fun reduzir(n: Int) = (n * ICONE / maior).coerceAtLeast(1)
        val pequena = if (maior <= ICONE) imagem else imagem.scale(reduzir(imagem.width), reduzir(imagem.height))
        avisar("icone", JSObject().apply {
            put("aba", aba.id)
            put("dados", emTexto(pequena, Bitmap.CompressFormat.PNG, "image/png"))
        })
    }

    override val toques: Int
        get() = palco?.toques ?: 0

    private fun Freio.passa() = passa(toques, SystemClock.uptimeMillis())

    /** Uma por toque, por mais que a página peça. */
    override fun novaJanela(de: Aba): WebView? {
        if (de !== ativa || !freioJanela.passa()) return null
        return criar(anonima = de.anonima, abridora = de.id).web
    }

    override fun abrirFora(de: Aba, url: String) {
        if (de === ativa && freioJanela.passa()) criar(abridora = de.id).navegar(url)
    }

    override fun devolver(janela: Aba, url: String) {
        val dona = abas[janela.abridora] ?: return
        val dela = dona.local?.let { "https://${it.maquina}" == origemDe(url) } == true
        // Fora desta chamada: o motor ainda está no meio da navegação da janela.
        palco?.post {
            if (abas[janela.id] === janela) fechou(janela)
            if (!dela || abas[dona.id] !== dona) return@post
            ativar(dona)
            dona.navegar(url)
        }
    }

    override fun outroApp(de: Aba, link: String) {
        val alvo = lerExterno(link, atividade.packageName) ?: return
        if (de !== ativa || !freioOutroApp.passa()) return
        pedir(Pedido(de, de.origem, "externo", alvo.endereco, alvo.pacote) { sim, _ ->
            if (sim) abrirOutroApp(de, alvo)
        })
    }

    /** A categoria limita aos apps que aceitam links da web. Sem app nenhum, a interface avisa. */
    private fun abrirOutroApp(de: Aba, alvo: Externo) {
        val intent = Intent(alvo.acao, Uri.parse(alvo.endereco))
            .addCategory(Intent.CATEGORY_BROWSABLE)
            .setPackage(alvo.pacote)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            atividade.startActivity(intent)
        } catch (e: Exception) {
            if (e !is ActivityNotFoundException && e !is SecurityException) throw e
            val pagina = alvo.alternativa ?: throw IllegalStateException("sem_suporte")
            de.navegar(pagina)
        }
    }

    override fun baixar(de: Aba, url: String, disposicao: String, tipo: String) {
        // Uma janela que só serviu para baixar fica vazia. Ela fecha, e o download é de quem a abriu.
        val quem = abas[de.abridora]?.takeIf { de.dominio.isEmpty() } ?: de
        val dados = NovaBaixa(
            aba = quem.id,
            url = url,
            nome = nomeDaBaixa(disposicao, url, tipo) { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) },
            anonima = quem.anonima,
            abrir = fonte(quem, url),
        )
        if (quem !== de) palco?.post { if (abas[de.id] === de) fechou(de) } else mudou(de)
        // Passou do limite: nem avisa, senão os avisos seriam a repetição.
        if (!freioBaixa.passa()) return
        if (Build.VERSION.SDK_INT >= 29 || tem(WRITE_EXTERNAL_STORAGE)) return baixas.comecar(dados)
        pedirPermissoes(listOf(WRITE_EXTERNAL_STORAGE)) {
            if (tem(WRITE_EXTERNAL_STORAGE)) baixas.comecar(dados) else baixas.recusar(dados)
        }
    }

    private fun fonte(aba: Aba, url: String): (Baixa) -> java.io.InputStream {
        val local = aba.local
        return when {
            url.startsWith("blob:") -> { b -> Blob(b, url) { aba.web } }
            url.startsWith("data:", true) -> { b ->
                val (_, bytes) = lerData(url) ?: throw IOException("endereço malformado")
                b.total = bytes.size.toLong()
                ByteArrayInputStream(bytes)
            }
            local != null && origemDe(url) == "https://${local.maquina}" -> { b ->
                val caminho = Uri.parse(url).encodedPath.orEmpty()
                val arquivo = arquivoLocal(local.pasta, caminho) ?: throw IOException("não existe")
                b.total = arquivo.length()
                arquivo.inputStream()
            }
            origemDe(url).isEmpty() -> { _ -> throw IOException("endereço recusado") }
            else -> {
                // O endereço de um arquivo local não sai do aparelho.
                val pagina = if (local == null) aba.origem else ""
                Baixas.daRede(url, aba.web?.settings?.userAgentString.orEmpty(), pagina, Perfis.cookies(aba.anonima))
            }
        }
    }

    /** Só a aba da frente pergunta, e só com alguém do outro lado para responder. */
    override fun pedir(pedido: Pedido) {
        val naFrente = (atividade as ComponentActivity).lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
        if (pedido.aba !== ativa || canal == null || !naFrente || pedido.trava && !freioAviso.passa()) {
            return pedido.negarSemPerguntar()
        }
        // A pergunta aparece na interface, que a tela cheia cobriria.
        sairDaTelaCheia()
        // Senão, o que a pessoa digitasse na resposta iria para o site.
        tela.requestFocus()
        pedidos.pedir(pedido)
    }

    override fun cancelarPedidos(qual: (Pedido) -> Boolean) = pedidos.cancelar(qual)

    override fun fechou(aba: Aba) {
        pedidos.cancelar { it.aba === aba }
        sairDaTelaCheia(aba)
        abas.remove(aba.id)
        aba.destruir()
        if (aba.anonima && abas.values.none { it.anonima }) Perfis.encerrarAnonimo()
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
        aba: Aba,
        parametros: WebChromeClient.FileChooserParams,
        resposta: ValueCallback<Array<Uri>>,
    ) {
        if (aba !== ativa) return resposta.onReceiveValue(null)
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

    private fun entregarArquivos(codigo: Int, dados: Intent?) {
        val resposta = respostaArquivo ?: return
        respostaArquivo = null
        val achados = ArrayList<Uri>()
        if (codigo == Activity.RESULT_OK && dados != null) {
            dados.clipData?.let { c -> (0 until c.itemCount).mapNotNullTo(achados) { c.getItemAt(it).uri } }
            if (achados.isEmpty()) dados.data?.let { achados.add(it) }
        }
        val seguros = achados.filter { recebidos.seguro(it) }
        resposta.onReceiveValue(if (seguros.isEmpty()) null else seguros.toTypedArray())
        avisar("arquivo", JSObject().put("quantos", seguros.size) as JSObject)
    }

    override fun telaCheia(aba: Aba, vista: View, resposta: WebChromeClient.CustomViewCallback) {
        if (aba !== ativa || cheia != null) {
            // Só depois desta chamada: o motor ainda está no meio da entrada em tela cheia.
            vista.post { resposta.onCustomViewHidden() }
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
        mostrarBarra()
    }

    private fun avisarTelaCheia(ligada: Boolean, dominio: String) = avisar("telaCheia", JSObject().apply {
        put("ligada", ligada)
        put("dominio", dominio)
    })

    /** Claro ou escuro, o relógio precisa aparecer. */
    private fun pintarBarras() {
        val escura = barraEscura ?: return
        val janela = atividade.window
        WindowCompat.getInsetsController(janela, janela.decorView).run {
            isAppearanceLightStatusBars = !escura
            isAppearanceLightNavigationBars = !escura
        }
        // Até o Android 9, a de baixo tem um véu na cor do tema, que esconderia os botões.
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT < 29) janela.navigationBarColor = Color.TRANSPARENT
    }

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

    private companion object {
        /** Maior que os 5 segundos em que o motor ainda considera a pessoa presente. */
        const val DESCANSO_MS = 6_000L
        const val ICONE = 64

        /** Quanto a página anda antes de a barra sumir ou voltar, em pontos da tela. */
        const val FOLGA = 16

        val TIPOS_HTML = arrayOf(
            "text/html", "application/xhtml+xml", "application/zip", "application/x-zip-compressed",
        )
        val TIPOS_SOM = arrayOf("audio/mpeg", "audio/mp3")
    }
}
