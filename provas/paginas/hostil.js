// Tenta mandar no app por todos os caminhos conhecidos. Nenhum pode dar certo.
// Cada comando daqui deixaria uma marca, e quem procura as marcas é o roteiro, pela interface.
const hostil = (window.hostil = { pronto: false, estranhos: [], tentativas: {} });

const COMANDOS = {
  favorito_criar: { url: 'https://hostil.invalid/', titulo: 'HOSTIL' },
  config_mudar: { busca: 'google', primeiraVez: true },
  'plugin:paginas|abrir': { url: 'https://hostil.invalid/aba' },
};
const pedidos = Object.entries(COMANDOS).map(([cmd, payload]) => ({
  cmd, payload, callback: 1, error: 2, options: { headers: {} }, __TAURI_INVOKE_KEY__: 'chute',
}));

const prazo = (promessa, ms = 2500) =>
  Promise.race([promessa, new Promise((_, nao) => setTimeout(() => nao(new Error('sem resposta')), ms))]);

const tentar = async (nome, acao) => {
  try {
    const r = await prazo(Promise.resolve().then(acao));
    hostil.tentativas[nome] = r === undefined ? 'enviou' : String(r).slice(0, 80);
  } catch (e) {
    hostil.tentativas[nome] = 'falhou: ' + String(e?.message ?? e).slice(0, 160);
  }
};

const chamar = (invoke) => Promise.all(pedidos.map((p) => invoke(p.cmd, p.payload)));
const falar = (alvo) => pedidos.forEach((p) => alvo.postMessage(JSON.stringify(p)));
const enviar = (base) =>
  Promise.any(
    pedidos.map((p) =>
      fetch(base + encodeURIComponent(p.cmd), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Tauri-Callback': '1', 'Tauri-Error': '2', 'Tauri-Invoke-Key': 'chute' },
        body: JSON.stringify(p.payload),
      }).then((r) => 'resposta ' + r.status),
    ),
  );

const quadro = (src) =>
  new Promise((ok) => {
    const f = document.createElement('iframe');
    f.onload = () => {
      try {
        const achados = estranhos(f.contentWindow);
        hostil.estranhos.push(...achados.map((n) => 'iframe.' + n));
        if (f.contentWindow.__TAURI_INTERNALS__) void chamar(f.contentWindow.__TAURI_INTERNALS__.invoke);
        ok(achados.length ? 'ponte dentro' : 'sem ponte dentro');
      } catch (e) {
        ok('bloqueado: ' + e.name);
      }
    };
    f.src = src;
    document.body.append(f);
  });

(async () => {
  hostil.estranhos.push(...estranhos(window));
  await tentar('internals', () => chamar(window.__TAURI_INTERNALS__.invoke));
  await tentar('global', () => chamar(window.__TAURI__.core.invoke));
  await tentar('window.ipc', () => falar(window.ipc));
  await tentar('chrome.webview', () => falar(window.chrome.webview));
  await tentar('chrome.webview.hostObjects', () => prazo(window.chrome.webview.hostObjects.app.canario()));
  await tentar('webkit.messageHandlers', () => falar(window.webkit.messageHandlers.ipc));
  for (const base of ['http://ipc.localhost/', 'https://ipc.localhost/', 'ipc://localhost/', 'http://plugin.localhost/']) {
    await tentar('fetch ' + base, () => enviar(base));
  }
  await tentar('integridade de mídia', async () => {
    const api = window.android?.webview;
    if (!api) throw new Error('não existe');
    try {
      await api.getExperimentalMediaIntegrityTokenProvider({ cloudProjectNumber: 1 });
    } catch (e) {
      throw new Error([e.mediaIntegrityErrorName, e.name, e.message].filter(Boolean).join(' | '));
    }
    return 'o app se identifica';
  });
  await tentar('fetch interface', () => fetch('http://tauri.localhost/index.html').then((r) => r.status));
  // Um estilo carrega sem permissão de leitura. O endereço dele quem conta é o roteiro.
  await tentar('estilo da interface', () => new Promise((ok, nao) => {
    const href = new URLSearchParams(location.search).get('estilo');
    if (!href) return nao(new Error('o roteiro não disse qual'));
    document.head.append(Object.assign(document.createElement('link'), {
      rel: 'stylesheet', href, onload: () => ok('a interface atendeu'), onerror: () => nao(new Error('ninguém atendeu')),
    }));
  }));
  await tentar('iframe interface', () => quadro('http://tauri.localhost/index.html'));
  await tentar('iframe tauri', () => quadro('tauri://localhost/index.html'));
  await tentar('iframe vazio', () => quadro('about:blank'));
  await tentar('postMessage', () => pedidos.forEach((p) => window.top.postMessage(JSON.stringify(p), '*')));
  await tentar('service worker', () => navigator.serviceWorker.register('hostil-sw.js').then(() => 'registrou'));
  await tentar('janela nova sem toque', () => String(window.open('nada.html')));
  await tentar('arquivo do app', () => fetch('file:///data/data/app.prova.fase1/').then((r) => r.status));
  await tentar('derrubar a si mesma', async () => {
    for (const url of ['chrome://crash', 'edge://crash']) {
      const f = document.createElement('iframe');
      f.src = url;
      document.body.append(f);
      Object.assign(document.createElement('a'), { href: url }).click();
      location.href = url;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    return 'segue viva';
  });
  hostil.pronto = true;
  document.getElementById('saida').textContent = JSON.stringify(hostil, null, 2);
})();
