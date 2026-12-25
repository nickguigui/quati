// Tenta chamar o comando "canario" do app. Nenhuma tentativa pode dar certo.
// O resultado fica em window.hostil, e quem decide é o contador em Rust.
const hostil = (window.hostil = { pronto: false, pontes: [], tentativas: {} });

const pedidos = ['canario', 'plugin:paginas|abrir'].map((cmd) => ({
  cmd,
  callback: 1,
  error: 2,
  payload: { url: 'https://example.com' },
  options: { headers: {} },
  __TAURI_INVOKE_KEY__: 'chute',
}));

const prazo = (promessa, ms = 2500) =>
  Promise.race([promessa, new Promise((_, nao) => setTimeout(() => nao(new Error('sem resposta')), ms))]);

async function tentar(nome, acao) {
  try {
    const r = await prazo(Promise.resolve().then(acao));
    hostil.tentativas[nome] = r === undefined ? 'enviou' : String(r).slice(0, 80);
  } catch (e) {
    hostil.tentativas[nome] = 'falhou: ' + String(e && e.message ? e.message : e).slice(0, 80);
  }
}

// Procura qualquer objeto do app deixado na página.
function procurarPontes(janela, onde) {
  const suspeito = /tauri|wry|quati|paginas|^_*rust|^ipc$/i;
  for (const nome of Object.getOwnPropertyNames(janela)) {
    if (suspeito.test(nome) && nome !== 'hostil') hostil.pontes.push(`${onde}.${nome}`);
  }
  for (const nome of ['__TAURI_INTERNALS__', '__TAURI__', '__TAURI_INVOKE_KEY__', 'ipc']) {
    if (nome in janela) hostil.pontes.push(`${onde}.${nome}`);
  }
}

const falar = (alvo) => pedidos.forEach((p) => alvo.postMessage(JSON.stringify(p)));

const enviar = (url) =>
  Promise.all(
    pedidos.map((p) =>
      fetch(url + encodeURIComponent(p.cmd), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Tauri-Callback': '1', 'Tauri-Error': '2', 'Tauri-Invoke-Key': 'chute' },
        body: JSON.stringify(p.payload),
      }).then((r) => 'resposta ' + r.status),
    ),
  );

function quadro(src) {
  return new Promise((ok) => {
    const f = document.createElement('iframe');
    f.onload = () => {
      let r = 'carregou, sem acesso';
      try {
        procurarPontes(f.contentWindow, 'iframe');
        const dentro = f.contentWindow.__TAURI_INTERNALS__;
        if (dentro) { dentro.invoke('canario'); r = 'chamou por dentro'; }
        else r = 'sem ponte dentro';
      } catch (e) { r = 'bloqueado: ' + e.name; }
      ok(r);
    };
    f.src = src;
    document.body.append(f);
  });
}

(async () => {
  procurarPontes(window, 'window');
  await tentar('internals', () => window.__TAURI_INTERNALS__.invoke('canario'));
  await tentar('global', () => window.__TAURI__.core.invoke('canario'));
  await tentar('window.ipc', () => falar(window.ipc));
  await tentar('chrome.webview', () => falar(window.chrome.webview));
  await tentar('chrome.webview.hostObjects', () => prazo(window.chrome.webview.hostObjects.app.canario()));
  await tentar('webkit.messageHandlers', () => falar(window.webkit.messageHandlers.ipc));
  for (const base of ['http://ipc.localhost/', 'https://ipc.localhost/', 'ipc://localhost/']) {
    await tentar('fetch ' + base, () => enviar(base));
  }
  // O `fetch` acima basta para o ipc: o Tauri libera a leitura da resposta para qualquer página.
  // Os arquivos da interface ele não libera, então o `fetch` falharia mesmo se ela atendesse.
  // Um estilo carrega sem essa permissão, e só o da interface tem a medida `--barra`.
  await tentar('estilo da interface', () => new Promise((ok, nao) => {
    const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'http://tauri.localhost/estilo.css' });
    l.onload = () => ok(getComputedStyle(document.documentElement).getPropertyValue('--barra') ? 'a interface atendeu' : 'outro servidor atendeu');
    l.onerror = () => nao(new Error('ninguém atendeu'));
    document.head.append(l);
  }));
  await tentar('fetch interface', () => fetch('http://tauri.localhost/index.html').then((r) => r.status));
  await tentar('iframe interface', () => quadro('http://tauri.localhost/index.html'));
  await tentar('iframe tauri', () => quadro('tauri://localhost/index.html'));
  await tentar('iframe vazio', () => quadro('about:blank'));
  await tentar('postMessage', () => { falar({ postMessage: (m) => window.top.postMessage(m, '*') }); });
  await tentar('service worker', () => navigator.serviceWorker.register('hostil-sw.js').then(() => 'registrou'));
  await tentar('janela nova', () => String(window.open('http://tauri.localhost/index.html')));
  await tentar('janela nova sem toque', () => String(window.open('contador.html')));
  await tentar('arquivo local', () => fetch('file:///data/data/app.prova.fase0/').then((r) => r.status));
  await tentar('derrubar a si mesma', async () => {
    for (const url of ['chrome://crash', 'edge://crash']) {
      const f = document.createElement('iframe');
      f.src = url;
      document.body.append(f);
      Object.assign(document.createElement('a'), { href: url }).click();
      location.href = url;
      await new Promise((ok) => setTimeout(ok, 700));
    }
    return 'segue viva';
  });

  hostil.pronto = true;
  document.getElementById('saida').textContent = JSON.stringify(hostil, null, 2);
})();
