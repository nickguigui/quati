package app.prova.fase1

import android.content.res.Configuration
import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Tela refeita pelo Android: o arquivo do "Abrir com" já foi entregue da primeira vez.
    if (savedInstanceState != null) intent.data = null
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    // O tema trocou com o app aberto, e o relógio precisa trocar de cor. Antes do `super`, porque é
    // dentro dele que a interface corrige, se a cor dela for outra.
    enableEdgeToEdge()
    super.onConfigurationChanged(newConfig)
  }
}
