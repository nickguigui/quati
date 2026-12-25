package app.prova.fase1

import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Tela refeita pelo Android: o arquivo do "Abrir com" já foi entregue da primeira vez.
    if (savedInstanceState != null) intent.data = null
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }
}
