// Textos com IA: cofre da chave e do PDF, SDK oficial do Claude (gerado por scripts/build-vendor.mjs) e o módulo que
// chama Claude ou Gemini. Falha ao carregar não pode derrubar o monitor de vagas: a IA responde com erro e o resto
// segue. Os testes não têm importScripts e carregam os arquivos por conta própria.
if (typeof importScripts === 'function') {
  try {
    importScripts('/lib/vault.js', '/vendor/anthropic-sdk.js', '/background/ai.js');
  } catch (e) {
    console.error('Textos com IA: não consegui carregar o módulo', e && e.name);
  }
}
const AI_NOT_LOADED = { error: 'O módulo de IA não carregou: recarregue a extensão' };

const API_URL = 'https://api.seasonaljobs.dol.gov/datahub/search?api-version=2020-06-30';
const SITE_URL = 'https://seasonaljobs.dol.gov';
const COOLWORKS_URL = 'https://www.coolworks.com';
// Única página monitorada da CoolWorks: vagas e empresas que aceitam visto J1/H2B.
// O RSS que a página anuncia (international-job-seekers.xml) responde 404, por isso o HTML é lido direto.
const COOLWORKS_INTL_URL = `${COOLWORKS_URL}/international-job-seekers`;
const H2_URL = 'https://www.h2jobboard.com';
const CHECK_INTERVAL_MINUTES = 5;
const MAX_SEEN_JOBS = 2000;
const MAX_SEEN_COOLWORKS = 1000;
const MAX_SEEN_H2 = 1000;
// 30 vagas por página: 5 páginas cobrem uns dias de computador desligado
const MAX_H2_PAGES = 5;
const H2_PAGE_DELAY_MS = 1000; // o robots.txt do site pede 1 s entre consultas
const MAX_NEW_JOBS = 100;

// Caminho absoluto: no service worker, 'icons/...' seria resolvido a partir de /background/
const ICON_URL = chrome.runtime.getURL('icons/icon128.png');
const JOBS_VIEW_URL = chrome.runtime.getURL('popup/popup.html?view=jobs');

let isChecking = false;

// Antes de existir um liga/desliga por site, o único switch (isMonitorActive) valia só para o SeasonalJobs
function resolveSites(data) {
  const sites = data.monitorSites || { seasonaljobs: data.isMonitorActive !== false, coolworks: true };
  // Quem já usava a extensão tem a escolha salva sem o H2 Job Board, que entrou em 16/12/2026: nasce ligado
  return { h2jobboard: true, ...sites };
}

function ensureAlarm() {
  chrome.alarms.get('checkJobsAlarm', (alarm) => {
    if (!alarm || alarm.periodInMinutes !== CHECK_INTERVAL_MINUTES) {
      chrome.alarms.create('checkJobsAlarm', { periodInMinutes: CHECK_INTERVAL_MINUTES, delayInMinutes: 0.1 });
    }
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  const data = await chrome.storage.local.get(['isMonitorActive', 'monitorSites', 'newJobs', 'seenJobs']);
  // Os switches do popup nascem marcados; o storage precisa refletir isso desde o início
  if (data.monitorSites === undefined) {
    await chrome.storage.local.set({ monitorSites: resolveSites(data) });
    await chrome.storage.local.remove('isMonitorActive');
  }
  // Histórico da 1ª versão do monitor da CoolWorks (feed whats-new.xml), substituída pela página J1/H2B
  await chrome.storage.local.remove(['seenCoolworks', 'coolworksSeeded']);
  // A 1ª versão dos textos com IA (commit fb71c03, nunca publicada) guardava chave e PDF no storage.local, que os
  // content scripts leem; hoje ficam no cofre (lib/vault.js). Apaga a sobra sem copiar o valor.
  await chrome.storage.local.remove(['aiKeyClaude', 'aiKeyGemini', 'resumePdf']);
  // Só zera o histórico numa instalação nova — num update/reload manteria as vagas já vistas
  if (details.reason === 'install') {
    await chrome.storage.local.set({ seenJobs: [], seededKeywords: [], cwSeen: [], cwSeeded: false, newJobs: [] });
  } else if (data.newJobs === undefined) {
    // Na atualização que inaugura a lista de vagas novas, retira as últimas 18 vagas do seenJobs para que a
    // verificação imediata recupere o último lote que tinha saído apenas no aviso-resumo sem lista.
    const seenJobs = Array.isArray(data.seenJobs) ? data.seenJobs.slice(0, -18) : [];
    await chrome.storage.local.set({ seenJobs, newJobs: [] });
  }
  ensureAlarm();
  checkNewJobs();
});

chrome.runtime.onStartup.addListener(ensureAlarm);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'checkJobsAlarm') {
    checkNewJobs();
  }
});

// Popup pede verificação imediata (botão "Verificar agora", ao adicionar vaga e ao ligar um site);
// as páginas pedem o perfil do H2 Job Board e os textos com IA
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'checkNow') {
    checkNewJobs().then(sendResponse);
    return true;
  }
  if (msg && msg.type === 'getH2Profile') {
    readH2Profile().then(sendResponse);
    return true;
  }
  // Textos com IA: a resposta leva só { text }, { error } ou { disabled } — a chave nunca sai do service worker
  if (msg && msg.type === 'aiWrite') {
    if (typeof aiWriteForTab !== 'function') { sendResponse(AI_NOT_LOADED); return; }
    aiWriteForTab(sender && sender.tab ? sender.tab.id : 'extensão', msg.kind, msg.job).then(sendResponse);
    return true;
  }
  if (msg && msg.type === 'aiTest') {
    if (typeof aiTestFromExtension !== 'function') { sendResponse(AI_NOT_LOADED); return; }
    aiTestFromExtension(sender).then(sendResponse);
    return true;
  }
});

// Textos do candidato para o H2 Job Board. Passa por aqui porque, lido direto pela página, o arquivo teria de ser
// web_accessible_resources — e o site poderia abrir os dados pessoais.
async function readH2Profile() {
  try {
    const res = await fetch(chrome.runtime.getURL('perfil/h2-perfil.json'), { cache: 'no-store' });
    return { profile: await res.json() };
  } catch (e) {
    console.error('Perfil do H2 Job Board:', e);
    return { error: e instanceof SyntaxError ? 'perfil/h2-perfil.json tem erro de digitação' : 'Falta o arquivo perfil/h2-perfil.json' };
  }
}

async function checkNewJobs() {
  if (isChecking) return { skipped: true };
  isChecking = true;

  try {
    const data = await chrome.storage.local.get([
      'keywordProfiles', 'isMonitorActive', 'monitorSites',
      'seenJobs', 'seededKeywords', 'cwSeen', 'cwSeeded', 'h2Seen', 'h2Floor'
    ]);

    const sites = resolveSites(data);
    if (!sites.seasonaljobs && !sites.coolworks && !sites.h2jobboard) return { paused: true };

    const keywords = Object.keys(data.keywordProfiles || {});
    const errors = [];
    let newCount = 0;

    if (sites.seasonaljobs) newCount += await checkSeasonalJobs(keywords, data, errors);
    if (sites.coolworks) newCount += await checkCoolworks(data, errors);
    if (sites.h2jobboard) newCount += await checkH2JobBoard(data, errors);

    const lastCheck = { time: Date.now(), newCount, errors };
    await chrome.storage.local.set({ lastCheck });
    return lastCheck;
  } finally {
    isChecking = false;
  }
}

// Muitas vagas novas de uma vez (dias com o computador desligado, site religado) viravam um aviso por vaga,
// cada um esperando clique. Decisão do usuário (10/11/2026): até 5 por site, um por vaga; acima disso, um resumo.
// Em 20/11/2026: toda vaga nova fica acumulada em newJobs e o resumo abre a lista de vagas novas da extensão.
const SUMMARY_ABOVE = 5;

// Lê newJobs do storage só depois que os fetches de rede do site terminaram: evita sobrescrever uma vaga que o
// usuário marcou como aberta (ou limpou) enquanto as requisições de outro site ainda estavam em andamento.
async function appendNewJobs(alerts, siteLabel) {
  const { newJobs } = await chrome.storage.local.get(['newJobs']);
  const existing = Array.isArray(newJobs) ? newJobs : [];
  const existingIds = new Set(existing.map(j => j.id));
  const now = Date.now();
  const added = alerts
    .filter(a => !existingIds.has(a.id))
    .map(a => ({
      id: a.id,
      url: a.url,
      title: a.name,
      company: a.company || '',
      location: a.location || '',
      keyword: a.keyword || '',
      site: siteLabel,
      foundAt: now,
      opened: false
    }));
  return [...added, ...existing].slice(0, MAX_NEW_JOBS);
}

// alerts: [{ id, url, title, message, name, company, location, keyword }] de um site; site: { label }
function deliverAlerts(alerts, site) {
  if (alerts.length <= SUMMARY_ABOVE) {
    alerts.forEach(a => notify(a.id, a.title, a.message));
    return;
  }
  const names = alerts.slice(0, 3).map(a => a.name).join(', ');
  // O id leva o endereço da tela de vagas novas: o service worker pode ter sido descarregado até o clique
  notify(`url:${Date.now()}:${JOBS_VIEW_URL}`, `${alerts.length} vagas novas — ${site.label}`, `${names} e mais ${alerts.length - 3}`);
}

function notify(id, title, message) {
  chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: ICON_URL,
    title,
    message,
    priority: 2,
    requireInteraction: true
  });
}

// ---------- SeasonalJobs (API do Azure Search) ----------

async function fetchJobs(keyword) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify({
      search: keyword,
      searchMode: 'all', // "Line Cook" exige as duas palavras, não uma ou outra
      filter: 'active eq true', // sem isso a API devolve vagas encerradas/pendentes
      orderby: 'dhTimestamp desc',
      // Desde 14/10/2026 a API só aceita top 1, 10 ou 12 (qualquer outro valor = HTTP 400 "The request is invalid.").
      // 10 é o tamanho de página que o próprio site usa; a cada 5 min sobra folga, saem poucas vagas por dia por palavra-chave.
      top: 10,
      select: 'case_number,case_id,job_title,employer_business_name,worksite_city,worksite_state,employer_city'
    })
  });

  if (!response.ok) {
    // A API devolve o motivo em JSON: {"error":"The request is invalid.","hint":"..."}
    const body = await response.json().catch(() => ({}));
    throw new Error(`HTTP ${response.status}${body.error ? ` (${body.error})` : ''}`);
  }

  const json = await response.json();
  return json.value || [];
}

async function checkSeasonalJobs(keywords, data, errors) {
  const seen = new Set(data.seenJobs || []);
  const seeded = new Set((data.seededKeywords || []).filter(kw => keywords.includes(kw)));
  const alerts = [];

  for (const keyword of keywords) {
    try {
      const jobs = await fetchJobs(keyword);
      // Primeira busca de uma palavra-chave só registra o que já existe, sem notificar
      const isBaseline = !seeded.has(keyword);

      for (const job of jobs) {
        const jobId = job.case_number || job.case_id;
        if (!jobId || seen.has(jobId)) continue;
        seen.add(jobId);
        if (isBaseline) continue;

        const city = job.worksite_city || job.employer_city || '';
        const state = job.worksite_state || '';
        const location = `${city}${state ? ', ' + state : ''}`;
        alerts.push({
          id: `job-${jobId}`,
          url: `${SITE_URL}/jobs/${jobId}`,
          title: `Nova vaga: ${job.job_title}`,
          message: `${job.employer_business_name || ''}\n${location} · busca "${keyword}"`,
          name: job.job_title,
          company: job.employer_business_name || '',
          location,
          keyword
        });
      }

      seeded.add(keyword);
    } catch (err) {
      console.error('Erro ao buscar vagas para', keyword, err);
      errors.push(`SeasonalJobs · ${keyword}: ${err.message}`);
    }
  }

  let seenJobs = [...seen];
  if (seenJobs.length > MAX_SEEN_JOBS) {
    seenJobs = seenJobs.slice(seenJobs.length - MAX_SEEN_JOBS);
  }

  const toSave = { seenJobs, seededKeywords: [...seeded] };
  if (alerts.length) toSave.newJobs = await appendNewJobs(alerts, 'SeasonalJobs');
  await chrome.storage.local.set(toSave);
  deliverAlerts(alerts, { label: 'SeasonalJobs' });
  return alerts.length;
}

// ---------- CoolWorks (página J1/H2B) ----------

// fromCodePoint, não fromCharCode: emoji (acima de 0xFFFF) viraria outro caractere. Código inválido fica como veio.
const fromCode = (code, original) => (code <= 0x10FFFF ? String.fromCodePoint(code) : original);

function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (entity, code) => fromCode(Number(code), entity))
    .replace(/&#x([0-9a-f]+);/gi, (entity, code) => fromCode(parseInt(code, 16), entity))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

async function fetchText(url, credentials = 'include') {
  // A CoolWorks está atrás do Cloudflare, que barra cliente que não parece navegador ("Just a moment...").
  // Mandar os cookies do Chrome (cf_clearance de quando o usuário navega no site) evita cair no desafio.
  const response = await fetch(url, { cache: 'no-store', credentials });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.text();
}

// Service worker não tem DOMParser; o HTML da CoolWorks é gerado por template e é regular o bastante para regex.
// A página tem dois tipos de card: vaga (article.job-post → highlighted-job/help-wanted) e empresa (article.employer-profile).
function parseInternationalPage(html) {
  const posts = [];
  const profiles = [];

  for (const [, attrs, block] of html.matchAll(/<article([^>]*)>([\s\S]*?)<\/article>/g)) {
    // Primeiro link com texto para a vaga (o da foto não tem texto)
    const job = block.match(/<a[^>]*href="(\/[^"]+\/(?:highlighted-job|help-wanted)\/(\d+)[^"]*)"[^>]*>([^<]+)<\/a>/);
    if (job) {
      const company = block.match(/<h5[^>]*>\s*<a[^>]*>([^<]+)<\/a>/);
      const locations = [...block.matchAll(/<span class="location">([^<]+)<\/span>/g)].map(m => decodeEntities(m[1]));
      posts.push({
        id: job[2],
        // href vem do HTML: "&amp;" tem de virar "&" antes de ir para o clique da notificação
        path: decodeEntities(job[1]),
        title: decodeEntities(job[3]),
        company: company ? decodeEntities(company[1]) : '',
        location: locations.join(' · ')
      });
      continue;
    }

    // Cards de artigo/recurso da página também são <article>; empresa só nos cards de perfil
    if (!/employer-profile|featured/.test(attrs)) continue;
    const profile = block.match(/<a[^>]*href="(\/[^"\/]+\/profile)"[^>]*>([^<]+)<\/a>/);
    if (profile) {
      profiles.push({ path: decodeEntities(profile[1]), name: decodeEntities(profile[2]) });
    }
  }

  return { posts, profiles };
}

// Vagas do perfil ("Current Job Openings"): não têm página própria, só o card <turbo-frame id="job_N">
function parseProfileOpenings(html) {
  // Todo perfil real tem o bloco <turbo-frame id="profile_N"> (até o que não tem vaga). Sem ele, a resposta é
  // bloqueio (o desafio do Cloudflare pode vir com 200) ou o layout mudou: lida como "0 vagas", marcaria a lista
  // como conhecida e, na leitura boa seguinte, as vagas antigas chegariam todas como novas.
  // Atributos em qualquer ordem: a página já traz frames com a classe antes do id (id="job-openings").
  if (!/<turbo-frame\b[^>]*\bid="profile_\d+"/.test(html)) throw new Error('perfil sem o bloco da empresa (bloqueio ou layout mudou)');
  const openings = [];
  for (const [, id, block] of html.matchAll(/<turbo-frame\b[^>]*\bid="job_(\d+)"[^>]*>([\s\S]*?)<\/turbo-frame>/g)) {
    const title = block.match(/<h4[^>]*>([^<]+)<\/h4>/);
    openings.push({ id, title: title ? decodeEntities(title[1]) : 'Vaga' });
  }
  return openings;
}

async function checkCoolworks(data, errors) {
  let page;
  try {
    page = parseInternationalPage(await fetchText(COOLWORKS_INTL_URL));
    // Nenhuma vaga nem empresa = layout mudou ou bloqueio (o desafio do Cloudflare pode vir com 200). Vira erro:
    // senão o monitor pararia calado e, no registro inicial, a leitura boa seguinte avisaria tudo de uma vez.
    if (!page.posts.length && !page.profiles.length) throw new Error('página J1/H2B sem vagas nem empresas');
  } catch (err) {
    console.error('Erro ao ler a página J1/H2B da CoolWorks', err);
    errors.push(`CoolWorks: ${err.message}`);
    return 0;
  }

  const seen = new Set(data.cwSeen || []);
  // Primeira leitura só registra o que já existe, sem notificar. Todas as vagas da página aceitam visto,
  // então não há filtro por palavra-chave: toda vaga nova avisa.
  const isBaseline = !data.cwSeeded;
  const alerts = [];

  // O id da notificação carrega o caminho da vaga: o service worker pode ter sido descarregado até o clique
  const alert = (path, title, message, name, company = '', location = '') =>
    alerts.push({ id: `cw-${path}`, url: COOLWORKS_URL + path, title, message, name, company, location, keyword: '' });

  // Devolve se a chave já era conhecida e a põe no fim da lista: o corte do limite só tira o que saiu da página
  const markSeen = (key) => {
    const known = seen.delete(key);
    seen.add(key);
    return known;
  };

  for (const post of page.posts) {
    if (markSeen(`post:${post.id}`) || isBaseline) continue;
    alert(post.path, `Nova vaga J1/H2B: ${post.title}`, `${post.company}\n${post.location}`, post.title, post.company, post.location);
  }

  // As empresas da página listam vagas no próprio perfil, que não aparecem na lista de vagas
  for (const profile of page.profiles) {
    const isNewProfile = !markSeen(`profile:${profile.path}`);
    let openings = null;
    try {
      openings = parseProfileOpenings(await fetchText(COOLWORKS_URL + profile.path));
    } catch (err) {
      console.error('Erro ao ler o perfil', profile.path, err);
      errors.push(`CoolWorks · ${profile.name}: ${err.message}`);
    }

    if (isNewProfile && !isBaseline) {
      // Empresa nova na página: um aviso só, em vez de um por vaga do perfil
      const count = openings === null ? 'veja as vagas no perfil'
        : openings.length === 1 ? '1 vaga no perfil' : `${openings.length} vagas no perfil`;
      alert(`${profile.path}#job-openings`, `Nova empresa J1/H2B: ${profile.name}`, count, `${profile.name} (empresa nova)`, profile.name, count);
    }
    if (openings === null) continue;

    // Vaga do perfil só avisa depois que a lista dele foi lida uma vez: perfil que falhou no registro inicial
    // ou acabou de entrar na página (já avisado acima como empresa nova) tem as vagas registradas em silêncio.
    const listKnown = markSeen(`openings:${profile.path}`);
    for (const opening of openings) {
      if (markSeen(`opening:${opening.id}`) || isBaseline || !listKnown) continue;
      alert(`${profile.path}#job_${opening.id}`, `Nova vaga J1/H2B: ${opening.title}`, profile.name, opening.title, profile.name, '');
    }
  }

  let cwSeen = [...seen];
  if (cwSeen.length > MAX_SEEN_COOLWORKS) {
    cwSeen = cwSeen.slice(cwSeen.length - MAX_SEEN_COOLWORKS);
  }

  // Página lida = registro inicial feito. Um perfil que falhar não trava mais o monitor: as vagas dele são
  // registradas em silêncio quando voltar a responder (chave openings:<perfil>)
  const toSave = { cwSeen, cwSeeded: true };
  if (alerts.length) toSave.newJobs = await appendNewJobs(alerts, 'CoolWorks J1/H2B');
  await chrome.storage.local.set(toSave);
  deliverAlerts(alerts, { label: 'CoolWorks J1/H2B' });
  return alerts.length;
}

// ---------- H2 Job Board (lista de vagas, da mais nova para a mais antiga) ----------

// A página traz a lista num <script>: window.jobsList = window.jobsList.concat([{...}, ...]);
function parseH2Jobs(html) {
  const jobs = [];
  for (const [, json] of html.matchAll(/window\.jobsList\.concat\((\[.*\])\)/g)) jobs.push(...JSON.parse(json));
  return jobs.filter(job => job.id && job.posted_at && job.job_details_path);
}

async function fetchH2Page(page) {
  // Lista pública: vai sem os cookies, para não usar a sessão do usuário no site
  return parseH2Jobs(await fetchText(`${H2_URL}/jobs${page > 1 ? `?page=${page}` : ''}`, 'omit'));
}

// Vaga nova = número ainda não visto e publicada depois do piso (a mais antiga da primeira leitura). Só o número não
// basta: quando uma vaga sai do ar, uma antiga da página 2 sobe para a 1 e chegaria como nova.
async function checkH2JobBoard(data, errors) {
  const seen = new Set((data.h2Seen || []).map(String));
  const isBaseline = !data.h2Floor;
  const isNew = job => !seen.has(String(job.id)) && job.posted_at > data.h2Floor;
  const found = new Map();
  let floor = data.h2Floor;

  try {
    for (let page = 1; page <= MAX_H2_PAGES; page++) {
      if (page > 1) await new Promise(resolve => setTimeout(resolve, H2_PAGE_DELAY_MS));
      let jobs;
      try {
        jobs = await fetchH2Page(page);
      } catch (err) {
        if (page > 1 && err.message === 'HTTP 404') break; // passou da última página
        throw err;
      }
      if (!jobs.length) {
        if (page > 1) break;
        throw new Error('lista de vagas não encontrada (bloqueio ou layout mudou)');
      }
      if (isBaseline) {
        // Primeira leitura só registra o que já existe, sem notificar
        jobs.forEach(job => seen.add(String(job.id)));
        floor = jobs.map(job => job.posted_at).sort()[0];
        break;
      }
      jobs.filter(isNew).forEach(job => found.set(String(job.id), job));
      // A última da página ainda é nova: pode haver mais na seguinte (computador desligado, site religado)
      if (!isNew(jobs[jobs.length - 1])) break;
    }
  } catch (err) {
    // Nada é salvo: se a página 2 falhou, marcar a 1 como vista faria as vagas da 2 se perderem
    console.error('Erro ao ler as vagas do H2 Job Board', err);
    errors.push(`H2JobBoard: ${err.message}`);
    return 0;
  }

  const alerts = [...found.values()].map(job => {
    // O site cadastra o empregador com o número do caso na frente: "H-400-26338-406116 Cody Landscape"
    const company = String((job.employer || {}).name || '').replace(/^H-\d{3}-\d{5}-\d{6}\s*/i, '').trim();
    const location = String(job.location || '').replace(/, United States$/, '');
    return {
      id: `h2-${job.job_details_path}`,
      url: H2_URL + job.job_details_path,
      title: `Nova vaga H2: ${job.title}`,
      message: `${company}\n${location}`,
      name: job.title,
      company,
      location,
      keyword: ''
    };
  });

  // Da mais antiga para a mais nova: o corte do limite tira as antigas
  const h2Seen = [...seen, ...[...found.keys()].reverse()].slice(-MAX_SEEN_H2);
  const toSave = { h2Seen, h2Floor: floor };
  if (alerts.length) toSave.newJobs = await appendNewJobs(alerts, 'H2 Job Board');
  await chrome.storage.local.set(toSave);
  deliverAlerts(alerts, { label: 'H2 Job Board' });
  return alerts.length;
}

async function markJobOpened(notificationId) {
  const { newJobs } = await chrome.storage.local.get(['newJobs']);
  if (!Array.isArray(newJobs)) return;
  await chrome.storage.local.set({
    newJobs: newJobs.map(j => (j.id === notificationId ? { ...j, opened: true } : j))
  });
}

// Quando clicar na notificação, abre a página da vaga (ou a lista de vagas novas, no aviso-resumo)
chrome.notifications.onClicked.addListener(async (notificationId) => {
  if (notificationId.startsWith('job-')) {
    const jobId = notificationId.replace('job-', '');
    chrome.tabs.create({ url: `${SITE_URL}/jobs/${jobId}` });
    chrome.notifications.clear(notificationId);
    await markJobOpened(notificationId);
  } else if (notificationId.startsWith('cw-')) {
    chrome.tabs.create({ url: COOLWORKS_URL + notificationId.slice(3) });
    chrome.notifications.clear(notificationId);
    await markJobOpened(notificationId);
  } else if (notificationId.startsWith('h2-')) {
    chrome.tabs.create({ url: H2_URL + notificationId.slice(3) });
    chrome.notifications.clear(notificationId);
    await markJobOpened(notificationId);
  } else if (notificationId.startsWith('url:')) {
    // Aviso-resumo: "url:<hora>:<endereço>" — o endereço tem ":" (https: ou chrome-extension:), por isso o resto inteiro
    chrome.tabs.create({ url: notificationId.split(':').slice(2).join(':') });
    chrome.notifications.clear(notificationId);
  }
});
