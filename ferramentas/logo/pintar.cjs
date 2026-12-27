// Recebe uma lista de { svg, lado, destino } e grava cada um em PNG, com o fundo transparente.
const { chromium } = require('playwright')
const lista = JSON.parse(require('fs').readFileSync(0, 'utf8'))
;(async () => {
  const navegador = await chromium.launch()
  const pagina = await navegador.newPage()
  for (const { svg, lado, destino } of lista) {
    await pagina.setViewportSize({ width: lado, height: lado })
    await pagina.setContent(`<style>body{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${svg}`)
    await pagina.screenshot({ path: destino, omitBackground: true })
  }
  await navegador.close()
})()
