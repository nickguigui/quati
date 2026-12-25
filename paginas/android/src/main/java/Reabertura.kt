package dev.paginas

import android.app.Activity
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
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
 */
object Reabertura {
    private const val MARCA = "dev.paginas.reabriu"
    private const val MINIMO_MS = 10_000L

    /** Sempre `true`: diz ao Android que a queda foi tratada. */
    @JvmStatic
    fun interfaceCaiu(web: WebView): Boolean {
        Log.e("Paginas", "INTERFACE CAIU")
        val atividade = web.context as? Activity
        // Só depois desta chamada, porque as abas do mesmo processo ainda vão receber o aviso delas.
        Handler(Looper.getMainLooper()).post { reabrir(atividade) }
        return true
    }

    fun reabriu(atividade: Activity) = atividade.intent.getBooleanExtra(MARCA, false)

    private fun reabrir(atividade: Activity?) {
        val naFrente = (atividade as? LifecycleOwner)?.lifecycle?.currentState
            ?.isAtLeast(Lifecycle.State.STARTED) == true
        // Se quebrar de novo logo depois de reabrir, para aqui, senão nunca pararia.
        val repetiu = atividade != null && reabriu(atividade) &&
            SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime() < MINIMO_MS
        if (atividade != null && naFrente && !repetiu) {
            atividade.startActivity(
                Intent.makeRestartActivityTask(atividade.componentName).putExtra(MARCA, true)
            )
        }
        // Em segundo plano, só fecha. O app abre do começo quando a pessoa voltar.
        Process.killProcess(Process.myPid())
    }
}
