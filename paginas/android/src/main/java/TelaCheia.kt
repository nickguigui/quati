package dev.paginas

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.webkit.WebChromeClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * O que um site desenha em tela cheia, com um aviso do navegador por cima.
 *
 * Sem o aviso, o site poderia desenhar uma barra de endereço falsa e se passar por outro.
 */
@SuppressLint("ViewConstructor")
class TelaCheia(
    val dona: Aba,
    vista: View,
    private val resposta: WebChromeClient.CustomViewCallback,
) : FrameLayout(vista.context) {
    val dominio = dona.dominio
    private val aviso = Aviso(context, dominio)

    init {
        setBackgroundColor(Color.BLACK)
        addView(vista, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(
            aviso,
            LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL),
        )
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        posicionar()
    }

    /**
     * Afasta o aviso da câmera e das barras do sistema, mesmo escondidas, porque um gesto as traz
     * de volta. O [Palco] é quem avisa das mudanças: até o Android 10, ele consome as margens e
     * elas não chegam aqui.
     */
    fun posicionar() {
        val m = ViewCompat.getRootWindowInsets(this)?.getInsetsIgnoringVisibility(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        ) ?: Insets.NONE
        val folga = context.dp(12)
        val p = aviso.layoutParams as LayoutParams
        p.setMargins(m.left + folga, m.top + folga, m.right + folga, m.bottom + folga)
        aviso.layoutParams = p
    }

    fun soltar() {
        removeAllViews()
        resposta.onCustomViewHidden()
    }
}

@SuppressLint("ViewConstructor")
private class Aviso(context: Context, dominio: String) : LinearLayout(context) {
    private val sumir = Runnable { visibility = GONE }

    init {
        id = R.id.paginas_aviso
        orientation = VERTICAL
        setPadding(context.dp(16), context.dp(12), context.dp(16), context.dp(12))
        // A borda separa o aviso de um vídeo também preto.
        background = GradientDrawable().apply {
            setColor(Color.BLACK)
            setStroke(context.dp(2), Color.WHITE)
            cornerRadius = context.dp(12).toFloat()
        }
        val titulo = when {
            // O endereço de um arquivo local é um número sorteado, que não diz nada à pessoa.
            dominio.endsWith(Local.FINAL) -> context.getString(R.string.paginas_arquivo)
            else -> dominio.ifEmpty { context.getString(R.string.paginas_sem_endereco) }
        }
        val frase = context.getString(R.string.paginas_tela_cheia)
        addView(texto(titulo, 18f).apply {
            typeface = Typeface.DEFAULT_BOLD
            // O fim do domínio diz de quem é o site, então o corte é no começo. O Android só
            // corta no começo com `isSingleLine`; `maxLines = 1` não basta.
            isSingleLine = true
            ellipsize = TextUtils.TruncateAt.START
        })
        addView(texto(frase, 16f))
        // Faz o leitor de tela falar assim que o aviso aparece.
        ViewCompat.setAccessibilityPaneTitle(this, "$titulo. $frase")
    }

    private fun texto(conteudo: String, tamanho: Float) = TextView(context).apply {
        text = conteudo
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, tamanho)
    }

    /** O tempo só corre com o app em primeiro plano. Algo por cima esconderia o aviso. */
    override fun onWindowFocusChanged(temFoco: Boolean) {
        super.onWindowFocusChanged(temFoco)
        contar(temFoco)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        contar(hasWindowFocus())
    }

    override fun onDetachedFromWindow() {
        contar(false)
        super.onDetachedFromWindow()
    }

    private fun contar(sim: Boolean) {
        removeCallbacks(sumir)
        if (sim) postDelayed(sumir, tempo())
    }

    /** Quem pediu mais tempo nas configurações de acessibilidade do Android recebe mais tempo. */
    private fun tempo(): Long {
        if (Build.VERSION.SDK_INT < 29) return TEMPO.toLong()
        return context.getSystemService(AccessibilityManager::class.java)
            .getRecommendedTimeoutMillis(TEMPO, AccessibilityManager.FLAG_CONTENT_TEXT).toLong()
    }

    /** O toque para aqui e não faz nada. O site não pode pôr um botão embaixo do aviso. */
    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent) = true

    private companion object {
        const val TEMPO = 4000
    }
}

private fun Context.dp(n: Int) = (n * resources.displayMetrics.density).toInt()
