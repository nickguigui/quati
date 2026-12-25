// Interface do app de prova. Ela nunca carrega conteúdo de sites: só manda no plugin.
const { invoke, Channel } = window.__TAURI__.core;

export const $ = (id) => document.getElementById(id);
export const p = (comando, dados = {}) => invoke('plugin:paginas|' + comando, dados);
export const comando = (nome, dados) => invoke(nome, dados);
export const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

export const estado = {
  info: {}, margens: { cima: 0, baixo: 0, esquerda: 0, direita: 0, teclado: 0 },
  barra: 'dividida', camada: 'cheia', ativa: 0, ordem: [], paginas: {}, menu: false,
  toquesMenu: 0, toquesFlutuante: 0, toquesInterface: 0, caiu: null, telaCheia: false, arquivo: null,
};
const ALTURA = 56;
const CAMADAS = ['cheia', 'recortada', 'barra'];
export const noWindows = () => estado.info.sistema?.startsWith('Windows');

// ------------------------------------------------------------------ posição

export function alturas() {
  if (estado.barra === 'cima') return { cima: 2 * ALTURA, baixo: 0 };
  if (estado.barra === 'baixo') return { cima: 0, baixo: 2 * ALTURA };
  return { cima: ALTURA, baixo: ALTURA };
}

/** Retângulo do site, em pixels da interface. */
export function areaDoSite() {
  const m = estado.margens, a = alturas();
  const y = m.cima + a.cima;
  const fim = Math.max(m.baixo, m.teclado) + a.baixo;
  return { x: m.esquerda, y, l: innerWidth - m.esquerda - m.direita, h: Math.max(0, alturaTotal() - y - fim) };
}

// No modo "barra", a janela da interface encolhe. A altura cheia fica guardada.
let cheia = innerHeight;
const alturaTotal = () => cheia;

export async function posicionar() {
  document.body.dataset.barra = estado.barra;
  await p('layout', alturas());
  await enviarAreas();
}

export async function enviarAreas() {
  const cobreTudo = estado.menu || !$('inicio').hidden || !$('painel').hidden;
  // Com algo além das barras na tela, a interface precisa do tamanho todo.
  const soBarras = !cobreTudo && $('flutuante').hidden && $('faixa').hidden;
  const modo = !soBarras && estado.camada === 'barra' ? 'cheia' : estado.camada;
  const retangulos = cobreTudo
    ? [[0, 0, 10000, 10000]]
    : [...document.querySelectorAll('[data-area]')].filter((e) => !e.hidden).map((e) => {
        const r = e.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      });
  await p('areas', { modo, retangulos });
}

function aplicarMargens(m) {
  estado.margens = m;
  const s = document.documentElement.style;
  for (const [nome, chave] of [['--m-cima', 'cima'], ['--m-baixo', 'baixo'], ['--m-esq', 'esquerda'], ['--m-dir', 'direita'], ['--teclado', 'teclado']]) {
    s.setProperty(nome, m[chave] + 'px');
  }
  enviarAreas();
}

addEventListener('resize', () => {
  if (estado.camada !== 'barra' || innerHeight > cheia || innerWidth > cheia) cheia = innerHeight;
  enviarAreas();
});

// --------------------------------------------------------------------- abas

export async function abrir(url) {
  $('inicio').hidden = true;
  await posicionar();
  return (await p('abrir', { url })).aba;
}

export const local = (nome) => estado.info.local + nome;

export async function fecharTodas() {
  for (const aba of [...estado.ordem]) await p('fechar', { aba }).catch(() => {});
}

export async function irParaInicio() {
  await fecharMenu();
  await p('trocar', { aba: 0 });
  $('inicio').hidden = false;
  await enviarAreas();
}

function mostrarAbas() {
  const n = estado.ordem.indexOf(estado.ativa) + 1;
  $('abas').textContent = `Aba ${n}/${estado.ordem.length}`;
}

// --------------------------------------------------------------------- menu

const semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOLA = 'linear(0, .22 6%, .62 15%, .93 25%, 1.05 34%, 1.06 41%, 1.01 58%, .998 75%, 1)';
let movimento;

export async function abrirMenu(tecnica = 'foto') {
  if (estado.menu) return;
  estado.menu = true;
  $('abre-menu').setAttribute('aria-expanded', 'true');
  $('menu').hidden = false;
  $('fundo-menu').hidden = false;
  if (noWindows()) {
    const r = $('menu').getBoundingClientRect();
    const resposta = await p('menu_abrir', { tecnica, retangulo: [r.x, r.y, r.width, r.height] });
    if (resposta.foto) {
      const a = areaDoSite(), f = $('foto-pagina');
      Object.assign(f.style, { left: a.x + 'px', top: a.y + 'px', width: a.l + 'px', height: a.h + 'px', backgroundImage: `url(${resposta.foto})` });
      f.hidden = false;
      // O site só some depois que a foto já está desenhada, para não piscar.
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      await p('menu_abrir', { tecnica: 'foto-pronta', retangulo: [0, 0, 0, 0] });
    }
  }
  await enviarAreas();
  mover(1);
}

function mover(sentido) {
  if (semMovimento) return Promise.resolve();
  if (!movimento) {
    movimento = $('menu').animate(
      [{ transform: 'scale(.3)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: 'none', opacity: 1 }],
      { duration: 450, easing: MOLA, fill: 'both' },
    );
    movimento.pause();
  }
  movimento.playbackRate = sentido > 0 ? 1 : -2.2;
  movimento.play();
  return movimento.finished.catch(() => {});
}

export async function fecharMenu() {
  if (!estado.menu) return;
  estado.menu = false;
  $('abre-menu').setAttribute('aria-expanded', 'false');
  $('fundo-menu').hidden = true;
  await mover(-1);
  if (estado.menu) return; // reaberto no meio do caminho
  $('menu').hidden = true;
  if (noWindows()) await p('menu_fechar');
  $('foto-pagina').hidden = true;
  await enviarAreas();
}

// ------------------------------------------------------------- página do Google

let vigia = 0;

/** Vai só até o Google aceitar o e-mail. Ao chegar na senha, fecha a página e apaga os dados. */
async function provarGoogle() {
  await fecharTodas();
  await p('limpar_dados');
  estado.google = 'não terminou';
  const aba = await abrir('https://accounts.google.com/');
  faixa('Digite só o seu e-mail e toque em Avançar. Pare aí: não digite a senha.');
  clearInterval(vigia);
  vigia = setInterval(async () => {
    if (!estado.ordem.includes(aba)) return clearInterval(vigia);
    const { valor } = await p('avaliar', {
      aba, js: `[location.pathname, !!document.querySelector('input[name="Passwd"]')]`,
    }).catch(() => ({}));
    if (!valor) return;
    const [caminho, senha] = JSON.parse(valor) ?? ['', false];
    if (/rejected|disallowed/.test(caminho)) return terminarGoogle('recusou o navegador', 'O Google recusou o navegador. Anote e siga.');
    if (senha || /\/challenge\//.test(caminho)) {
      return terminarGoogle('aceitou o navegador', 'Deu certo: o Google aceitou. Fechei a página antes da senha.');
    }
  }, 250);
}

async function terminarGoogle(resultado, texto) {
  clearInterval(vigia);
  estado.google = resultado;
  await fecharTodas();
  await p('limpar_dados');
  await irParaInicio();
  faixa(texto);
  setTimeout(() => faixa(''), 9000);
}

export function faixa(texto) {
  $('faixa').textContent = texto;
  $('faixa').hidden = !texto;
  enviarAreas();
}

// ------------------------------------------------------------------- relatório

export const relatorio = { linhas: [] };

async function copiarRelatorio() {
  const i = estado.info;
  const texto = [
    'RELATÓRIO DO APP DE PROVA (Fase 0)',
    `${i.aparelho} | ${i.sistema} | motor ${i.motor} | ${i.processador} | ${Math.round(i.hertz)} Hz`,
    ...(relatorio.linhas.length ? relatorio.linhas : ['Provas automáticas: não rodaram']),
    `Google: ${estado.google ?? 'não testado'}`,
    `Foto enviada: ${estado.arquivo ?? 'não testado'}`,
    `Página que caiu: ${estado.caiu ?? 'não testado'}`,
  ].join('\n');
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const t = Object.assign(document.createElement('textarea'), { value: texto });
    document.body.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  faixa('Relatório copiado. Cole na conversa.');
  setTimeout(() => faixa(''), 5000);
}

// ---------------------------------------------------------------------- ações

const acoes = {
  provas: async () => (await import('./provas.js')).rodar(),
  pagina: () => abrir(local('contador.html')),
  google: provarGoogle,
  relatorio: copiarRelatorio,
  quebrar: async () => {
    estado.caiu = 'o app inteiro fechou, ou ainda não terminou';
    const aba = await abrir(local('contador.html'));
    await dormir(1500);
    await p('derrubar', { aba });
  },
  voltar: () => aoVoltar(),
  recarregar: () => p('recarregar', { aba: estado.ativa }),
  aba: () => {
    const { ordem, ativa } = estado;
    if (ordem.length) p('trocar', { aba: ordem[(ordem.indexOf(ativa) + 1) % ordem.length] });
  },
  menu: () => (estado.menu ? fecharMenu() : abrirMenu()),
  nova: async () => { await fecharMenu(); await abrir(local('contador.html')); },
  camada: async () => {
    estado.camada = CAMADAS[(CAMADAS.indexOf(estado.camada) + 1) % CAMADAS.length];
    $('camada').textContent = 'Camada: ' + estado.camada;
    await enviarAreas();
  },
  inicio: irParaInicio,
  'fechar-painel': async () => { $('painel').hidden = true; await irParaInicio(); },
};

async function aoVoltar() {
  if (estado.menu) return fecharMenu();
  if (!$('painel').hidden) return $('fechar-painel').hidden ? undefined : acoes['fechar-painel']();
  if (!$('inicio').hidden) return p('sair');
  const { voltou } = await p('voltar', { aba: estado.ativa }).catch(() => ({}));
  if (!voltou) await irParaInicio();
}

document.addEventListener('pointerdown', () => estado.toquesInterface++, true);
document.addEventListener('click', aoClicar);
document.addEventListener('vindo-do-menu', aoClicar);
async function aoClicar(e) {
  const b = e.target.closest('button');
  if (e.target === $('fundo-menu')) return fecharMenu();
  if (!b) return;
  if (e.type === 'click' && b.closest('#menu')) estado.toquesMenu++;
  if (b.id === 'no-flutuante') b.querySelector('span').textContent = ++estado.toquesFlutuante;
  if (b.dataset.barraEm) {
    estado.barra = b.dataset.barraEm;
    await fecharMenu();
    return posicionar();
  }
  acoes[b.dataset.acao]?.();
}

$('ir').addEventListener('submit', async (e) => {
  e.preventDefault();
  const texto = $('endereco').value.trim();
  if (!texto) return;
  const url = /^https?:\/\//i.test(texto) ? texto
    : /^[^\s]+\.[^\s]{2,}$/.test(texto) ? 'https://' + texto
    : 'https://duckduckgo.com/?q=' + encodeURIComponent(texto);
  $('endereco').blur();
  if (estado.ativa) await p('navegar', { aba: estado.ativa, url }).catch(() => faixa('Endereço recusado'));
  else await abrir(url);
});

// ----------------------------------------------------------------- vida do app

const canal = new Channel();
canal.onmessage = (m) => {
  if (m.tipo === 'margens') aplicarMargens(m);
  if (m.tipo === 'voltar') aoVoltar();
  if (m.tipo === 'telaCheia') {
    Object.assign(estado, { telaCheia: m.ligada, dominio: m.dominio });
    p('registrar', { texto: `TELACHEIA ${m.ligada}` });
  }
  if (m.tipo === 'arquivo') estado.arquivo = m.quantos ? 'sim' : 'cancelada';
  if (m.tipo === 'abas') {
    estado.ativa = m.ativa;
    estado.ordem = m.lista;
    mostrarAbas();
  }
  if (m.tipo === 'pagina') {
    estado.paginas[m.aba] = m;
    if (m.aba === estado.ativa && document.activeElement !== $('endereco')) $('endereco').value = m.url;
  }
  if (m.tipo === 'menu') { // só no Windows: toque no menu que fica em outro WebView
    estado.toquesMenu++;
    if (estado.menu) $('menu').querySelectorAll('button')[m.item]?.dispatchEvent(new CustomEvent('vindo-do-menu', { bubbles: true }));
  }
  if (m.tipo === 'caiu') {
    estado.caiu = 'só ela fechou, o app continuou';
    p('registrar', { texto: 'CAIU ' + m.aba });
    irParaInicio();
    faixa('A página quebrou e o app continuou aberto.');
    setTimeout(() => faixa(''), 6000);
  }
};

estado.info = await p('informacoes');
aplicarMargens(await p('ouvir', { canal }));
$('sobre').textContent = `${estado.info.aparelho}\n${estado.info.sistema}\nMotor de páginas ${estado.info.motor}`;
await posicionar();
await p('registrar', { texto: 'PRONTO' });
if (estado.info.reabriu) {
  faixa('A parte que mostra as páginas parou. O app abriu de novo.');
  // Fica até a pessoa tocar em algo: um aviso destes não pode sumir antes de ser lido.
  document.addEventListener('click', () => faixa(''), { once: true, capture: true });
}
if (estado.info.auto) acoes.provas(); // Windows no GitHub, onde ninguém toca no botão
