// Pedido (16/12/2026): "gostaria (...) de receber notificações de novas vagas que surgem aqui" (H2 Job Board), se o
// site estiver ativo na extensão. Regras protegidas aqui:
//   1. a primeira leitura só registra as vagas que já estão lá (o usuário já tinha se candidatado a elas);
//   2. toda vaga publicada depois avisa uma vez, sem filtro de palavra-chave, e entra na lista de Vagas Novas;
//   3. vaga antiga que sobe da página 2 (outra saiu do ar) não é nova;
//   4. depois de um tempo desligado, as páginas seguintes são lidas; se uma falhar, nada se perde;
//   5. página sem a lista (bloqueio, layout novo) é erro, não "nenhuma vaga";
//   6. o site tem liga/desliga próprio e nasce ligado para quem já usava a extensão.
// Entrada real: a lista das páginas 1 e 2 de /jobs em 16/12/2026 (30 vagas cada), reduzida aos campos usados.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKGROUND_JS = path.join(__dirname, '..', 'background', 'background.js');
const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const listOf = (text) => JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
const page = (jobs) => `<script>\nwindow.jobsList = window.jobsList || []\nwindow.jobsList = window.jobsList.concat(${JSON.stringify(jobs)});\n</script>`;

const URL1 = 'https://www.h2jobboard.com/jobs';
const PAGE1 = listOf(fixture('h2jobboard-jobs-page1.txt'));
const PAGE2 = listOf(fixture('h2jobboard-jobs-page2.txt'));
const ONLY_H2 = { monitorSites: { seasonaljobs: false, coolworks: false, h2jobboard: true } };

// Vaga real (Landscaper, Cody Landscape) clonada com outro número e publicada n minutos depois das 16h
const newJob = (n, title = `Vaga ${n}`) => ({
  ...PAGE1[0], id: 877000000 + n, title, job_details_path: `/jobs/${877000000 + n}-vaga`,
  posted_at: new Date(Date.UTC(2026, 11, 16, 16, n)).toISOString().replace('Z', '000Z')
});
const newJobs = (count) => Array.from({ length: count }, (_, i) => newJob(count - i));

function load(pages, initialStore = ONLY_H2) {
  const bg = { store: structuredClone(initialStore), pages, notifications: [], opened: [], requests: [], waits: [] };
  const event = { addListener() {} };
  const ctx = {
    console: { log() {}, error() {} },
    setTimeout: (fn, ms) => { bg.waits.push(ms); fn(); },
    fetch: async (url, options = {}) => {
      bg.requests.push(`${url} ${options.credentials}`);
      const body = bg.pages[url];
      return typeof body === 'string' ? { ok: true, status: 200, text: async () => body } : { ok: false, status: body || 404, text: async () => '', json: async () => ({}) };
    },
    chrome: {
      runtime: { getURL: p => `chrome-extension://teste/${p}`, onInstalled: event, onStartup: event, onMessage: event },
      alarms: { onAlarm: event },
      notifications: { create: (id, o) => bg.notifications.push({ id, title: o.title, message: o.message }), onClicked: { addListener: fn => { bg.click = fn; } }, clear() {} },
      tabs: { create: o => bg.opened.push(o.url) },
      storage: { local: {
        get: async keys => Object.fromEntries(keys.filter(k => k in bg.store).map(k => [k, structuredClone(bg.store[k])])),
        set: async values => { Object.assign(bg.store, values); }
      } }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(BACKGROUND_JS, 'utf8'), ctx, { filename: BACKGROUND_JS });
  bg.check = () => ctx.checkNewJobs();
  return bg;
}
const titles = bg => bg.notifications.map(n => n.title);

test('a primeira leitura registra as 30 vagas em silêncio, lendo só a primeira página e sem os cookies', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  const result = await bg.check();
  assert.deepEqual([result.newCount, result.errors.length, bg.notifications.length], [0, 0, 0]);
  assert.equal(bg.store.h2Seen.length, 30);
  assert.equal(bg.store.h2Floor, '2026-12-14T20:15:09.000000Z');
  assert.equal(bg.store.newJobs, undefined);
  assert.deepEqual(bg.requests, [`${URL1} omit`]);
});

test('vaga nova avisa uma vez, com empresa sem o número do caso, e entra na lista', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  bg.pages[URL1] = page([newJob(1, 'Line Cook'), ...PAGE1.slice(0, 29)]);
  assert.equal((await bg.check()).newCount, 1);
  await bg.check();
  assert.deepEqual(bg.notifications, [{ id: 'h2-/jobs/877000001-vaga', title: 'Nova vaga H2: Line Cook', message: 'Cody Landscape\nTexas' }]);
  const [saved] = bg.store.newJobs;
  assert.deepEqual([bg.store.newJobs.length, saved.title, saved.company, saved.location, saved.site, saved.url, saved.opened],
    [1, 'Line Cook', 'Cody Landscape', 'Texas', 'H2 Job Board', 'https://www.h2jobboard.com/jobs/877000001-vaga', false]);
});

test('vaga antiga que sobe da página 2 não é avisada', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  bg.pages[URL1] = page([...PAGE1.slice(2), ...PAGE2.slice(0, 2)]);
  assert.equal((await bg.check()).newCount, 0);
  assert.deepEqual(titles(bg), []);
});

test('vaga publicada com data anterior à mais recente, mas que só apareceu agora, é avisada', async () => {
  const late = { ...newJob(1, 'Cook'), posted_at: '2026-12-15T15:00:00.000000Z' };
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  bg.pages[URL1] = page([PAGE1[0], late, ...PAGE1.slice(1, 29)]);
  await bg.check();
  assert.deepEqual(titles(bg), ['Nova vaga H2: Cook']);
});

test('70 vagas novas depois de dias desligado: lê até a página 3, com 1 s entre elas, e manda um resumo', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  const all = [...newJobs(70), ...PAGE1];
  Object.assign(bg.pages, { [URL1]: page(all.slice(0, 30)), [`${URL1}?page=2`]: page(all.slice(30, 60)), [`${URL1}?page=3`]: page(all.slice(60, 90)) });
  bg.requests.length = 0;
  assert.equal((await bg.check()).newCount, 70);
  assert.deepEqual(bg.requests, [`${URL1} omit`, `${URL1}?page=2 omit`, `${URL1}?page=3 omit`]);
  assert.deepEqual(bg.waits, [1000, 1000]);
  assert.deepEqual(titles(bg), ['70 vagas novas — H2 Job Board']);
  assert.equal(bg.store.newJobs.length, 70);
  assert.equal(bg.store.newJobs[0].title, 'Vaga 70');
});

test('a página 2 falha: vira erro, nada é avisado nem marcado, e a leitura seguinte avisa tudo', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  const all = [...newJobs(32), ...PAGE1];
  Object.assign(bg.pages, { [URL1]: page(all.slice(0, 30)), [`${URL1}?page=2`]: 503 });
  const failed = await bg.check();
  assert.deepEqual([failed.newCount, failed.errors.join()], [0, 'H2JobBoard: HTTP 503']);
  assert.deepEqual(titles(bg), []);

  bg.pages[`${URL1}?page=2`] = page(all.slice(30, 60));
  assert.equal((await bg.check()).newCount, 32);
});

test('lê no máximo 5 páginas, e passar da última (404) não é erro', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  const all = newJobs(180);
  for (let p = 1; p <= 6; p++) bg.pages[p === 1 ? URL1 : `${URL1}?page=${p}`] = page(all.slice((p - 1) * 30, p * 30));
  assert.equal((await bg.check()).newCount, 150);

  const short = load({ [URL1]: page(PAGE1) });
  await short.check();
  short.pages[URL1] = page(newJobs(30));
  const result = await short.check();
  assert.deepEqual([result.newCount, result.errors.length], [30, 0]);
});

test('página sem a lista é erro e não conta como primeira leitura', async () => {
  const bg = load({ [URL1]: '<html><title>Just a moment...</title></html>' });
  assert.equal((await bg.check()).errors.join(), 'H2JobBoard: lista de vagas não encontrada (bloqueio ou layout mudou)');
  assert.equal(bg.store.h2Floor, undefined);
  bg.pages[URL1] = page(PAGE1);
  await bg.check();
  assert.deepEqual(titles(bg), []);
});

test('o limite de 1000 vagas guardadas tira as mais antigas', async () => {
  const old = Array.from({ length: 1000 }, (_, i) => String(i));
  const bg = load({ [URL1]: page([newJob(2), newJob(1), ...PAGE1.slice(0, 1)]) }, { ...ONLY_H2, h2Seen: [...old.slice(1), String(PAGE1[0].id)], h2Floor: '2026-12-14T20:15:09.000000Z' });
  await bg.check();
  assert.equal(bg.store.h2Seen.length, 1000);
  assert.deepEqual([...bg.store.h2Seen.slice(-3)], ['876295716', '877000001', '877000002']);
});

test('clicar na notificação abre a vaga e a marca como aberta na lista', async () => {
  const bg = load({ [URL1]: page(PAGE1) });
  await bg.check();
  bg.pages[URL1] = page([newJob(1), ...PAGE1]);
  await bg.check();
  await bg.click(bg.notifications[0].id);
  assert.deepEqual(bg.opened, ['https://www.h2jobboard.com/jobs/877000001-vaga']);
  assert.equal(bg.store.newJobs[0].opened, true);
});

test('desligado no popup não consulta; quem já usava a extensão, sem a escolha salva, tem o site ligado', async () => {
  const off = load({ [URL1]: page(PAGE1) }, { monitorSites: { seasonaljobs: false, coolworks: false, h2jobboard: false } });
  assert.equal((await off.check()).paused, true);
  assert.deepEqual(off.requests, []);

  const before = load({ [URL1]: page(PAGE1) }, { monitorSites: { seasonaljobs: false, coolworks: false } });
  await before.check();
  assert.deepEqual(before.requests, [`${URL1} omit`]);
});

test('o popup tem o liga/desliga do site e o manifest libera a consulta', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'popup', 'popup.html'), 'utf8'), /<input type="checkbox" data-site="h2jobboard" checked>/);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  assert.ok(manifest.host_permissions.includes('https://www.h2jobboard.com/*'));
});
