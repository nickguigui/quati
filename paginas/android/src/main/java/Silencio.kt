package dev.paginas

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import androidx.core.content.ContextCompat

/**
 * O modo do aparelho. No silencioso e no só vibrando, os sons do app não tocam. A escuta só existe com os
 * efeitos sonoros ligados e o app na tela.
 */
class Silencio(private val app: Context, private val mudou: (Boolean) -> Unit) {
    private val audio = app.getSystemService(AudioManager::class.java)

    /** O que a interface sabe, desde que a escuta foi pedida. */
    private var dito: Boolean? = null
    private var pedida = false
    private var naTela = true
    private var ouvindo = false

    private val ouvinte = object : BroadcastReceiver() {
        override fun onReceive(contexto: Context, aviso: Intent) = conferir()
    }

    val ligado: Boolean
        get() = audio.ringerMode != AudioManager.RINGER_MODE_NORMAL

    fun ouvir(sim: Boolean) {
        if (!sim) dito = null
        pedida = sim
        acertar()
    }

    fun naTela(sim: Boolean) {
        naTela = sim
        acertar()
    }

    private fun acertar() {
        val precisa = pedida && naTela
        if (precisa == ouvindo) return
        ouvindo = precisa
        if (!precisa) return app.unregisterReceiver(ouvinte)
        val filtro = IntentFilter(AudioManager.RINGER_MODE_CHANGED_ACTION)
        ContextCompat.registerReceiver(app, ouvinte, filtro, ContextCompat.RECEIVER_NOT_EXPORTED)
        // Pode ter mudado enquanto ninguém ouvia.
        conferir()
    }

    private fun conferir() {
        val agora = ligado
        if (agora == dito) return
        dito = agora
        mudou(agora)
    }
}
