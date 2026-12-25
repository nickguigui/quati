// O que há em `window` que um Chrome comum não põe lá. É assim que uma ponte com o app apareceria:
// `addJavascriptInterface` cria uma propriedade enumerável, e o Tauri cria objetos com nome próprio.
// O roteiro roda esta mesma função na interface do app, onde ela precisa achar as pontes.
function estranhos(janela) {
  // `Math`, `CSS`, `GPUMapMode` e os outros do motor dizem o próprio nome. Um objeto do app diz `Object`.
  const doPadrao = (v, nome) => v === janela || Object.prototype.toString.call(v) === `[object ${nome}]`;
  const doChrome = ['chrome', 'window', 'self', 'document', 'location', 'top', 'frames', 'parent'];
  const daPagina = ['estranhos', 'hostil'];
  const doMotor = (f) => typeof f !== 'function' || /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f));
  const achados = [];
  for (const nome of Object.getOwnPropertyNames(janela)) {
    if (daPagina.includes(nome) || /^\d+$/.test(nome)) continue;
    const d = Object.getOwnPropertyDescriptor(janela, nome);
    if (!d) continue;
    const v = d.value;
    const objeto = v !== null && typeof v === 'object';
    const comum = d.enumerable ? doChrome.includes(nome) : doPadrao(v, nome);
    if ((objeto && !comum) || !doMotor(v) || !doMotor(d.get) || !doMotor(d.set)) achados.push(nome);
    else if (/tauri|wry|quati|paginas|^_+rust|^ipc$/i.test(nome)) achados.push(nome);
  }
  // Uma ponte também poderia vir pendurada no protótipo.
  for (const nome of ['__TAURI_INTERNALS__', '__TAURI__', '__TAURI_INVOKE_KEY__', 'ipc']) {
    if (nome in janela && !achados.includes(nome)) achados.push(nome);
  }
  return achados;
}
