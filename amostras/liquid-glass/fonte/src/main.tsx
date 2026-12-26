// As preferências vêm primeiro: trocam a resposta sobre movimento antes de o vidro perguntar.
import './preferencias'
import './estilo.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { reger } from './regente'

createRoot(document.getElementById('raiz')!).render(<App />)
void reger()
