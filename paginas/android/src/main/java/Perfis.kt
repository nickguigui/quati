package dev.paginas

import android.content.Context
import android.util.Log
import android.webkit.CookieManager
import android.webkit.ServiceWorkerClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import androidx.core.content.edit
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewFeature
import java.io.File

/**
 * Onde ficam cookies e dados dos sites: um perfil para as abas comuns, longe da interface, e outro
 * para as anônimas. Motor antigo não tem perfis, e aí tudo cai no mesmo lugar.
 */
object Perfis {
    private const val SITES = "sites"
    private const val ANONIMO = "anonima-"

    /** Muda a cada vez que a primeira aba anônima abre, então nada de uma vez chega na outra. */
    private var anonimo: String? = null
    private val prontos = HashSet<String>()

    private lateinit var app: Context
    private val notas by lazy { app.getSharedPreferences("paginas-perfis", Context.MODE_PRIVATE) }

    /** Os sites comuns ficaram com a primeira pasta. Só assim dá para saber quais são de aba anônima. */
    private const val SITES_NA_PRIMEIRA = "sitesNaPrimeira"
    private const val HOUVE_ANONIMA = "houveAnonima"

    val separado: Boolean
        get() = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

    /** Nome do perfil para uma aba nova, ou `null` em motor antigo. */
    fun para(anonima: Boolean): String? {
        if (!separado) return null
        // Os sites comuns sempre antes: a primeira pasta tem de ser a deles.
        if (anonima) para(false)
        val nome = when {
            !anonima -> SITES
            else -> anonimo ?: (ANONIMO + System.currentTimeMillis()).also { anonimo = it }
        }
        if (prontos.add(nome)) {
            val loja = ProfileStore.getInstance()
            if (anonima) {
                anotar(HOUVE_ANONIMA)
            } else if (pastas().isEmpty() && loja.allProfileNames.all { it == Profile.DEFAULT_PROFILE_NAME }) {
                anotar(SITES_NA_PRIMEIRA)
            }
            preparar(loja.getOrCreateProfile(nome))
        }
        return nome
    }

    /** Grava já: o app pode ser fechado à força logo depois. */
    private fun anotar(nota: String) {
        notas.edit(commit = true) { putBoolean(nota, true) }
    }

    /** As pastas de perfil, dos dados e do cache. */
    private fun pastas(): List<File> = listOf(File(app.dataDir, "app_webview"), File(app.cacheDir, "WebView"))
        .flatMap { it.listFiles().orEmpty().toList() }.filter { numeroDaPasta(it.name) != null }

    fun cookies(anonima: Boolean): CookieManager =
        para(anonima)?.let { ProfileStore.getInstance().getProfile(it) }?.cookieManager ?: CookieManager.getInstance()

    /** Pedidos de service worker não passam pela aba, então não dá para saber quem é o dono. */
    private fun preparar(perfil: Profile) = perfil.serviceWorkerController.run {
        serviceWorkerWebSettings.allowContentAccess = false
        serviceWorkerWebSettings.allowFileAccess = false
        setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(r: WebResourceRequest): WebResourceResponse? =
                if (r.url.host.orEmpty().lowercase().trimEnd('.').endsWith(Local.FINAL)) Local.nada() else null
        })
    }

    /** Apaga cookies e dados de todos os sites, com ou sem abas abertas. */
    fun limpar(fim: () -> Unit) {
        if (!separado) return apagar(WebStorage.getInstance(), CookieManager.getInstance(), fim)
        // Sem o perfil, nenhum site foi aberto ainda, e não há o que apagar.
        val perfis = listOfNotNull(SITES, anonimo).mapNotNull { ProfileStore.getInstance().getProfile(it) }
        var faltam = perfis.size
        if (faltam == 0) return fim()
        perfis.forEach { p -> apagar(p.webStorage, p.cookieManager) { if (--faltam == 0) fim() } }
    }

    private fun apagar(dados: WebStorage, cookies: CookieManager, fim: () -> Unit) {
        dados.deleteAllData()
        cookies.removeAllCookies {
            // Grava já no disco. Se o app fechasse antes disso, os cookies voltariam.
            cookies.flush()
            // Também leva o cache da rede e os service workers.
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)) {
                WebStorageCompat.deleteBrowsingData(dados) { fim() }
            } else {
                fim()
            }
        }
    }

    /**
     * A última aba anônima fechou. O Android não apaga um perfil que já foi usado neste processo,
     * então os dados saem agora e a pasta vazia sai em [limparSobras], na próxima abertura.
     */
    fun encerrarAnonimo() {
        val perfil = ProfileStore.getInstance().getProfile(anonimo ?: return) ?: return
        anonimo = null
        perfil.geolocationPermissions.clearAll()
        apagar(perfil.webStorage, perfil.cookieManager) {}
    }

    /**
     * Só ao abrir o app, antes de qualquer aba: depois disso, o Android recusa.
     *
     * O motor demora a anotar um perfil novo. Se o app for fechado à força antes, ele esquece que o
     * perfil existiu, mas a pasta fica, e o próximo perfil ganharia o mesmo número e os dados de lá.
     * Por isso as pastas também são conferidas.
     */
    fun limparSobras(contexto: Context) {
        app = contexto.applicationContext
        if (!separado || prontos.isNotEmpty()) return
        val loja = ProfileStore.getInstance()
        val nomes = loja.allProfileNames.filter { it.startsWith(ANONIMO) }
        nomes.forEach {
            try {
                loja.deleteProfile(it)
            } catch (e: IllegalStateException) {
                Log.w("Paginas", "perfil anônimo não saiu", e)
            }
        }
        if (!notas.getBoolean(HOUVE_ANONIMA, false)) return
        val sobras = if (notas.getBoolean(SITES_NA_PRIMEIRA, false)) {
            pastas().filter { numeroDaPasta(it.name)!! > 1 }
        } else {
            emptyList()
        }
        if (sobras.count { !it.deleteRecursively() } == 0) notas.edit { remove(HOUVE_ANONIMA) }
        Log.i("Paginas", "anônima: ${nomes.size} perfis no motor, ${sobras.size} pastas esquecidas")
    }
}

/** O motor chama as pastas de "Profile 1", "Profile 2"... `null` para todo o resto. */
fun numeroDaPasta(nome: String): Int? = nome.removePrefix("Profile ").takeIf { it != nome }?.toIntOrNull()
