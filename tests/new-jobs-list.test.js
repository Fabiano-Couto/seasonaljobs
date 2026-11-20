// Defeito (20/11/2026): quando surgiam várias vagas novas enquanto a extensão estava desligada ou sem uso, o usuário
// só via "18 vagas novas" no rodapé do popup e no aviso-resumo, sem lista das vagas para escolher qual abrir.
// Regras protegidas aqui:
//   1. o popup lista as vagas novas acumuladas (cargo, empresa · local, site · palavra-chave, estado Nova / ✓ Aberta)
//      e mostra no título quantas ainda não foram abertas;
//   2. clicar numa vaga da lista marca opened: true no storage, atualiza o item para "✓ Aberta" e abre a URL exata da
//      vaga em nova aba;
//   3. o botão Limpar esvazia newJobs no storage e esconde a seção no popup; o botão Abrir em aba abre a tela cheia
//      popup/popup.html?view=jobs;
//   4. no modo ?view=jobs (aberto pelo aviso-resumo ou pelo botão Abrir em aba), o body recebe a classe jobs-view e a
//      seção permanece visível mesmo vazia, informando que não há vagas acumuladas.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const POPUP_JS = path.join(__dirname, '..', 'popup', 'popup.js');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...names) => names.forEach(n => set.add(n)),
    remove: (...names) => names.forEach(n => set.delete(n)),
    toggle: (name, force) => {
      const shouldHave = force !== undefined ? Boolean(force) : !set.has(name);
      if (shouldHave) set.add(name); else set.delete(name);
      return shouldHave;
    },
    contains: (name) => set.has(name),
    toString: () => [...set].join(' ')
  };
}

function makeElement(id = '', initialClasses = []) {
  const listeners = {};
  const children = [];
  return {
    id,
    value: '',
    textContent: '',
    title: '',
    disabled: false,
    checked: true,
    dataset: {},
    style: {},
     onclick: null,
    children,
    classList: makeClassList(initialClasses),
    set className(val) {
      this.classList = makeClassList(String(val).split(/\s+/).filter(Boolean));
    },
    get className() {
      return this.classList.toString();
    },
    set innerHTML(val) {
      if (val === '') children.length = 0;
    },
    get innerHTML() {
      return '';
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    remove() {},
    focus() {},
    addEventListener(type, fn) {
      (listeners[type] = listeners[type] || []).push(fn);
    },
    trigger(type, event = {}) {
      (listeners[type] || []).forEach(fn => fn(event));
    }
  };
}

function loadPopup({ search = '', stored = {} } = {}) {
  const store = { ...stored };
  const openedTabs = [];
  const storageListeners = [];
  const elements = {
    'keyword-input': makeElement('keyword-input'),
    'add-btn': makeElement('add-btn'),
    'keyword-list': makeElement('keyword-list'),
    'template-section': makeElement('template-section', ['hidden']),
    'current-keyword-label': makeElement('current-keyword-label'),
    'email-body': makeElement('email-body'),
    'save-status': makeElement('save-status'),
    'resume-link': makeElement('resume-link'),
    'email-client': makeElement('email-client'),
    'gmail-account-group': makeElement('gmail-account-group'),
    'gmail-account': makeElement('gmail-account'),
    'status-text': makeElement('status-text'),
    'last-check-text': makeElement('last-check-text'),
    'check-now-btn': makeElement('check-now-btn'),
    'keyword-hint': makeElement('keyword-hint'),
    'close-template-btn': makeElement('close-template-btn'),
    'new-jobs-section': makeElement('new-jobs-section', ['hidden']),
    'new-jobs-title': makeElement('new-jobs-title'),
    'new-jobs-hint': makeElement('new-jobs-hint'),
    'new-jobs-list': makeElement('new-jobs-list'),
    'open-jobs-tab-btn': makeElement('open-jobs-tab-btn'),
    'clear-jobs-btn': makeElement('clear-jobs-btn')
  };
  const toggleSj = makeElement();
  toggleSj.dataset.site = 'seasonaljobs';
  const toggleCw = makeElement();
  toggleCw.dataset.site = 'coolworks';
  const body = makeElement('body');
  let domReady = null;

  const sandbox = {
    console,
    Date,
    Set,
    Array,
    Object,
    URLSearchParams,
    setTimeout: () => 1,
    clearTimeout: () => {},
    alert: () => {},
    location: { search },
    document: {
      body,
      addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') domReady = fn; },
      getElementById: (id) => elements[id] || null,
      querySelectorAll: (sel) => {
        if (sel === 'input[data-site]') return [toggleSj, toggleCw];
        if (sel === '.site-link') return [];
        if (sel === '#keyword-list li') return elements['keyword-list'].children;
        return [];
      },
      createElement: (tag) => makeElement(tag)
    },
    chrome: {
      runtime: {
        getURL: (p) => `chrome-extension://teste/${p}`,
        sendMessage: (msg, cb) => { if (cb) cb(); }
      },
      tabs: {
        create: (opts) => openedTabs.push(opts.url)
      },
      storage: {
        onChanged: { addListener: (fn) => storageListeners.push(fn) },
        local: {
          get: (keys, cb) => {
            if (Array.isArray(keys)) {
              cb(Object.fromEntries(keys.filter(k => k in store).map(k => [k, store[k]])));
            } else {
              const res = { ...keys };
              Object.keys(keys).forEach(k => { if (k in store) res[k] = store[k]; });
              cb(res);
            }
          },
          set: (vals, cb) => {
            Object.assign(store, vals);
            if (cb) cb();
          }
        }
      }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(POPUP_JS, 'utf8'), sandbox, { filename: POPUP_JS });
  domReady();
  return { elements, body, store, openedTabs, storageListeners };
}

const SAMPLE_JOBS = [
  {
    id: 'job-H-400-1',
    url: 'https://seasonaljobs.dol.gov/jobs/H-400-1',
    title: 'Kitchen Steward',
    company: 'Grand Hotel',
    location: 'Mackinac Island, MI',
    keyword: 'Cook',
    site: 'SeasonalJobs',
    foundAt: 1700000000000,
    opened: false
  },
  {
    id: 'cw-/resort/highlighted-job/2',
    url: 'https://www.coolworks.com/resort/highlighted-job/2',
    title: 'Landscaper',
    company: 'Yellowstone Club',
    location: 'Big Sky, Montana',
    keyword: '',
    site: 'CoolWorks J1/H2B',
    foundAt: 1700000000000,
    opened: true
  }
];

test('popup mostra as vagas novas com título, empresa/local, site/busca e contagem de não abertas', () => {
  const { elements } = loadPopup({ stored: { newJobs: SAMPLE_JOBS } });
  assert.equal(elements['new-jobs-section'].classList.contains('hidden'), false);
  assert.equal(elements['new-jobs-title'].textContent, '🆕 Vagas Novas (1 não aberta de 2)');

  const items = elements['new-jobs-list'].children;
  assert.equal(items.length, 2);
  assert.equal(items[0].className, 'new-job-item');
  assert.equal(items[0].children[0].children[0].textContent, 'Kitchen Steward');
  assert.equal(items[0].children[0].children[1].textContent, 'Nova');
  assert.equal(items[0].children[1].textContent, 'Grand Hotel · Mackinac Island, MI');
  assert.equal(items[0].children[2].textContent, 'SeasonalJobs · busca "Cook"');

  assert.equal(items[1].className, 'new-job-item opened');
  assert.equal(items[1].children[0].children[1].textContent, '✓ Aberta');
  assert.equal(items[1].children[2].textContent, 'CoolWorks J1/H2B');
});

test('clicar numa vaga da lista marca como aberta no storage, atualiza o estado para todas abertas e abre a vaga em nova aba', () => {
  const { elements, store, openedTabs } = loadPopup({ stored: { newJobs: SAMPLE_JOBS.map(j => ({ ...j })) } });
  const firstItem = elements['new-jobs-list'].children[0];
  firstItem.onclick();

  assert.deepEqual(openedTabs, ['https://seasonaljobs.dol.gov/jobs/H-400-1']);
  assert.deepEqual(store.newJobs.map(j => j.opened), [true, true]);
  assert.equal(elements['new-jobs-title'].textContent, '🆕 Vagas Novas (2 · todas abertas)');
  assert.equal(elements['new-jobs-list'].children[0].className, 'new-job-item opened');
  assert.equal(elements['new-jobs-list'].children[0].children[0].children[1].textContent, '✓ Aberta');
});

test('botão Abrir em aba abre a página dedicada e botão Limpar esvazia newJobs e esconde a seção no popup', () => {
  const { elements, store, openedTabs } = loadPopup({ stored: { newJobs: SAMPLE_JOBS } });
  elements['open-jobs-tab-btn'].trigger('click');
  assert.deepEqual(openedTabs, ['chrome-extension://teste/popup/popup.html?view=jobs']);

  elements['clear-jobs-btn'].trigger('click');
  assert.deepEqual(Array.from(store.newJobs), []);
  assert.equal(elements['new-jobs-list'].children.length, 0);
  assert.equal(elements['new-jobs-section'].classList.contains('hidden'), true);
});

test('modo ?view=jobs ativa a classe jobs-view no body e mantém a seção visível mesmo quando a lista está vazia', () => {
  const { elements, body } = loadPopup({ search: '?view=jobs', stored: { newJobs: [] } });
  assert.equal(body.classList.contains('jobs-view'), true);
  assert.equal(elements['new-jobs-section'].classList.contains('hidden'), false);
  assert.equal(elements['new-jobs-title'].textContent, '🆕 Vagas Novas (0)');
  assert.equal(elements['new-jobs-hint'].textContent, 'Nenhuma vaga nova acumulada no momento.');
  assert.equal(elements['clear-jobs-btn'].classList.contains('hidden'), true);
});
