package dev.paginas

import kotlin.math.abs
import kotlin.math.sign

/** A página anda para baixo ou para cima, na tela da pessoa. */
const val DESCE = 1
const val SOBE = -1

/**
 * O que a pessoa faz para rolar: arrasta o dedo, gira a roda ou aperta uma tecla. O site não passa por
 * aqui, e é isto que o impede de esconder a barra com um script e desenhar uma falsa no lugar.
 *
 * `passo`: quanto o dedo precisa andar. Um toque que treme não é um gesto.
 */
class Gesto(private val passo: Float) {
    private var ponto = 0f
    private var sentido = 0

    /** Depois desta hora, o que se mexer não foi a pessoa. */
    private var ate = 0L

    /** Fim do embalo, se o dedo já soltou. */
    private var fim = 0L

    fun tocou(y: Float) {
        ponto = y
        esquecer()
    }

    fun esquecer() {
        sentido = 0
        ate = 0
        fim = 0
    }

    /**
     * O dedo que sobe leva a página para baixo. Parado, ele não rola nada. Devolve se a pessoa puxou para
     * voltar, tenha a página rolado ou não.
     */
    fun arrastou(y: Float, agora: Long): Boolean {
        val andou = ponto - y
        if (andou * sentido <= 0 && abs(andou) <= passo) return false
        sentido = andou.sign.toInt()
        ponto = y
        ate = agora + PAUSA
        return sentido == SOBE
    }

    fun soltou(agora: Long) {
        if (sentido == 0) return
        ate = agora + PAUSA
        fim = agora + EMBALO
    }

    /** Uma volta da roda ou uma tecla de rolar. */
    fun impulso(para: Int, agora: Long) {
        sentido = para
        ate = agora + ANIMACAO
        fim = 0
    }

    /** O embalo vale enquanto a página não parar. */
    fun moveu(andou: Int, agora: Long): Boolean {
        if (andou.sign * sentido <= 0 || agora > ate) return false
        if (agora < fim) ate = minOf(agora + PAUSA, fim)
        return true
    }

    private companion object {
        const val PAUSA = 250L
        const val EMBALO = 4_000L
        const val ANIMACAO = 500L
    }
}

/**
 * O ponto da aba no histórico. Uma página que entra em outro, mesmo sem carregar nada, precisa mostrar onde
 * está. Trocar o endereço do mesmo ponto, como fazem as páginas sem fim enquanto rolam, não conta.
 */
class Ponto {
    private var onde = -1
    private var total = 0

    fun mudou(novo: Int, quantos: Int): Boolean {
        val igual = novo == onde && quantos == total
        onde = novo
        total = quantos
        // Cheio, o histórico perde o mais velho a cada ponto novo, e os números não mudam mais.
        return !igual || quantos >= CHEIO
    }

    private companion object {
        const val CHEIO = 50
    }
}

/**
 * Quando a barra deve sumir e voltar. Fala só quando o sentido muda, e depois de uma folga: nunca a cada
 * quadro. Uma só para o app inteiro, porque só a aba da frente rola.
 */
class Sentido(private val folga: Int) {
    private var dito: String? = null
    private var y = 0
    private var andado = 0
    private var cima = 0
    private var baixo = 0

    /** Quanto a página ficou mais alta na tela porque a barra de cima sumiu. */
    private var sumida = 0

    val escondeu: Boolean
        get() = dito == BAIXO

    /**
     * A interface está sem barra, diga `dito` o que disser. Um aviso de sumir pode cruzar com o pedido de
     * altura da barra que voltava: aí `layout` esquece que ela sumiu, e ninguém mais a traria.
     */
    private val semBarra: Boolean
        get() = escondeu || cima + baixo == 0

    /** Outra página, outra aba ou a barra de volta. Recomeça de onde a página está. */
    fun esquecer(onde: Int) {
        dito = null
        andado = 0
        sumida = 0
        y = onde
    }

    /**
     * A barra precisa voltar, mesmo sem a página ter rolado. Quem depende só da rolagem fica nas mãos do
     * site: ele poria uma lista que rola por dentro no lugar da página, com uma barra falsa no alto.
     */
    fun mostrar(): String? {
        andado = 0
        return if (semBarra) dizer(CIMA) else null
    }

    /**
     * `resto`: quanto ainda há para descer. `dela`: se foi a pessoa que rolou. `podeSumir`: falso com o
     * leitor de tela. Devolve o que contar à interface, se houver.
     */
    fun andou(novo: Int, resto: Int, dela: Boolean, podeSumir: Boolean): String? {
        val passo = novo - y
        y = novo
        // Chegar ao topo só traz a barra de volta: vale para qualquer um, até para um script.
        if (novo <= 0) {
            andado = 0
            return dizer(TOPO)
        }
        // Sem a barra, a página cresce, e quem estava no fim é puxado para cima. Ninguém subiu.
        val puxada = passo < 0 && resto <= 0
        if (!dela || puxada || passo == 0) return null
        if (passo.sign != andado.sign) andado = 0
        andado += passo
        if (abs(andado) < folga) return null
        if (andado < 0) return if (semBarra) dizer(CIMA) else null
        // Perto do topo ou do fim não daria para tirar a barra sem o texto pular.
        val cabe = novo >= cima + folga && resto >= baixo
        return if (podeSumir && cabe) dizer(BAIXO) else null
    }

    private fun dizer(novo: String): String? = if (novo == dito) null else novo.also { dito = it }

    /**
     * As barras mudaram de altura. Devolve quanto a página precisa rolar para o texto ficar parado na
     * tela enquanto a área dela se mexe. A posição nova já fica contada: não é sentido.
     */
    fun layout(novaCima: Int, novoBaixo: Int, onde: Int): Int {
        val cresceu = novaCima - cima
        val voltaram = novaCima + novoBaixo > cima + baixo
        val ajuste = when {
            cresceu < 0 && escondeu -> {
                sumida -= cresceu
                // Um ponto de sobra: do topo exato, não haveria como subir para trazer a barra.
                -minOf(-cresceu, onde - 1).coerceAtLeast(0)
            }
            // No topo, a página desce junto com a barra.
            cresceu > 0 && sumida > 0 && onde > 0 -> cresceu
            else -> 0
        }
        cima = novaCima
        baixo = novoBaixo
        if (voltaram) esquecer(onde)
        andado = 0
        y = onde + ajuste
        return ajuste
    }

    companion object {
        const val BAIXO = "baixo"
        const val CIMA = "cima"
        const val TOPO = "topo"
    }
}
