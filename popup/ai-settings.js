// Seção "Textos com IA" do popup: provedor, chave, modelo e currículo em PDF. Arquivo à parte do popup.js para que
// os testes de um não dependam do HTML do outro.
//
// A chave só é mostrada como "salva, termina em …1234". Campo vazio não apaga a chave salva: para isso há o botão
// Apagar chave. O valor nunca vai para console, mensagem de erro ou tela. Chave e PDF ficam no cofre (lib/vault.js),
// fora do chrome.storage.local, que os scripts das páginas leem; provedor e modelo seguem no storage.local.

// Mesmos padrões do background/ai.js (o popup não carrega aquele arquivo); um teste confere que são iguais
const AI_POPUP_DEFAULT_MODELS = { claude: 'claude-opus-5-5', gemini: 'gemini-4-hydrogen' };
const AI_POPUP_NAMES = { claude: 'Claude', gemini: 'Gemini' };
const RESUME_PDF_MAX_BYTES = 4 * 1024 * 1024;

function aiKeyStorageName(provider) {
  return provider === 'claude' ? 'aiKeyClaude' : 'aiKeyGemini';
}

function aiModelStorageName(provider) {
  return provider === 'claude' ? 'aiModelClaude' : 'aiModelGemini';
}

function describeSavedKey(key) {
  const value = String(key || '');
  return value ? `Chave salva, termina em …${value.slice(-4)}` : 'Nenhuma chave salva';
}

function describeResume(pdf) {
  if (!pdf || !pdf.data) return 'Nenhum PDF carregado: a IA usa só perfil/h2-perfil.json';
  return `${pdf.name} · ${Math.max(1, Math.round(pdf.size / 1024))} KB`;
}

// "data:application/pdf;base64,JVBER..." vira só o base64, como as duas APIs pedem
function base64FromDataUrl(dataUrl) {
  const comma = String(dataUrl).indexOf(',');
  return comma >= 0 ? String(dataUrl).slice(comma + 1) : '';
}

function initAiSettings(doc) {
  const $ = id => doc.getElementById(id);
  const providerSelect = $('ai-provider');
  const settings = $('ai-settings');
  const providerName = $('ai-provider-name');
  const keyInput = $('ai-key');
  const keyStatus = $('ai-key-status');
  const keyClear = $('ai-key-clear');
  const modelInput = $('ai-model');
  const pdfInput = $('resume-pdf');
  const pdfStatus = $('resume-pdf-status');
  const pdfClear = $('resume-pdf-clear');
  const testBtn = $('ai-test-btn');
  const testStatus = $('ai-test-status');
  if (!providerSelect) return;

  const current = () => providerSelect.value;

  function setStatus(el, text, kind) {
    el.textContent = text;
    el.classList.toggle('ok', kind === 'ok');
    el.classList.toggle('error', kind === 'error');
  }

  function render() {
    const provider = current();
    settings.classList.toggle('hidden', provider === 'off');
    setStatus(testStatus, '');
    if (provider === 'off') return;
    providerName.textContent = AI_POPUP_NAMES[provider];
    modelInput.placeholder = AI_POPUP_DEFAULT_MODELS[provider];
    const keyName = aiKeyStorageName(provider);
    const modelName = aiModelStorageName(provider);
    chrome.storage.local.get([modelName], (data) => {
      modelInput.value = data[modelName] || '';
    });
    vaultGet([keyName, 'resumePdf']).then((secrets) => {
      setStatus(keyStatus, describeSavedKey(secrets[keyName]), secrets[keyName] ? 'ok' : '');
      keyClear.classList.toggle('hidden', !secrets[keyName]);
      setStatus(pdfStatus, describeResume(secrets.resumePdf), secrets.resumePdf ? 'ok' : '');
      pdfClear.classList.toggle('hidden', !secrets.resumePdf);
    }).catch(() => setStatus(keyStatus, 'Não consegui ler a chave salva', 'error'));
  }

  // Grava a chave digitada; campo vazio mantém a salva. done recebe 'saved', 'empty' ou 'failed'.
  function saveKey(done) {
    const typed = keyInput.value.trim();
    if (!typed) return done('empty');
    vaultSet({ [aiKeyStorageName(current())]: typed }).then(() => {
      keyInput.value = '';
      render();
      done('saved');
    }).catch(() => {
      setStatus(keyStatus, 'Não consegui guardar a chave', 'error');
      done('failed');
    });
  }

  chrome.storage.local.get(['aiProvider'], (data) => {
    providerSelect.value = data.aiProvider === 'claude' || data.aiProvider === 'gemini' ? data.aiProvider : 'off';
    render();
  });

  providerSelect.addEventListener('change', () => {
    keyInput.value = '';
    chrome.storage.local.set({ aiProvider: current() });
    render();
  });

  $('ai-key-save').addEventListener('click', () => {
    saveKey(state => { if (state === 'empty') setStatus(testStatus, 'Cole a chave no campo antes de salvar', 'error'); });
  });

  keyClear.addEventListener('click', () => {
    vaultRemove(aiKeyStorageName(current())).then(render, render);
  });

  modelInput.addEventListener('change', () => {
    const name = aiModelStorageName(current());
    const model = modelInput.value.trim();
    if (model) chrome.storage.local.set({ [name]: model });
    else chrome.storage.local.remove(name); // vazio volta ao modelo padrão
  });

  pdfInput.addEventListener('change', () => {
    const file = pdfInput.files && pdfInput.files[0];
    pdfInput.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      setStatus(pdfStatus, 'O arquivo precisa ser PDF', 'error');
      return;
    }
    if (file.size > RESUME_PDF_MAX_BYTES) {
      setStatus(pdfStatus, 'PDF maior que 4 MB: exporte uma versão menor', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const resumePdf = { name: file.name, size: file.size, data: base64FromDataUrl(reader.result) };
      vaultSet({ resumePdf }).then(render, () => setStatus(pdfStatus, 'Não consegui guardar o PDF', 'error'));
    };
    reader.onerror = () => setStatus(pdfStatus, 'Não consegui ler o PDF', 'error');
    reader.readAsDataURL(file);
  });

  pdfClear.addEventListener('click', () => {
    vaultRemove('resumePdf').then(render, render);
  });

  // Chave colada e ainda não salva entra antes do teste
  testBtn.addEventListener('click', () => {
    testBtn.disabled = true;
    setStatus(testStatus, 'Testando…');
    saveKey((state) => {
      if (state === 'failed') { testBtn.disabled = false; return; }
      setStatus(testStatus, 'Testando…'); // o render() da chave recém-salva limpa o status
      chrome.runtime.sendMessage({ type: 'aiTest' }, (reply) => {
        testBtn.disabled = false;
        if (chrome.runtime.lastError || !reply) setStatus(testStatus, 'A extensão não respondeu', 'error');
        else if (reply.ok) setStatus(testStatus, `Funcionou: ${reply.provider} · ${reply.model}`, 'ok');
        else setStatus(testStatus, reply.error, 'error');
      });
    });
  });
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('DOMContentLoaded', () => initAiSettings(document));
}
