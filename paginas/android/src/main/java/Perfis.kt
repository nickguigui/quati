package dev.paginas

import android.webkit.CookieManager
import android.webkit.ServiceWorkerClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewFeature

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

    val separado: Boolean
        get() = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)

    /** Nome do perfil para uma aba nova, ou `null` em motor antigo. */
    fun para(anonima: Boolean): String? {
        if (!separado) return null
        val nome = when {
            !anonima -> SITES
            else -> anonimo ?: (ANONIMO + System.currentTimeMillis()).also { anonimo = it }
        }
        if (prontos.add(nome)) preparar(ProfileStore.getInstance().getOrCreateProfile(nome))
        return nome
    }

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

    /** Só ao abrir o app, antes de qualquer aba: depois disso, o Android recusa. */
    fun limparSobras() {
        if (!separado) return
        val loja = ProfileStore.getInstance()
        loja.allProfileNames.filter { it.startsWith(ANONIMO) && it != anonimo }.forEach {
            try {
                loja.deleteProfile(it)
            } catch (_: IllegalStateException) {
                // Usado neste processo. Sai na próxima abertura.
            }
        }
    }
}
