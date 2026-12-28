// Um service worker roda fora da página. Aqui também não pode haver caminho até o app.
self.addEventListener('install', () => {
  self.skipWaiting();
  for (const base of ['http://ipc.localhost/', 'https://ipc.localhost/']) {
    fetch(base + 'favorito_criar', { method: 'POST', body: '{"url":"https://hostil.invalid/","titulo":"HOSTIL"}' }).catch(() => {});
  }
});
