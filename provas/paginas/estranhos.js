// O que há em `window` que um Chrome comum não põe lá. É assim que uma ponte com o app apareceria:
// `addJavascriptInterface` cria uma propriedade enumerável, e o Tauri cria objetos com nome próprio.
// O roteiro roda esta mesma função na interface do app, onde ela precisa achar as pontes.
function estranhos(janela) {
  // `Math`, `CSS`, `GPUMapMode` e os outros do motor dizem o próprio nome. Um objeto do app diz `Object`.
  const doPadrao = (v, nome) => v === janela || Object.prototype.toString.call(v) === `[object ${nome}]`;
  const doChrome = ['chrome', 'window', 'self', 'document', 'location', 'top', 'frames', 'parent'];
  const daPagina = ['estranhos', 'hostil'];
  const doMotor = (f) => typeof f !== 'function' || /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f));
  // O que há dentro de um objeto, com `()` nas funções do motor e `(página)` nas escritas em JavaScript.
  const dentro = (v, fundo = 3) => {
    if (typeof v === 'function') return doMotor(v) ? '()' : '(página)';
    if (v === null || typeof v !== 'object') return `:${typeof v}`;
    if (!fundo) return '{...}';
    const nomes = new Set();
    for (let o = v; o && o !== janela.Object.prototype && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
      for (const n of Reflect.ownKeys(o)) if (n !== 'constructor' && n !== Symbol.toStringTag) nomes.add(n);
    }
    return `{${[...nomes].map((n) => String(n) + dentro(v[n], fundo - 1)).sort().join(', ')}}`;
  };
  const achados = [];
  for (const nome of Object.getOwnPropertyNames(janela)) {
    if (daPagina.includes(nome) || /^\d+$/.test(nome)) continue;
    if (nome === 'android') {
      // O WebView põe isto em todo site: a API dele de integridade de mídia, que o app desliga.
      // https://developer.android.com/reference/androidx/webkit/WebViewMediaIntegrityApiStatusConfig
      // Só esta forma exata, que é a do motor 133. Um nome a mais, ou uma função da página, reprova.
      const tem = nome + dentro(janela[nome]);
      const doWebView = 'android{webview{MediaIntegrityError(), MediaIntegrityTokenProvider(), getExperimentalMediaIntegrityTokenProvider()}}';
      if (tem !== doWebView) achados.push(tem);
      continue;
    }
    const d = Object.getOwnPropertyDescriptor(janela, nome);
    if (!d) continue;
    const v = d.value;
    const objeto = v !== null && typeof v === 'object';
    const comum = d.enumerable ? doChrome.includes(nome) : doPadrao(v, nome);
    if ((objeto && !comum) || !doMotor(v) || !doMotor(d.get) || !doMotor(d.set)) achados.push(nome);
    else if (/tauri|wry|qoto|paginas|^_+rust|^ipc$/i.test(nome)) achados.push(nome);
  }
  // Uma ponte também poderia vir pendurada no protótipo.
  for (const nome of ['__TAURI_INTERNALS__', '__TAURI__', '__TAURI_INVOKE_KEY__', 'ipc']) {
    if (nome in janela && !achados.includes(nome)) achados.push(nome);
  }
  return achados;
}
