package dev.paginas

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.Log
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner

/**
 * Abre o app de novo quando o processo que desenha a interface morre.
 *
 * Em motores antigos, sem perfis separados, os sites dividem esse processo com a interface: um site
 * que quebra leva os dois. Em qualquer motor, o Android também pode fechá-lo por falta de memória.
 * A interface não volta sozinha, e sem resposta o Android fecha o app sem dizer nada.
 *
 * A marca fica em um arquivo do app, e não no pedido de abertura, que outro app poderia forjar.
 */
object Reabertura {
    private const val MARCA = "reabriu"
    private const val VEZES = "vezes"
    private var lida: Boolean? = null

    /** Sempre `true`: diz ao Android que a queda foi tratada. */
    @JvmStatic
    fun interfaceCaiu(web: WebView): Boolean {
        Log.e("Paginas", "INTERFACE CAIU")
        val contexto = web.context
        // Só depois desta chamada, porque as abas do mesmo processo ainda vão receber o aviso delas.
        Handler(Looper.getMainLooper()).post { reabrir(contexto) }
        return true
    }

    /** O app está aberto por causa de uma queda. Vale até ele fechar. */
    fun reabriu(contexto: Context): Boolean = lida ?: guardadas(contexto).run {
        getBoolean(MARCA, false).also {
            lida = it
            edit().remove(MARCA).apply()
        }
    }

    private fun guardadas(contexto: Context): SharedPreferences =
        contexto.getSharedPreferences("paginas-reabertura", Context.MODE_PRIVATE)

    private fun reabrir(contexto: Context) {
        val naFrente = (contexto as? LifecycleOwner)?.lifecycle?.currentState
            ?.isAtLeast(Lifecycle.State.STARTED) == true
        val agora = System.currentTimeMillis()
        val vezes = guardadas(contexto).getString(VEZES, "").orEmpty().split(',').mapNotNull { it.toLongOrNull() }
        val reabre = contexto is Activity && naFrente && podeReabrir(vezes, agora)
        // A marca fica mesmo sem reabrir: quando a pessoa voltar, a página que caiu não abre sozinha.
        val edicao = guardadas(contexto).edit().putBoolean(MARCA, true)
        if (reabre) edicao.putString(VEZES, (vezes + agora).takeLast(MAXIMO).joinToString(","))
        // Já no disco, porque o processo acaba na linha de baixo.
        edicao.commit()
        if (reabre) contexto.startActivity(Intent.makeRestartActivityTask((contexto as Activity).componentName))
        // Em segundo plano, só fecha. O app abre do começo quando a pessoa voltar.
        Process.killProcess(Process.myPid())
    }
}

private const val MAXIMO = 3

/** Freio contra quebrar e reabrir sem fim: nem logo em seguida, nem mais de três vezes em dez minutos. */
fun podeReabrir(vezes: List<Long>, agora: Long): Boolean {
    val recentes = vezes.filter { agora - it in 0..600_000 }
    return recentes.size < MAXIMO && recentes.none { agora - it < 10_000 }
}
