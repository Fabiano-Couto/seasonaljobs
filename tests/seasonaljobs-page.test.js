// Achado do revisor (10/11/2026): na página do SeasonalJobs a extensão lia document.body.innerText duas vezes a
// cada verificação de 1 s (uma para o e-mail, outra para a empresa) — cada leitura força o layout da página
// inteira. Regra: uma leitura por verificação, com e-mail, cargo e empresa saindo do mesmo texto.
//
// O texto segue o formato da página de vaga do DOL usado pelas regras desde a sessão 1 ("Email address to
// Apply:", "Company Name:" com o nome na linha de baixo). Este teste foi escrito depois da mudança; o vermelho
// foi provado pela sabotagem (voltar a segunda leitura derruba o teste).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const CONTENT_JS = path.join(__dirname, '..', 'content', 'content.js');
const DOL_PAGE_TEXT = 'Line Cook\nJob Details\nCompany Name:\nAcme Resort LLC\nWorksite: Aspen, CO\nEmail address to Apply: candidaturas@example.com\n';

test('SeasonalJobs: a página é lida uma vez por verificação e dá e-mail, cargo e empresa', () => {
  let innerTextReads = 0;
  const body = {
    get innerText() { innerTextReads++; return DOL_PAGE_TEXT; },
    textContent: DOL_PAGE_TEXT
  };
  const sandbox = {
    console,
    setInterval: () => 0,
    location: { hostname: 'seasonaljobs.dol.gov', pathname: '/jobs/H-400-26260-242502' },
    document: {
      body,
      querySelector: () => null,
      querySelectorAll: (s) => (s === 'h1, h2, h3, .text-2xl, .text-3xl, .font-bold' ? [{ textContent: 'Line Cook' }] : [])
    },
    chrome: { storage: { local: { get() {} }, onChanged: { addListener() {} } } }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(CONTENT_JS, 'utf8'), sandbox, { filename: CONTENT_JS });

  const job = sandbox.extractSeasonalJobs();
  assert.equal(job.email, 'candidaturas@example.com');
  assert.equal(job.jobTitle, 'Line Cook');
  assert.equal(job.companyName, 'Acme Resort LLC');
  assert.equal(innerTextReads, 1);
});

// ---------- Origem da vaga no e-mail (pedido de 18/12/2026) ----------
// Recrutadores respondiam que não tinham vaga para quem escreve direto: o e-mail passa a dizer que a vaga foi vista no
// SeasonalJobs, com o ETA Case Number e o link. Formato do texto conferido no print da página real.

function readPage({ pathname, text }) {
  const sandbox = {
    console,
    setInterval: () => 0,
    location: { hostname: 'seasonaljobs.dol.gov', pathname },
    document: { body: { innerText: text, textContent: text }, querySelector: () => null, querySelectorAll: () => [] },
    chrome: { storage: { local: { get() {} }, onChanged: { addListener() {} } } }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(CONTENT_JS, 'utf8'), sandbox, { filename: CONTENT_JS });
  return { ctx: sandbox, job: sandbox.extractSeasonalJobs() };
}

const SITE = 'I found your job posting on SeasonalJobs.dol.gov, the U.S. Department of Labor website';
const sourceFor = number => `${SITE} (ETA Case Number: ${number}):\nhttps://seasonaljobs.dol.gov/jobs/${number}`;
const withCase = number => `${DOL_PAGE_TEXT}Job Order Details\nETA Case Number:\n${number}\nMultiple Worksites:\nYes\n`;

test('origem: número do caso e link saem do endereço da vaga aberta', () => {
  const { job } = readPage({ pathname: '/jobs/H-400-26260-242502', text: withCase('H-400-11111-111111') });
  assert.equal(job.source, sourceFor('H-400-26260-242502'));
});

test('origem: sem o caso no endereço (vaga aberta na busca), vale o ETA Case Number do texto', () => {
  assert.equal(readPage({ pathname: '/jobs', text: withCase('H-400-26260-242502') }).job.source, sourceFor('H-400-26260-242502'));
  assert.equal(readPage({ pathname: '/jobs', text: withCase('JO-A-300-26260-242502') }).job.source, sourceFor('JO-A-300-26260-242502'));
});

test('origem: página sem número de caso cita só o site, sem link quebrado', () => {
  assert.equal(readPage({ pathname: '/jobs', text: DOL_PAGE_TEXT }).job.source, `${SITE}.`);
});

test('duas vagas iguais com casos diferentes têm chaves diferentes: o botão é refeito com o caso certo', () => {
  const first = readPage({ pathname: '/jobs/H-400-26260-242502', text: DOL_PAGE_TEXT });
  const second = readPage({ pathname: '/jobs/H-400-26260-242503', text: DOL_PAGE_TEXT });
  assert.notEqual(first.ctx.jobKeyOf(first.job), first.ctx.jobKeyOf(second.job));
});
