// Traz as ondas do próprio app, sem cópia: junta `sons/conjuntos.ts` e o que ele usa em um módulo só.
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const interfaceDoApp = fileURLToPath(new URL('../../interface/', import.meta.url))
const { rolldown } = await import(pathToFileURL(createRequire(interfaceDoApp).resolve('rolldown')).href)
const { output } = await (await rolldown({ input: interfaceDoApp + 'src/sons/conjuntos.ts' })).generate({ format: 'esm' })

export const { CONJUNTOS, TIPOS, ondaDe } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'))
export const TAXA = 48_000
export const ESTILOS = Object.keys(CONJUNTOS)
