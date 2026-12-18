// H2 Job Board (h2jobboard.com): preenche a etapa "Provide Your Additional Information" da candidatura com textos
// montados para a vaga aberta. Nunca avança nem envia: o usuário revisa e clica em Next.
//
// Os textos e a experiência do candidato vêm de perfil/h2-perfil.json (fora do git: o repositório é público). Aqui
// fica só o que é do anúncio: tipo de vaga, tarefas citadas e exigências. A carta só afirma experiência que está no
// perfil; tarefa do anúncio que o perfil não cobre entra como disposição ("The job also includes..."), nunca como
// experiência, e exigência que o candidato precisa conferir (habilitação, certificado, meses) não entra.

const H2_BTN_ID = 'sj-h2-fill-btn';
const H2_FORM_ID = 'job-apply-form-step-additional-info';
const H2_MAX_SKILLS = 5;
const H2_MAX_EXTRAS = 3;

// A ordem decide: "Dining Room Attendant" é cozinha/salão (não arrumação) e "Grounds Maintenance" é jardinagem
const H2_JOB_TYPES = [
  ['frontdesk', ['front desk', 'desk clerk', 'reception', 'guest service', 'reservation', 'night audit']],
  ['food', ['cook', 'kitchen', 'chef', 'food', 'dish', 'dining', 'server', 'waiter', 'waitress', 'busser', 'barista', 'bartender', 'baker', 'restaurant']],
  ['housekeeping', ['housekeep', 'maid', 'room attendant', 'cleaner', 'cleaning', 'laundry', 'janitor']],
  ['landscaping', ['landscap', 'lawn', 'ground', 'garden', 'nursery', 'golf', 'turf', 'mow', 'irrigation', 'tree', 'greenskeep']],
  ['construction', ['construct', 'concrete', 'carpent', 'mason', 'roof', 'paint', 'pipelayer', 'paving', 'fence']],
  ['maintenance', ['maintenance', 'repair', 'handyman', 'handyperson']]
];

// Tarefas do anúncio que a carta cita como disposição, por tipo de vaga
const H2_EXTRAS = {
  landscaping: [
    ['mulching', ['mulch']],
    ['planting', ['planting', 'transplant']],
    ['sod installation', ['sod']],
    ['irrigation and sprinkler work', ['irrigat', 'sprinkler']],
    ['fertilizing', ['fertiliz']],
    ['leaf cleanup', ['leaf', 'leaves']]
  ],
  housekeeping: [
    ['making beds and changing linens', ['bed', 'linen']],
    ['vacuuming', ['vacuum']],
    ['cleaning bathrooms', ['bathroom']],
    ['laundry', ['laundry', 'washes and folds', 'wash and fold']]
  ],
  food: [
    ['dishwashing', ['dishwash', 'wash dishes']],
    ['baking', ['baking', 'bake']],
    ['stocking', ['stock']]
  ],
  construction: [
    ['concrete work', ['concrete']],
    ['excavation and site preparation', ['excavat', 'trench', 'site prep']],
    ['traffic control', ['traffic control']]
  ],
  frontdesk: [
    ['guest check-in', ['check-in', 'check in', 'register']],
    ['reservations', ['reservation']],
    ['answering phones', ['phone']]
  ]
};

// ---------- Leitura do anúncio ----------

// A página traz a vaga inteira num <script>: window.job = {...} ;  (o content script não enxerga window.job, só o texto)
function readH2Job(doc) {
  for (const script of doc.querySelectorAll('script:not([src])')) {
    const match = (script.textContent || '').match(/window\.job\s*=\s*(\{.*\})\s*;/);
    if (!match) continue;
    try {
      const job = JSON.parse(match[1]);
      return {
        title: cleanH2Title(job.title),
        company: cleanH2Company((job.employer || {}).name),
        state: h2State(job.location),
        description: h2PlainText(job.description)
      };
    } catch (e) {
      console.error('H2 Job Board: não consegui ler os dados da vaga', e);
    }
  }
  return null;
}

function h2PlainText(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

// "LANDSCAPE LABORER" vira "Landscape Laborer"; título já misto fica como está
function cleanH2Title(title) {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  if (!text || text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m, before, letter) => before + letter.toUpperCase());
}

// O site cadastra o empregador com o número do caso na frente: "H-400-26338-406116 Cody Landscape"
function cleanH2Company(name) {
  return String(name || '').replace(/^H-\d{3}-\d{5}-\d{6}\s*/i, '').replace(/\s+/g, ' ').trim();
}

function h2State(location) {
  const match = String(location || '').match(/^([^,]+), United States$/);
  return match ? match[1].trim() : '';
}

// Termo casa no começo de palavra: "mow" acha "mowing", mas "sod" não acha "episode"
function h2Mentions(text, terms) {
  return terms.some(term => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text));
}

function h2JobType(title) {
  const found = H2_JOB_TYPES.find(([, terms]) => h2Mentions(title, terms));
  return found ? found[0] : 'general';
}

function h2Requirements(description) {
  const sentences = description.split(/[.;](?=\s|$)|\*{3}/);
  const positive = sentences.filter(s => !/\b(no|not|never|without)\b/i.test(s));
  const list = [];

  // "10,000 pounds" é peso de caminhão: só vale número solto de 2 ou 3 dígitos em frase de levantar ou carregar
  const weights = [];
  for (const sentence of sentences) {
    if (!/\b(lift|carry|load|weigh)/i.test(sentence)) continue;
    for (const m of sentence.matchAll(/(?<![\d,.])(\d{2,3})\s*-?\s*(?:lbs?\b|pounds?\b)/gi)) weights.push(Number(m[1]));
  }
  if (weights.length) list.push(`lifting up to ${Math.max(...weights)} lbs`);

  const weekend = positive.some(s => /\b(weekend|saturday|sunday)/i.test(s));
  const holiday = positive.some(s => /\bholiday/i.test(s));
  if (weekend && holiday) list.push('weekend and holiday work');
  else if (weekend) list.push('weekend work');
  else if (holiday) list.push('holiday work');

  if (/\boutdoors?\b|(all|any|types of|inclement)\s+(types of\s+)?weather|extreme heat/i.test(description)) {
    list.push('outdoor work in any weather');
  }
  return list;
}

// ---------- Textos ----------

function h2Join(items) {
  if (items.length < 3) return items.join(' and ');
  // Vírgula antes do último "and": os itens já têm "and" dentro ("plumbing and mechanical repairs")
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function buildH2Texts(job, profile) {
  const typeId = h2JobType(job.title);
  const type = profile.jobTypes[typeId] || profile.jobTypes.general;

  const skills = profile.skills[type.skills];
  let chosen = skills.filter(skill => h2Mentions(job.description, skill.adTerms));
  // Anúncio curto ou vago: as primeiras do perfil
  if (chosen.length < 2) chosen = skills.slice(0, 3);
  const extras = (H2_EXTRAS[typeId] || []).filter(([, terms]) => h2Mentions(job.description, terms)).map(([name]) => name);
  const requirements = h2Requirements(job.description);

  const values = {
    'Job Title': job.title || 'open',
    'Company Name': job.company,
    'In State': job.state ? `in ${job.state}` : '',
    'Name': profile.name,
    'Intro': type.intro,
    'Skills': type.skillsSentence.replace('[List]', () => h2Join(chosen.slice(0, H2_MAX_SKILLS).map(s => s.phrase))),
    'Extras': extras.length ? profile.extrasSentence.replace('[List]', () => h2Join(extras.slice(0, H2_MAX_EXTRAS))) : '',
    'Requirements': requirements.length ? profile.requirementsSentence.replace('[List]', () => h2Join(requirements)) : ''
  };
  const coverLetter = profile.letter
    .map(paragraph => paragraph
      .replace(/\[([^\]]+)\]/g, (marker, name) => (name in values ? values[name] : marker))
      .replace(/ {2,}/g, ' ').replace(/ +([.,\n])/g, '$1').trim())
    .filter(Boolean)
    .join('\n\n');

  return {
    coverLetter,
    education: profile.education,
    experience: type.experiences.map(id => profile.experiences[id]).join('\n\n'),
    socialMedia: profile.socialMedia.join('\n')
  };
}

// ---------- Formulário ----------

// Os campos extras são custom_fields[<número>][value], com o nome num hidden custom_fields[<número>][name]. O número
// é do cadastro do site; o nome é o que aparece na tela, por isso a busca é por ele.
function findH2Fields(form) {
  const fields = { coverLetter: form.querySelector('[name="cover_letter"]') };
  const labels = { education: /education/i, experience: /work experience/i, socialMedia: /social media/i };
  for (const hidden of form.querySelectorAll('input[type="hidden"][name$="[name]"]')) {
    const key = Object.keys(labels).find(k => labels[k].test(hidden.value));
    if (key && !fields[key]) fields[key] = form.querySelector(`[name="${hidden.name.replace(/\[name\]$/, '[value]')}"]`);
  }
  return fields;
}

const h2Filled = new WeakMap(); // campo -> texto que a extensão pôs

// Texto que o usuário digitou ou ajustou só é trocado com overwrite
function fillH2Fields(fields, texts, overwrite) {
  const result = { filled: 0, kept: 0, missing: 0 };
  for (const key of Object.keys(texts)) {
    const field = fields[key];
    if (!field) { result.missing++; continue; }
    const current = field.value.replace(/\r\n/g, '\n');
    if (current.trim() && current !== h2Filled.get(field) && current !== texts[key] && !overwrite) { result.kept++; continue; }
    field.value = texts[key];
    h2Filled.set(field, texts[key]);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    result.filled++;
  }
  return result;
}

// ---------- Botão ----------

function h2ActiveForm() {
  const form = document.getElementById(H2_FORM_ID);
  // As quatro etapas ficam no HTML ao mesmo tempo; só a da tela tem active-step
  return form && form.closest('.form-step-container.active-step') ? form : null;
}

function setH2Button(btn, title, detail, color = '#2e8540') {
  btn.textContent = '';
  const strong = document.createElement('b');
  strong.textContent = title;
  const small = document.createElement('small');
  small.textContent = detail;
  small.style.cssText = 'display: block; margin-top: 4px; font-size: 12px;';
  btn.append(strong, small);
  btn.style.setProperty('background-color', color, 'important');
}

// Carta da IA já escrita (e cobrada) para cada vaga desta página: o clique de "substituir" e os cliques seguintes
// reaproveitam a mesma carta em vez de pagar outra. Uma carta nova pede recarregar a página.
const h2AiLetters = new Map();

function onH2Click(btn) {
  // Trava já no clique: dois cliques rápidos passariam juntos pela leitura do perfil e pediriam duas cartas
  if (btn.dataset.busy === 'yes') return;
  const overwrite = btn.dataset.overwrite === 'yes';
  btn.dataset.overwrite = '';
  // Extensão recarregada com a página aberta: este script ficou sem ligação com ela
  if (!chrome.runtime || !chrome.runtime.id) {
    setH2Button(btn, '⚠️ A extensão foi recarregada', 'Recarregue esta página (F5)', '#d32f2f');
    return;
  }
  btn.dataset.busy = 'yes';
  const fail = (title, detail) => {
    btn.dataset.busy = '';
    setH2Button(btn, title, detail, '#d32f2f');
  };
  // O perfil é lido a cada clique: dá para ajustar o arquivo e clicar de novo, sem recarregar a extensão
  chrome.runtime.sendMessage({ type: 'getH2Profile' }, (reply) => {
    try {
      if (chrome.runtime.lastError || !reply || !reply.profile) {
        fail('⚠️ Não li o seu perfil', (reply && reply.error) || 'Recarregue a extensão e esta página');
        return;
      }
      const form = h2ActiveForm();
      const job = readH2Job(document);
      if (!form || !job) {
        fail('⚠️ Não li os dados desta vaga', 'Recarregue a página (F5) e tente de novo');
        return;
      }
      const texts = buildH2Texts(job, reply.profile);
      chrome.storage.local.get(['aiProvider'], (data) => {
        if (data.aiProvider !== 'claude' && data.aiProvider !== 'gemini') {
          finishH2Fill(btn, form, texts, overwrite, null);
          return;
        }
        // Com a IA ligada, só a carta muda; estudos, experiência e redes continuam os do perfil
        const jobKey = `${job.title}|${job.company}`;
        if (h2AiLetters.has(jobKey)) {
          texts.coverLetter = h2AiLetters.get(jobKey);
          finishH2Fill(btn, form, texts, overwrite, { text: texts.coverLetter });
          return;
        }
        setH2Button(btn, '✨ Escrevendo a carta com IA…', 'Leva alguns segundos');
        requestH2Letter(job, (ai) => {
          if (ai.text) {
            h2AiLetters.set(jobKey, ai.text);
            texts.coverLetter = ai.text;
          }
          finishH2Fill(btn, form, texts, overwrite, ai);
        });
      });
    } catch (e) {
      console.error('H2 Job Board: erro ao preencher', e);
      fail('⚠️ Erro ao montar os textos', 'Confira o arquivo perfil/h2-perfil.json');
    }
  });
}

// done recebe { text }, { error } ou { disabled } (a IA foi desligada no popup entre um passo e outro)
function requestH2Letter(job, done) {
  const aiJob = { title: job.title, company: job.company, location: job.state, description: job.description };
  try {
    chrome.runtime.sendMessage({ type: 'aiWrite', kind: 'coverLetter', job: aiJob }, (reply) => {
      if (chrome.runtime.lastError || !reply) return done({ error: 'a extensão não respondeu' });
      done(reply);
    });
  } catch (e) {
    done({ error: 'a extensão foi recarregada, aperte F5' });
  }
}

// Estado da IA para o rodapé do botão: sem isso, campo faltando ou texto do usuário escondiam a falha da IA
function h2AiNote(ai) {
  if (!ai) return '';
  if (ai.error) return ` · IA falhou: ${ai.error}`;
  return ai.text ? ' · carta da IA' : '';
}

// ai: null sem IA; senão a resposta dela ({ text } ou { error })
function finishH2Fill(btn, form, texts, overwrite, ai) {
  btn.dataset.busy = '';
  try {
    const result = fillH2Fields(findH2Fields(form), texts, overwrite);
    if (result.missing) {
      setH2Button(btn, `⚠️ ${result.missing} campo(s) não encontrado(s)`, `Confira a tela antes do Next${h2AiNote(ai)}`, '#b45309');
    } else if (result.kept) {
      btn.dataset.overwrite = 'yes';
      setH2Button(btn, `${result.kept} campo(s) já tinham texto seu`, `Clique de novo para substituir${h2AiNote(ai)}`, '#b45309');
    } else if (ai && ai.error) {
      setH2Button(btn, `⚠️ IA falhou: ${ai.error}`, 'Carta padrão preenchida · revise e clique em Next', '#b45309');
    } else if (ai && ai.text) {
      setH2Button(btn, '✅ Textos preenchidos · carta da IA', 'Revise e clique em Next');
    } else {
      setH2Button(btn, '✅ Textos preenchidos', 'Revise e clique em Next');
    }
  } catch (e) {
    console.error('H2 Job Board: erro ao preencher', e);
    setH2Button(btn, '⚠️ Erro ao preencher os campos', 'Recarregue a página (F5) e tente de novo', '#d32f2f');
  }
}

function checkH2Page() {
  const btn = document.getElementById(H2_BTN_ID);
  if (!h2ActiveForm()) {
    if (btn) btn.remove();
    return;
  }
  if (btn) return;

  const created = document.createElement('button');
  created.id = H2_BTN_ID;
  created.type = 'button';
  created.style.cssText = `
    position: fixed !important;
    bottom: 30px !important;
    left: 30px !important;
    padding: 15px 20px !important;
    border: 0 !important;
    border-radius: 8px !important;
    color: white !important;
    font-family: Arial, sans-serif !important;
    font-size: 16px !important;
    text-align: center !important;
    cursor: pointer !important;
    box-shadow: 0 4px 6px rgba(0,0,0,0.3) !important;
    z-index: 2147483647 !important;
  `;
  setH2Button(created, '✍️ Preencher para esta vaga', 'Carta, estudos, experiência e redes');
  // Só clique de verdade: um script do site não pode disparar chamadas cobradas na conta do usuário
  created.addEventListener('click', (e) => { if (e.isTrusted) onH2Click(created); });
  document.body.appendChild(created);
}

// Mesmo modelo do content.js: a troca de etapa acontece sem recarregar a página
setInterval(checkH2Page, 1000);
