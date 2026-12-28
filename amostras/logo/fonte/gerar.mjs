// Junta tudo em ../index.html, um arquivo só. Usa o empacotador e a fonte que já estão em interface/.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const aqui = new URL('.', import.meta.url).pathname
const { build } = await import(createRequire(`${aqui}../../../interface/package.json`).resolve('rolldown'))
const { output } = await build({ input: `${aqui}pagina.ts`, write: false, output: { format: 'iife', minify: true } })
const fonte = readFileSync(`${aqui}../../../interface/src/estilos/fontes/onest-latino.woff2`).toString('base64')
const html = readFileSync(`${aqui}pagina.html`, 'utf8')
// Função no lugar do texto: `$&` dentro do código não pode virar outra coisa.
writeFileSync(`${aqui}../index.html`, html.replace('/*FONTE*/', () => fonte).replace('/*CODIGO*/', () => output[0].code.replaceAll('</script', '<\\/script')))
