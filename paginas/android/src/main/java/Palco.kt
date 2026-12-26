package dev.paginas

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Canvas
import android.graphics.Path
import android.graphics.RectF
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** Como a interface, que é transparente, fica por cima dos sites. */
enum class Camada {
    /** A interface cobre a tela toda. É o desenho mais simples, e o que mais mistura pixels. */
    CHEIA,

    /** Mesmo tamanho, mas só as áreas da interface são desenhadas. */
    RECORTADA,

    /** O WebView da interface tem só o tamanho da barra. Não serve para a barra dividida. */
    BARRA,
}

/**
 * Segura os sites atrás e a interface na frente, e decide de quem é cada toque.
 *
 * Os sites ficam em [sites]. A interface é o WebView do Tauri, que veio da tela original.
 */
@SuppressLint("ViewConstructor")
class Palco(atividade: Activity, private val tela: View, private val aoMudarMargens: () -> Unit) :
    FrameLayout(atividade) {

    val sites = FrameLayout(atividade)

    /** Barras do sistema, recorte da câmera e área de gestos. */
    var sistema: Insets = Insets.NONE
        private set

    /** Altura do teclado, ou zero. */
    var teclado = 0
        private set

    /** Quantas vezes a pessoa começou um toque ou uma tecla na página. Os freios contam por aqui. */
    var toques = 0
        private set

    /** Quando a pessoa mexeu na tela pela última vez, nos sites ou na interface. */
    var ultimoToque = 0L
        private set

    private var barraCima = 0
    private var barraBaixo = 0
    private var camada = Camada.CHEIA
    private var areas: List<RectF> = emptyList()
    private val recorte = Path()
    private var dono: View? = null
    private var explorado: View? = null

    init {
        addView(sites, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        addView(tela, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        ViewCompat.setOnApplyWindowInsetsListener(this) { _, novas ->
            sistema = novas.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            teclado = novas.getInsets(WindowInsetsCompat.Type.ime()).bottom
            reposicionar()
            aoMudarMargens()
            // Os WebViews não recebem as margens: quem posiciona é o Palco. Senão, o
            // WebView encolheria de novo por causa do teclado.
            WindowInsetsCompat.CONSUMED
        }
    }

    fun layout(cima: Int, baixo: Int) {
        barraCima = cima
        barraBaixo = baixo
        reposicionar()
    }

    fun areas(nova: Camada, retangulos: List<RectF>) {
        camada = nova
        areas = retangulos
        recorte.reset()
        retangulos.forEach { recorte.addRect(it, Path.Direction.CW) }
        reposicionar()
        invalidate()
    }

    private fun reposicionar() {
        val cima = sistema.top + barraCima
        val baixo = maxOf(sistema.bottom, teclado) + barraBaixo
        mudar(sites, LayoutParams.MATCH_PARENT, Gravity.TOP, cima, baixo, sistema.left, sistema.right)

        val soCima = barraBaixo == 0
        val soBaixo = barraCima == 0
        if (camada == Camada.BARRA && soCima != soBaixo) {
            val altura = if (soCima) cima else baixo
            mudar(tela, altura, if (soCima) Gravity.TOP else Gravity.BOTTOM, 0, 0, 0, 0)
        } else {
            mudar(tela, LayoutParams.MATCH_PARENT, Gravity.TOP, 0, 0, 0, 0)
        }
    }

    private fun mudar(v: View, altura: Int, lado: Int, cima: Int, baixo: Int, esq: Int, dir: Int) {
        val p = v.layoutParams as LayoutParams
        val igual = p.height == altura && p.gravity == lado && p.topMargin == cima &&
            p.bottomMargin == baixo && p.leftMargin == esq && p.rightMargin == dir
        if (igual) return
        p.height = altura
        p.gravity = lado
        p.setMargins(esq, cima, dir, baixo)
        v.layoutParams = p
    }

    private val telaReduzida: Boolean
        get() = tela.height in 1 until height

    private fun daInterface(x: Float, y: Float): Boolean =
        if (telaReduzida) y >= tela.top && y < tela.bottom
        else areas.any { it.contains(x, y) }

    /** O gesto inteiro fica com quem recebeu o primeiro toque. */
    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        ultimoToque = e.eventTime
        if (e.actionMasked == MotionEvent.ACTION_DOWN) {
            dono = if (daInterface(e.x, e.y)) tela else sites
            if (dono === sites) toques++
        }
        val alvo = dono ?: return false
        val tratou = entregar(e, alvo) { v, ev -> v.dispatchTouchEvent(ev) }
        if (e.actionMasked == MotionEvent.ACTION_UP || e.actionMasked == MotionEvent.ACTION_CANCEL) {
            dono = null
        }
        return tratou
    }

    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0 && sites.hasFocus()) toques++
        return super.dispatchKeyEvent(e)
    }

    /**
     * O leitor de tela explora com eventos de "passar por cima", que seguem a mesma divisão.
     * Ao cruzar a fronteira, quem perde o dedo recebe a saída e quem ganha recebe a entrada.
     */
    override fun dispatchHoverEvent(e: MotionEvent): Boolean {
        val alvo = if (daInterface(e.x, e.y)) tela else sites
        val anterior = explorado
        val saindo = e.actionMasked == MotionEvent.ACTION_HOVER_EXIT
        if (anterior != null && anterior !== alvo) passar(e, anterior, MotionEvent.ACTION_HOVER_EXIT)
        val entrou = anterior !== alvo && !saindo
        explorado = if (saindo) null else alvo
        return passar(e, alvo, if (entrou) MotionEvent.ACTION_HOVER_ENTER else e.action)
    }

    /** `dispatchGenericMotionEvent` repassa ao `dispatchHoverEvent` do filho, que é protegido. */
    private fun passar(e: MotionEvent, alvo: View, acao: Int): Boolean =
        entregar(e, alvo) { v, ev ->
            ev.action = acao
            v.dispatchGenericMotionEvent(ev)
        }

    /** Rolagem de mouse. */
    override fun dispatchGenericMotionEvent(e: MotionEvent): Boolean {
        if (e.actionMasked != MotionEvent.ACTION_SCROLL) return super.dispatchGenericMotionEvent(e)
        val alvo = if (daInterface(e.x, e.y)) tela else sites
        return entregar(e, alvo) { v, ev -> v.dispatchGenericMotionEvent(ev) }
    }

    private inline fun entregar(
        e: MotionEvent,
        alvo: View,
        como: (View, MotionEvent) -> Boolean,
    ): Boolean {
        val copia = MotionEvent.obtain(e)
        copia.offsetLocation(-alvo.left.toFloat(), -alvo.top.toFloat())
        try {
            return como(alvo, copia)
        } finally {
            copia.recycle()
        }
    }

    override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
        if (child !== tela || camada != Camada.RECORTADA) {
            return super.drawChild(canvas, child, drawingTime)
        }
        val antes = canvas.save()
        canvas.clipPath(recorte)
        val r = super.drawChild(canvas, child, drawingTime)
        canvas.restoreToCount(antes)
        return r
    }
}
