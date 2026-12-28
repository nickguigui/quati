package dev.paginas

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Debug
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.FrameMetrics
import android.view.Window
import app.tauri.plugin.JSObject

/** Mede quadros e memória. Só existe enquanto está medindo. */
class Medidor(private val atividade: Activity) {
    private var fio: HandlerThread? = null
    private var ouvinte: Window.OnFrameMetricsAvailableListener? = null
    private val duracoes = ArrayList<Long>()
    private var atrasados = 0
    private var perdidos = 0
    private var inicio = 0L

    fun iniciar() {
        parar()
        val prazoPadrao = (1_000_000_000L / hertz()).toLong()
        val novo = HandlerThread("medidor").also { it.start() }
        val o = Window.OnFrameMetricsAvailableListener { _, m, semRegistro ->
            val total = m.getMetric(FrameMetrics.TOTAL_DURATION)
            val prazo =
                if (Build.VERSION.SDK_INT >= 31) m.getMetric(FrameMetrics.DEADLINE) else prazoPadrao
            synchronized(duracoes) {
                duracoes.add(total)
                if (total > prazo) atrasados++
                perdidos += semRegistro
            }
        }
        synchronized(duracoes) {
            duracoes.clear()
            atrasados = 0
            perdidos = 0
        }
        atividade.window.addOnFrameMetricsAvailableListener(o, Handler(novo.looper))
        inicio = SystemClock.elapsedRealtime()
        fio = novo
        ouvinte = o
    }

    fun parar(): JSObject? {
        val o = ouvinte ?: return null
        val segundos = (SystemClock.elapsedRealtime() - inicio) / 1000.0
        atividade.window.removeOnFrameMetricsAvailableListener(o)
        fio?.quitSafely()
        ouvinte = null
        fio = null
        synchronized(duracoes) {
            val ordem = duracoes.sorted()
            fun ponto(p: Double) =
                if (ordem.isEmpty()) 0.0 else ordem[((ordem.size - 1) * p).toInt()] / 1_000_000.0
            val quadros = ordem.size + perdidos
            return JSObject().apply {
                put("segundos", segundos)
                put("quadros", quadros)
                put("porSegundo", quadros / segundos)
                put("mediana", ponto(0.5))
                put("p95", ponto(0.95))
                put("atrasados", if (ordem.isEmpty()) 0.0 else 100.0 * atrasados / ordem.size)
                put("hertz", hertz().toDouble())
            }
        }
    }

    fun memoria(abas: Int): JSObject {
        val app = Debug.MemoryInfo().also { Debug.getMemoryInfo(it) }
        val gerente = atividade.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val aparelho = ActivityManager.MemoryInfo().also { gerente.getMemoryInfo(it) }
        return JSObject().apply {
            put("abas", abas)
            // Só o processo do app. O processo que desenha as páginas é do sistema, e o
            // Android não deixa o app medi-lo.
            put("appMB", app.totalPss / 1024)
            put("livreMB", aparelho.availMem / 1_048_576)
            put("totalMB", aparelho.totalMem / 1_048_576)
        }
    }

    fun hertz(): Float {
        @Suppress("DEPRECATION")
        val tela = if (Build.VERSION.SDK_INT >= 30) atividade.display else atividade.windowManager.defaultDisplay
        return tela?.refreshRate?.takeIf { it > 1f } ?: 60f
    }
}
