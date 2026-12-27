// Grava os sons em WAV, para ouvir fora do app, com o volume em 100.
// Uso: node ferramentas/sons/gravar.mjs <pasta>
// Sai um arquivo por som, e um por estilo com os seis em fila, na ordem de TIPOS.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ESTILOS, ondaDe, TAXA, TIPOS } from './ondas.mjs'

const pasta = process.argv[2]
if (!pasta) throw new Error('Diga a pasta: node ferramentas/sons/gravar.mjs <pasta>')
mkdirSync(pasta, { recursive: true })

function wav(onda) {
  const b = Buffer.alloc(44 + onda.length * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + onda.length * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20) // sem compressão
  b.writeUInt16LE(1, 22) // um canal
  b.writeUInt32LE(TAXA, 24)
  b.writeUInt32LE(TAXA * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(onda.length * 2, 40)
  onda.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x)) * 32767), 44 + i * 2))
  return b
}

for (const estilo of ESTILOS) {
  const fila = new Float32Array(TIPOS.length * TAXA)
  TIPOS.forEach((tipo, i) => {
    const onda = ondaDe(estilo, tipo)
    writeFileSync(join(pasta, `${estilo}-${tipo}.wav`), wav(onda))
    fila.set(onda, i * TAXA)
  })
  writeFileSync(join(pasta, `${estilo}.wav`), wav(fila))
}
console.log(`${ESTILOS.length * (TIPOS.length + 1)} arquivos em ${pasta}`)
