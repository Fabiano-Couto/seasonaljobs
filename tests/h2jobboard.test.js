// Pedido (15/12/2026): no H2 Job Board a candidatura rápida para na etapa "Additional Information", que pede quatro
// textos por vaga; o usuário colava a mesma carta trocando o nome da empresa à mão. Regras protegidas aqui:
//   1. cargo, empresa (sem o número do caso), estado e descrição saem do <script> da própria página;
//   2. a carta muda com a vaga: tipo, tarefas e exigências do anúncio;
//   3. a carta nunca afirma experiência que não está no perfil — tarefa não coberta entra como disposição;
//   4. texto do usuário não é trocado sem um segundo clique, e a extensão nunca avança nem envia;
//   5. os dados pessoais não vão para o git (repositório público) nem ficam abertos ao site.
// A vaga de tests/fixtures/ é a linha window.job da tela de candidatura real, baixada em 15/12/2026.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const profile = JSON.parse(read('perfil', 'h2-perfil.exemplo.json'));

function load({ document = {}, chrome = {} } = {}) {
  const ctx = { console: { ...console, error() {} }, setInterval: () => 0, document, chrome, Event: class { constructor(type) { this.type = type; } } };
  vm.createContext(ctx);
  vm.runInContext(read('content', 'h2jobboard.js'), ctx, { filename: 'h2jobboard.js' });
  return ctx;
}

const docWith = (...scripts) => ({ querySelectorAll: () => scripts.map(textContent => ({ textContent })) });
const job = (over = {}) => ({ title: 'Landscaper', company: 'Acme Lawn', state: 'Texas', description: '', ...over });

test('lê cargo, empresa sem o número do caso, estado e descrição da página real', () => {
  const ctx = load();
  const real = ctx.readH2Job(docWith('var x = 1;', read('tests', 'fixtures', 'h2jobboard-apply-window-job.txt')));
  assert.equal(real.title, 'Landscaper');
  assert.equal(real.company, 'Cody Landscape');
  assert.equal(real.state, 'Texas');
  assert.ok(real.description.startsWith('Job Duties: Duties may include: Care for established lawns by mowing'));
  assert.ok(!/[<>]/.test(real.description));
});

test('página sem a vaga, ou com JSON quebrado, devolve null', () => {
  const ctx = load();
  assert.equal(ctx.readH2Job(docWith('var x = 1;')), null);
  assert.equal(ctx.readH2Job(docWith('window.job = {"title": } ;')), null);
});

test('carta da vaga real, palavra por palavra', () => {
  const ctx = load();
  const real = ctx.readH2Job(docWith(read('tests', 'fixtures', 'h2jobboard-apply-window-job.txt')));
  const texts = ctx.buildH2Texts(real, profile);
  assert.equal(texts.coverLetter, [
    'Dear Cody Landscape Hiring Team,',
    'I am writing to apply for the Landscaper position in Texas. I have 2 years of groundskeeping experience at Example Park.',
    'In that role I handled lawn care, hedge trimming, and safe use of power tools. The job also includes mulching, irrigation and sprinkler work, and leaf cleanup, and I am ready to do that work the way your team does it.',
    'I have read the requirements in your posting and I am ready for lifting up to 75 lbs, weekend and holiday work, and outdoor work in any weather.',
    'Thank you for your time and consideration.',
    'Best regards,\nAlex Example'
  ].join('\n\n'));
  assert.equal(texts.education, 'High School Diploma – Example High School');
  assert.equal(texts.socialMedia, 'LinkedIn: https://www.linkedin.com/in/example\nWebsite: https://example.com');
});

test('o tipo da vaga muda a apresentação e põe a experiência certa primeiro', () => {
  const ctx = load();
  const cook = ctx.buildH2Texts(job({ title: 'Line Cook', description: 'Grill and clean.' }), profile);
  assert.match(cook.coverLetter, /I have 1 year of experience as a cook at Example Diner\. *\n\nThat job meant running the grill station and keeping the kitchen clean\./);
  assert.ok(cook.experience.startsWith('Cook – Example Diner'));
  assert.ok(ctx.buildH2Texts(job(), profile).experience.startsWith('Groundskeeper – Example Park'));
});

test('tipo da vaga pelo cargo, com títulos reais do site e os que confundem', () => {
  const ctx = load();
  const expected = {
    'Nursery Worker': 'landscaping', 'Lawn Treatment Tech': 'landscaping', 'Grounds Maintenance Worker': 'landscaping',
    'Landscaping and Groundskeeping Workers': 'landscaping', 'Front Desk': 'frontdesk', 'Housekeeping Attendants': 'housekeeping',
    'Civil Construction Laborer': 'construction', 'Hotel Maintenance': 'maintenance', 'Dining Room Attendant': 'food',
    'Kitchen Cleaner': 'food', 'Amusement Attendant': 'general'
  };
  for (const [title, type] of Object.entries(expected)) assert.equal(ctx.h2JobType(title), type, title);
});

test('tipo sem texto no perfil usa o geral', () => {
  const texts = load().buildH2Texts(job({ title: 'Front Desk', description: 'Greet guests.' }), profile);
  assert.match(texts.coverLetter, /I have 3 years of hands-on work experience\./);
});

test('tarefa fora do perfil entra como disposição, nunca como experiência', () => {
  const { coverLetter } = load().buildH2Texts(job({ description: 'Mowing, trimming, fertilizing and sod laying.' }), profile);
  assert.match(coverLetter, /In that role I handled lawn care and hedge trimming\. The job also includes sod installation and fertilizing, and I am ready/);
});

test('anúncio vago: habilidades do perfil, sem frase vazia nem marcador sobrando', () => {
  const { coverLetter } = load().buildH2Texts(job({ state: '', company: '', description: '' }), profile);
  assert.ok(coverLetter.startsWith('Dear Hiring Team,\n\nI am writing to apply for the Landscaper position. I have 2 years'));
  assert.match(coverLetter, /In that role I handled lawn care, hedge trimming, and basic repairs\.\n\nThank you/);
  assert.ok(!/\[|\]| {2}/.test(coverLetter));
});

test('exigências: peso, fim de semana, feriado e tempo', () => {
  const ctx = load();
  const list = (text) => Array.from(ctx.h2Requirements(text));
  assert.deepEqual(list('Must lift/carry 50 lbs., when necessary. Saturday and Sunday work required.'), ['lifting up to 50 lbs', 'weekend work']);
  assert.deepEqual(list('Able to lift 35lbs, often 40 pounds.'), ['lifting up to 40 lbs']);
  assert.deepEqual(list('Trucks may load up to 10,000 pounds.'), []);
  assert.deepEqual(list('Mowers weighing 60 lbs. Must work holidays.'), ['lifting up to 60 lbs', 'holiday work']);
  assert.deepEqual(list('No weekend work. Outdoor setting in all types of weather.'), ['outdoor work in any weather']);
  assert.deepEqual(list('3 months experience. Valid driver license. Drug test.'), []);
});

test('cargo todo em maiúsculas é normalizado; o misto fica igual', () => {
  const ctx = load();
  assert.equal(ctx.cleanH2Title('LANDSCAPE LABORER'), 'Landscape Laborer');
  assert.equal(ctx.cleanH2Title('Cook, AM/PM shift'), 'Cook, AM/PM shift');
});

// ---------- Formulário ----------

function fakeField(value = '') {
  return { value, events: [], dispatchEvent(e) { this.events.push(e.type); } };
}
const TEXTS = { coverLetter: 'carta', education: 'GED', experience: 'exp', socialMedia: 'redes' };

test('acha os campos pelo nome mostrado na tela, não pelo número', () => {
  const byName = {
    '[name="cover_letter"]': fakeField(), '[name="custom_fields[7][value]"]': fakeField(),
    '[name="custom_fields[8][value]"]': fakeField(), '[name="custom_fields[9][value]"]': fakeField()
  };
  const form = {
    querySelector: s => byName[s] || null,
    querySelectorAll: () => [
      { name: 'custom_fields[9][name]', value: 'Prior Education' },
      { name: 'custom_fields[7][name]', value: 'Prior Work Experience' },
      { name: 'custom_fields[8][name]', value: 'Social Media Info' }]
  };
  const fields = load().findH2Fields(form);
  assert.equal(fields.coverLetter, byName['[name="cover_letter"]']);
  assert.equal(fields.education, byName['[name="custom_fields[9][value]"]']);
  assert.equal(fields.experience, byName['[name="custom_fields[7][value]"]']);
  assert.equal(fields.socialMedia, byName['[name="custom_fields[8][value]"]']);
});

test('preenche o vazio, avisa o site e mantém o texto do usuário até ele confirmar', () => {
  const ctx = load();
  const fields = { coverLetter: fakeField('minha carta'), education: fakeField(), experience: fakeField('  '), socialMedia: fakeField() };
  assert.deepEqual({ ...ctx.fillH2Fields(fields, TEXTS, false) }, { filled: 3, kept: 1, missing: 0 });
  assert.equal(fields.coverLetter.value, 'minha carta');
  assert.equal(fields.education.value, 'GED');
  assert.deepEqual(fields.education.events, ['input', 'change']);

  assert.deepEqual({ ...ctx.fillH2Fields(fields, TEXTS, true) }, { filled: 4, kept: 0, missing: 0 });
  assert.equal(fields.coverLetter.value, 'carta');
});

test('texto posto pela extensão é atualizado; ajustado pelo usuário, não', () => {
  const ctx = load();
  const fields = { coverLetter: fakeField(), education: fakeField(), experience: fakeField(), socialMedia: fakeField() };
  ctx.fillH2Fields(fields, TEXTS, false);
  assert.deepEqual({ ...ctx.fillH2Fields(fields, { ...TEXTS, coverLetter: 'carta 2' }, false) }, { filled: 4, kept: 0, missing: 0 });
  fields.coverLetter.value = 'carta 2 com ajuste';
  assert.equal(ctx.fillH2Fields(fields, TEXTS, false).kept, 1);
  assert.equal(fields.coverLetter.value, 'carta 2 com ajuste');
});

test('campo que o site tirou é contado como não encontrado', () => {
  assert.equal(load().fillH2Fields({ coverLetter: fakeField() }, TEXTS, false).missing, 3);
});

test('extensão recarregada com a página aberta: o clique pede F5 em vez de falhar calado', () => {
  const ctx = load({ chrome: { runtime: { sendMessage() { throw new Error('Extension context invalidated.'); } } },
    document: { createElement: () => ({ style: {} }) } });
  const btn = { dataset: {}, style: { setProperty() {} }, append(...parts) { this.parts = parts.map(p => p.textContent); } };
  ctx.onH2Click(btn);
  assert.deepEqual(btn.parts, ['⚠️ A extensão foi recarregada', 'Recarregue esta página (F5)']);
});

// ---------- Guardas ----------

test('a extensão não avança nem envia a candidatura', () => {
  assert.ok(!/\.submit\(|requestSubmit|\.click\(|btn-submit/.test(read('content', 'h2jobboard.js')));
});

test('o perfil pessoal fica fora do git e fechado para os sites', () => {
  assert.ok(read('.gitignore').split(/\r?\n/).includes('perfil/h2-perfil.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.web_accessible_resources, undefined);
  const entry = manifest.content_scripts.find(c => c.js.includes('content/h2jobboard.js'));
  assert.deepEqual(entry, { matches: ['https://*.h2jobboard.com/*'], js: ['content/h2jobboard.js'] });
});

test('todo perfil aponta só para experiências e habilidades que existem', () => {
  const personal = path.join(ROOT, 'perfil', 'h2-perfil.json');
  const profiles = [profile];
  if (fs.existsSync(personal)) profiles.push(JSON.parse(fs.readFileSync(personal, 'utf8')));
  for (const p of profiles) {
    assert.ok(p.jobTypes.general);
    for (const [id, type] of Object.entries(p.jobTypes)) {
      assert.ok(p.skills[type.skills], id);
      assert.ok(type.skillsSentence.includes('[List]'), id);
      for (const exp of type.experiences) assert.equal(typeof p.experiences[exp], 'string', `${id}: ${exp}`);
    }
  }
});

// ---------- Leitura do arquivo no background ----------

function askProfile(fetchImpl) {
  let onMessage;
  const event = { addListener() {} };
  const ctx = {
    console: { ...console, error() {} },
    fetch: fetchImpl,
    chrome: {
      runtime: { getURL: p => `chrome-extension://x/${p}`, onInstalled: event, onStartup: event, onMessage: { addListener: fn => { onMessage = fn; } } },
      alarms: { onAlarm: event }, notifications: { onClicked: event }, storage: { local: {} }, tabs: {}
    }
  };
  vm.createContext(ctx);
  ctx.SyntaxError = SyntaxError; // o JSON.parse do teste roda fora do contexto
  vm.runInContext(read('background', 'background.js'), ctx, { filename: 'background.js' });
  return new Promise(resolve => assert.equal(onMessage({ type: 'getH2Profile' }, {}, resolve), true));
}

test('o background devolve o perfil do arquivo da extensão', async () => {
  const asked = [];
  const reply = await askProfile(async (url) => { asked.push(url); return { json: async () => ({ name: 'Alex' }) }; });
  assert.equal(reply.profile.name, 'Alex');
  assert.deepEqual(asked, ['chrome-extension://x/perfil/h2-perfil.json']);
});

test('arquivo ausente e arquivo com erro de digitação dão avisos diferentes', async () => {
  assert.equal((await askProfile(async () => { throw new TypeError('Failed to fetch'); })).error, 'Falta o arquivo perfil/h2-perfil.json');
  assert.equal((await askProfile(async () => ({ json: async () => JSON.parse('{"a":}') }))).error, 'perfil/h2-perfil.json tem erro de digitação');
});
