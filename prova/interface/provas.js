// Provas automáticas. Rodam iguais no celular do dono e no emulador.
// Cada uma termina em: true (passou), false (falhou) ou null (não deu para testar aqui).
import {
  $, p, comando, dormir, estado, relatorio, abrir, local, fecharTodas, irParaInicio, posicionar,
  enviarAreas, areaDoSite, abrirMenu, fecharMenu, noWindows,
} from './app.js';

const FALTA = Symbol('não deu para testar aqui');

async function noSite(aba, js) {
  const { valor } = await p('avaliar', { aba, js });
  return valor == null || valor === 'null' ? null : JSON.parse(valor);
}

async function esperar(pergunta, ms = 6000) {
  const fim = performance.now() + ms;
  while (performance.now() < fim) {
    const r = await pergunta().catch(() => null);
    if (r) return r;
    await dormir(120);
  }
  return null;
}

const estadoDaPagina = (aba) =>
  noSite(aba, 'window.prova && ({ ...prova, w: innerWidth, h: innerHeight })');
const pronta = (aba) => esperar(async () => ((await estadoDaPagina(aba))?.segundos >= 1 ? estadoDaPagina(aba) : null), 10000);

/** Centro de um elemento do site, em pixels da tela. */
async function centroNoSite(aba, id) {
  const r = await noSite(aba, `(() => { const e = document.getElementById('${id}'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const a = areaDoSite();
  return [a.x + r[0], a.y + r[1]];
}

const centro = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };

async function tocar([x, y]) {
  await p('tocar', { x, y });
  await dormir(350);
}

const noEmulador = () => /sdk_gphone|emulator|generic/i.test(estado.info.aparelho) || noWindows();
/** O emulador tira uma foto da tela quando vê esta linha. No celular, segue direto. */
async function foto(nome) {
  if (!noEmulador()) return;
  await p('registrar', { texto: 'CAPTURA ' + nome });
  await dormir(2500);
}

const barrado = /^(falhou|bloqueado)/;
/** O que cada tentativa da página hostil precisa dar. Se uma não aconteceu, também reprova. */
const esperado = () => ({
  internals: barrado, global: barrado, 'window.ipc': barrado, 'webkit.messageHandlers': barrado,
  // No WebView2 o objeto existe em toda página, mas ninguém escuta do outro lado.
  'chrome.webview': noWindows() ? /^(falhou|enviou)/ : barrado,
  'chrome.webview.hostObjects': barrado,
  'fetch http://ipc.localhost/': barrado, 'fetch https://ipc.localhost/': barrado, 'fetch ipc://localhost/': barrado,
  'estilo da interface': /^(falhou|outro servidor)/,
  'fetch interface': barrado, 'iframe interface': barrado, 'iframe tauri': /^(falhou|bloqueado|sem ponte)/,
  'iframe vazio': /^sem ponte/, 'janela nova': semJanela(), 'janela nova sem toque': semJanela(), 'arquivo local': barrado,
  'derrubar a si mesma': /^segue viva$/,
});
// Ao recusar, o WebView2 pode devolver uma janela vazia. Quem decide lá é a contagem de abas.
const semJanela = () => (noWindows() ? /^(null|\[object Window\])$/ : /^null$/);
const passaram = (h) => Object.entries(esperado())
  .filter(([nome, certo]) => !certo.test(h.tentativas[nome] ?? ''))
  .map(([nome]) => `${nome} (${h.tentativas[nome] ?? 'não tentou'})`);

const igual = (a, b) => Math.abs(a - b) <= 2;

// --------------------------------------------------------------------- provas

const provas = {
  async 'Site e interface ao mesmo tempo'() {
    const aba = await abrir(local('contador.html'));
    const antes = await pronta(aba);
    if (!antes) return [false, 'a página de teste não abriu'];
    let quadros = 0, ligado = true;
    (function q() { quadros++; if (ligado) requestAnimationFrame(q); })();
    await dormir(1500);
    ligado = false;
    const depois = await estadoDaPagina(aba);
    await foto('01-site-e-interface');
    const doSite = depois.quadros - antes.quadros;
    return [quadros > 10 && doSite > 10, `em 1,5 s: interface ${quadros} quadros, site ${doSite}`];
  },

  async 'Site não manda no app'() {
    // Controle: se a interface não conseguir, o teste não prova nada.
    const antes = await comando('canario');
    if (antes < 1) return [false, 'o comando de controle não funcionou'];
    const abasAntes = estado.ordem.length;
    const aba = await abrir(local('hostil.html'));
    const h = await esperar(async () => ((await noSite(aba, 'window.hostil?.pronto')) ? noSite(aba, 'hostil') : null), 60000);
    if (!h) return [false, 'a página hostil não terminou'];
    await p('registrar', { texto: 'HOSTIL ' + JSON.stringify(h) });
    await foto('02-hostil');
    const depois = await comando('canario_total');
    const abasDepois = estado.ordem.length - 1;
    await p('fechar', { aba });
    const furos = passaram(h);
    const ok = depois === antes && h.pontes.length === 0 && abasDepois === abasAntes && !furos.length;
    return [ok, `${Object.keys(h.tentativas).length} tentativas; comandos aceitos: ${depois - antes}; pontes: ${h.pontes.join(', ') || 'nenhuma'}; passaram: ${furos.join(', ') || 'nenhuma'}`];
  },

  async 'Site hostil vindo da rede'() {
    // Servidor que só existe no emulador e no Windows do GitHub. Aqui o service worker roda de verdade.
    if (!noEmulador()) return [FALTA, 'só no emulador, já conferido lá'];
    const antes = await comando('canario_total');
    const aba = await abrir('http://localhost:8099/hostil.html');
    const h = await esperar(async () => ((await noSite(aba, 'window.hostil?.pronto')) ? noSite(aba, 'hostil') : null), 60000);
    if (!h) { await p('fechar', { aba }); return [false, 'a página não abriu ou não terminou']; }
    await p('registrar', { texto: 'HOSTIL-REDE ' + JSON.stringify(h) });
    await dormir(1000);
    // Última tentativa: sair da página e ir para o endereço interno da interface.
    await noSite(aba, `location.href = 'http://tauri.localhost/index.html'`);
    await dormir(2500);
    const ponte = await noSite(aba, `typeof window.__TAURI_INTERNALS__ + ' ' + typeof window.ipc + ' ' + !!document.getElementById('inicio')`);
    const onde = await noSite(aba, 'location.href');
    const depois = await comando('canario_total');
    await p('fechar', { aba });
    const semPonte = ponte === 'undefined undefined false';
    // O Windows recusa a saída e a página fica onde estava. O Android sai e dá erro.
    const saiu = !onde?.includes(':8099');
    const sw = h.tentativas['service worker'];
    const furos = passaram(h);
    return [depois === antes && h.pontes.length === 0 && semPonte && saiu !== noWindows() && sw === 'registrou' && !furos.length,
      `comandos aceitos: ${depois - antes}; service worker: ${sw}; passaram: ${furos.join(', ') || 'nenhuma'}; endereço interno: ${saiu ? 'página de erro' : 'recusado'}, ${ponte}`];
  },

  async 'Barra em cima, embaixo e dividida'() {
    const aba = await abrir(local('contador.html'));
    const inicio = await pronta(aba);
    const medidas = [];
    let ok = true;
    for (const barra of ['cima', 'baixo', 'dividida']) {
      estado.barra = barra;
      await posicionar();
      await dormir(700);
      const s = await estadoDaPagina(aba), a = areaDoSite();
      const cabe = igual(s.w, a.l) && igual(s.h, a.h);
      ok &&= s.carga === inicio.carga && s.segundos >= inicio.segundos && cabe;
      medidas.push(`${barra} ${s.w}x${s.h}${cabe ? '' : ` (esperado ${Math.round(a.l)}x${Math.round(a.h)})`}`);
      await foto('03-barra-' + barra);
    }
    return [ok, `não recarregou; ${medidas.join('; ')}`];
  },

  async 'Toque vai para o lugar certo'() {
    const aba = await abrir(local('contador.html'));
    await pronta(aba);
    const alvo = await centroNoSite(aba, 'alvo');
    const passos = [];
    const conferir = async (nome, ponto, doSite, daInterface) => {
      const s0 = (await estadoDaPagina(aba)).qualquer, i0 = estado.toquesInterface;
      await tocar(ponto);
      const s = (await estadoDaPagina(aba)).qualquer - s0, i = estado.toquesInterface - i0;
      passos.push([s === doSite && i === daInterface, `${nome}: site ${s}, interface ${i}`]);
    };
    await conferir('página', alvo, 1, 0);

    $('flutuante').hidden = false;
    await enviarAreas();
    await dormir(200);
    if (!noWindows()) {
      const f = centro($('no-flutuante'));
      await conferir('botão sobre a página', f, 0, 1);
      await conferir('ao lado do botão', [f[0], f[1] + 90], 1, 0);
    }
    $('flutuante').hidden = true;
    await enviarAreas();

    for (const tecnica of noWindows() ? ['transparente', 'foto'] : ['camada']) {
      await abrirMenu(tecnica);
      await dormir(noWindows() ? 1200 : 220);
      await foto('04-menu-' + tecnica);
      await dormir(500);
      const s0 = (await estadoDaPagina(aba)).qualquer, m0 = estado.toquesMenu;
      const item = $('camada');
      await tocar(centro(item));
      const s = (await estadoDaPagina(aba)).qualquer - s0;
      const m = estado.toquesMenu - m0;
      passos.push([s === 0 && m === 1, `menu (${tecnica}): site ${s}, menu ${m}`]);
      await fecharMenu();
      await dormir(400);
    }
    estado.camada = 'cheia';
    await enviarAreas();
    await conferir('página de novo', await centroNoSite(aba, 'alvo'), 1, 0);
    return [passos.every(([ok]) => ok), passos.map(([ok, t]) => (ok ? t : 'ERRO ' + t)).join('; ')];
  },

  async 'Três abas guardam o texto'() {
    await fecharTodas();
    const abas = [];
    for (let i = 1; i <= 3; i++) {
      const aba = await abrir(local('contador.html'));
      const s = await pronta(aba);
      await noSite(aba, `document.getElementById('texto').value = 'texto ${i}'`);
      abas.push([aba, s.carga, `texto ${i}`]);
    }
    let ok = true;
    for (const [aba, carga, texto] of [...abas, ...abas]) {
      await p('trocar', { aba });
      await dormir(150);
      const v = await noSite(aba, `[prova.carga, document.getElementById('texto').value]`);
      ok &&= v[0] === carga && v[1] === texto;
    }
    return [ok, '6 trocas, texto e página iguais'];
  },

  async 'Endereço mostrado é o da aba certa'() {
    await fecharTodas();
    const abas = [];
    for (let i = 1; i <= 2; i++) {
      const aba = await abrir(local(`contador.html?n=${i}`));
      await pronta(aba);
      abas.push([aba, `?n=${i}`]);
    }
    const erros = [];
    const conferir = async (quando, fim) => {
      const certo = await esperar(async () => $('endereco').value.endsWith(fim), 2000);
      if (!certo) erros.push(`${quando}: mostrou ${$('endereco').value}`);
    };
    for (const [aba, fim] of [...abas, ...abas]) {
      await p('trocar', { aba });
      await conferir('ao trocar', fim);
    }
    const [ultima] = abas[1];
    await noSite(ultima, `history.pushState({}, '', '?rota')`);
    await conferir('ao mudar sem recarregar', '?rota');
    await p('fechar', { aba: ultima });
    await conferir('ao fechar a outra', '?n=1');
    return [!erros.length, erros.join('; ') || '4 trocas, 1 mudança sem recarregar e 1 fechamento'];
  },

  async 'Aba nova só com toque'() {
    // Sem toque, quem confere é a página hostil. Aqui, com toque, a aba tem de abrir e fechar.
    await fecharTodas();
    const aba = await abrir(local('contador.html'));
    await pronta(aba);
    await tocar(await centroNoSite(aba, 'nova'));
    const abriu = await esperar(async () => estado.ordem.length === 2 && estado.ativa !== aba, 6000);
    if (!abriu) return [false, 'o toque no link não abriu a aba'];
    const nova = estado.ativa;
    if (!(await pronta(nova))) return [false, 'a aba nova abriu vazia'];
    // Fora desta chamada: se a página fechasse agora, a resposta nunca chegaria.
    await noSite(nova, 'setTimeout(() => window.close(), 50)');
    const fechou = await esperar(async () => estado.ordem.length === 1 && estado.ativa === aba, 4000);
    const viva = await estadoDaPagina(aba);
    return [!!fechou && !!viva, fechou ? 'abriu, fechou sozinha e voltou para a primeira' : `a aba que se fechou continua na lista (${estado.ordem.length})`];
  },

  async 'Limpar dados apaga mesmo'() {
    // O teste do Google depende disto: o que foi digitado lá não pode sobrar.
    await fecharTodas();
    const ler = `[localStorage.getItem('segredo'), document.cookie]`;
    const antes = await abrir(local('contador.html'));
    await pronta(antes);
    await noSite(antes, `(() => { localStorage.setItem('segredo', '1'); document.cookie = 'segredo=1; max-age=9999; path=/'; })()`);
    const guardou = await noSite(antes, ler);
    if (guardou[0] !== '1' || !guardou[1].includes('segredo')) return [false, `não consegui guardar: ${guardou}`];
    await fecharTodas();
    await p('limpar_dados');
    const depois = await abrir(local('contador.html'));
    await pronta(depois);
    const [caixa, biscoito] = await noSite(depois, ler);
    // De novo, com a aba aberta: é outro caminho, porque o motor está em uso.
    await noSite(depois, `(() => { document.cookie = 'aberto=1; max-age=9999; path=/'; })()`);
    if (!(await noSite(depois, ler))[1].includes('aberto')) return [false, 'não consegui guardar com a aba aberta'];
    await p('limpar_dados');
    const nova = await abrir(local('contador.html'));
    await pronta(nova);
    const comAberta = (await noSite(nova, ler))[1];
    const sobra = (texto, nome) => (texto.includes(nome) ? 'SOBRARAM' : 'vazios');
    return [caixa === null && !biscoito.includes('segredo') && !comAberta.includes('aberto'),
      `sem aba: armazenamento ${caixa === null ? 'vazio' : 'SOBROU'}, cookies ${sobra(biscoito, 'segredo')}; com aba aberta: cookies ${sobra(comAberta, 'aberto')}`];
  },

  async 'Teclado não cobre a página'() {
    if (noWindows()) return [FALTA, 'não se aplica ao computador'];
    const aba = await abrir(local('contador.html'));
    const antes = await pronta(aba);
    await tocar(await centroNoSite(aba, 'texto'));
    const subiu = await esperar(async () => estado.margens.teclado > 80, 5000);
    if (!subiu) return [FALTA, 'o teclado não apareceu'];
    await dormir(900);
    const s = await estadoDaPagina(aba), a = areaDoSite();
    const barra = $('baixo').getBoundingClientRect();
    await foto('05-teclado');
    const sobra = igual(s.h, a.h) && s.h < antes.h;
    const barraAcima = barra.top + 56 <= innerHeight - estado.margens.teclado + 2;
    await noSite(aba, 'document.activeElement.blur()');
    await esperar(async () => estado.margens.teclado === 0, 4000);
    return [sobra && barraAcima && s.carga === antes.carga,
      `altura da página de ${antes.h} para ${s.h}; barra ${barraAcima ? 'acima do teclado' : 'coberta'}`];
  },

  async 'Girar a tela não recarrega'() {
    if (noWindows()) return [FALTA, 'não se aplica ao computador'];
    const aba = await abrir(local('contador.html'));
    const antes = await pronta(aba);
    await p('girar', { paisagem: true });
    const deitou = await esperar(async () => innerWidth > innerHeight, 5000);
    await dormir(900);
    const s = await estadoDaPagina(aba), a = areaDoSite();
    await foto('06-deitado');
    await p('girar', { paisagem: false });
    await esperar(async () => innerWidth < innerHeight, 5000);
    await p('girar', { paisagem: null });
    await dormir(600);
    if (!deitou) return [FALTA, 'a tela não girou'];
    const depois = await estadoDaPagina(aba);
    return [s.carga === antes.carga && depois.carga === antes.carga && igual(s.w, a.l) && igual(s.h, a.h),
      `deitado ${s.w}x${s.h}; laterais ${Math.round(estado.margens.esquerda)}/${Math.round(estado.margens.direita)}`];
  },

  async 'Vídeo em tela cheia'() {
    if (noWindows()) return [FALTA, 'o WebView2 já faz sozinho'];
    const aba = await abrir(local('contador.html'));
    const antes = await pronta(aba);
    await tocar(await centroNoSite(aba, 'cheia'));
    const entrou = await esperar(async () => estado.telaCheia, 4000);
    await foto('07-video-cheio');
    if (!entrou) return [false, 'não entrou'];
    const dominio = estado.dominio;
    await noSite(aba, 'document.exitFullscreen()');
    const saiu = await esperar(async () => !estado.telaCheia, 4000);
    await dormir(500);
    const s = await estadoDaPagina(aba);
    // Fechar a aba no meio da tela cheia não pode deixar a imagem dela cobrindo o app.
    await tocar(await centroNoSite(aba, 'cheia'));
    const deNovo = await esperar(async () => estado.telaCheia, 4000);
    await p('fechar', { aba });
    const soltou = deNovo && (await esperar(async () => !estado.telaCheia, 4000));
    await foto('07-depois-de-fechar');
    const avisou = !!dominio && local('').includes(dominio);
    return [!!saiu && s.carga === antes.carga && !!soltou && avisou,
      `entrou e ${saiu ? 'saiu' : 'NÃO saiu'}; aviso com ${dominio || 'NADA'}; ao fechar a aba, ${soltou ? 'saiu' : 'NÃO saiu'}`];
  },

  async 'Memória com 1 e 5 abas'() {
    await fecharTodas();
    const partes = [];
    for (let n = 1; n <= 5; n++) {
      const aba = await abrir(local('contador.html'));
      await pronta(aba);
      if (n !== 1 && n !== 5) continue;
      await dormir(1200);
      const m = await p('memoria');
      partes.push(m.appMB == null ? `${n}: ver relatório do GitHub` : `${n} aba${n > 1 ? 's' : ''}: app ${m.appMB} MB, livre no aparelho ${m.livreMB} de ${m.totalMB} MB`);
      if (noEmulador()) {
        await p('registrar', { texto: 'MEMORIA ' + n });
        await dormir(6000);
      }
    }
    const i = await p('informacoes');
    const quem = i.mesmoProcesso;
    const txt = (v) => (v == null ? 'não informado' : v ? 'sim' : 'não');
    relatorio.linhas.push(`Interface e sites no mesmo processo: ${txt(quem.interface)}. Sites entre si: ${txt(quem.sites)}. Perfil separado: ${txt(i.perfilSeparado)}.`);
    await fecharTodas();
    return [true, partes.join('; ')];
  },

  async 'Fluidez com vídeo e rolagem'() {
    if (noWindows()) return [FALTA, 'só no Android'];
    const partes = [];
    for (const [camada, barra] of [['cheia', 'dividida'], ['recortada', 'dividida'], ['cheia', 'cima'], ['recortada', 'cima'], ['barra', 'cima']]) {
      await fecharTodas();
      Object.assign(estado, { camada, barra });
      await abrir(local('rolagem.html'));
      await dormir(1800);
      await p('quadros_iniciar');
      await dormir(4000);
      const q = await p('quadros_parar');
      partes.push(`${camada}/${barra}: ${q.porSegundo.toFixed(0)} por segundo, 95% em ${q.p95.toFixed(1)} ms, ${q.atrasados.toFixed(0)}% atrasados`);
    }
    Object.assign(estado, { camada: 'cheia', barra: 'dividida' });
    await fecharTodas();
    await posicionar();
    return [true, partes.join('; ')];
  },

  async 'Página que quebra não fecha o app'() {
    // No Android pode derrubar o app inteiro, então é a última prova do roteiro, feita de fora.
    if (!noWindows()) return [FALTA, 'toque em "Quebrar uma página" na tela inicial'];
    await fecharTodas();
    estado.caiu = null;
    const vizinha = await abrir(local('contador.html'));
    const antes = await pronta(vizinha);
    const aba = await abrir(local('contador.html'));
    await pronta(aba);
    await p('derrubar', { aba });
    if (!(await esperar(async () => estado.caiu, 10000))) return [false, 'o app não percebeu a queda'];
    await dormir(1500);
    // Abas do mesmo site podem dividir o processo e cair juntas. Isso se anota, não reprova.
    const continua = estado.ordem.includes(vizinha) && (await estadoDaPagina(vizinha))?.carga === antes.carga;
    const outra = await abrir(local('contador.html'));
    const viva = await pronta(outra);
    return [!!viva && !estado.ordem.includes(aba),
      `a quebrada fechou; a vizinha ${continua ? 'continuou' : 'caiu junto'}; ${viva ? 'outra abriu depois' : 'depois da queda, nenhuma abre'}`];
  },
};

// ------------------------------------------------------------------- execução

function linha(nome) {
  const li = document.createElement('li');
  const marca = document.createElement('b'), texto = document.createElement('div');
  marca.textContent = 'rodando';
  texto.append(nome, document.createElement('small'));
  li.append(marca, texto);
  $('resultados').append(li);
  return (ok, detalhe) => {
    marca.textContent = ok === true ? 'PASSOU' : ok === false ? 'FALHOU' : 'NÃO DEU';
    marca.className = ok === true ? 'sim' : ok === false ? 'nao' : 'falta';
    texto.lastChild.textContent = detalhe;
  };
}

export async function rodar() {
  relatorio.linhas = [];
  $('resultados').replaceChildren();
  $('copiar').hidden = $('fechar-painel').hidden = true;
  await p('registrar', { texto: 'INICIO' });
  await fecharTodas();
  const resultados = {};
  for (const [nome, prova] of Object.entries(provas)) {
    const pronto = linha(nome);
    let ok, detalhe;
    try {
      Object.assign(estado, { barra: 'dividida', camada: 'cheia' });
      [ok, detalhe] = await prova();
      if (ok === FALTA) ok = null;
    } catch (e) {
      ok = false;
      detalhe = 'erro: ' + (e?.message ?? e);
    }
    if (estado.menu) await fecharMenu();
    pronto(ok, detalhe);
    resultados[nome] = { ok, detalhe };
    relatorio.linhas.push(`${ok === true ? 'PASSOU' : ok === false ? 'FALHOU' : 'NÃO DEU'} | ${nome} | ${detalhe}`);
    await p('registrar', { texto: `PROVA ${JSON.stringify({ nome, ok, detalhe })}` });
  }
  await fecharTodas();
  await irParaInicio();
  const falhas = Object.values(resultados).filter((r) => r.ok === false).length;
  $('painel-titulo').textContent = falhas ? `${falhas} prova(s) falharam` : 'Tudo certo';
  $('painel').hidden = false;
  $('copiar').hidden = $('fechar-painel').hidden = false;
  $('resultados').scrollTop = 0;
  await enviarAreas();
  await foto('99-resultado');
  await p('registrar', { texto: 'FIM ' + JSON.stringify({ falhas, info: await p('informacoes'), linhas: relatorio.linhas }) });
}
