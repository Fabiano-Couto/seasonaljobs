<div align="center">
  <img src="icons/icon128.png" width="128" height="128" alt="Seasonal Jobs Monitor Logo">
  <h1>🌟 Seasonal Jobs Monitor</h1>
  <p>Uma extensão poderosa para o Google Chrome que automatiza a busca e candidatura de vagas no portal oficial do Governo dos EUA (SeasonalJobs.dol.gov) e nas vagas para visto J1/H2B da CoolWorks.com.</p>
</div>

---

## 🚀 Sobre o Projeto

O **Seasonal Jobs Monitor** foi desenvolvido para dar velocidade e inteligência na caça por vagas de trabalho temporárias e sazonais. Chega de passar horas dando F5 na página ou perdendo vagas recém-publicadas! A extensão atua em duas frentes: **Monitoramento Oculto (Background)** e **Automação de Aplicação (In-Page)**.

## ✨ Funcionalidades Incríveis

### 🕵️ Monitoramento 100% Automático
- **SeasonalJobs (DOL):** a extensão consulta direto a busca do site (Azure Cognitive Search) **a cada 5 minutos**, uma vez por palavra-chave, pegando as 10 vagas ativas mais recentes de cada uma (a API do DOL só aceita pedir 1, 10 ou 12 por vez).
- **CoolWorks · J1/H2B:** a cada 5 minutos a extensão lê a página [J1 / H2B Visa Jobs](https://www.coolworks.com/international-job-seekers) e o perfil de cada empresa listada nela. Avisa **toda** vaga nova dessa página (sem filtro de palavra-chave — a página já é o filtro), cada vaga nova no perfil dessas empresas e, com um aviso só, cada empresa nova que aparecer. As consultas vão com os cookies do seu Chrome (o site usa a proteção anti-robô do Cloudflare).
- **H2 Job Board:** a cada 5 minutos a extensão lê a [lista de vagas](https://www.h2jobboard.com/jobs) e avisa **toda** vaga nova, sem filtro de palavra-chave. Depois de um tempo com o computador desligado, lê até 5 páginas (150 vagas) para alcançar o que perdeu.
- **Um liga/desliga por site** no popup, e o rodapé mostra a última verificação e qual site falhou, se falhar.
- **Notificações Nativas:** a primeira leitura de cada site — e, no SeasonalJobs, de cada palavra-chave nova — só registra o que já existe (palavra-chave adicionada hoje não avisa das vagas que já estavam publicadas); depois disso, cada vaga nova vira um alerta do Windows/Chrome — clique nele para abrir a vaga.
- **Lista de Vagas Novas + Aviso-resumo:** toda vaga nova encontrada fica acumulada na seção **"🆕 Vagas Novas"** no topo do popup (com cargo, empresa, cidade/estado, palavra-chave e indicação de quais você já abriu), até você clicar em **Limpar**. Se chegarem mais de 5 vagas novas de uma vez num site (por exemplo, depois de um período com o computador desligado), vem um aviso-resumo — "18 vagas novas — SeasonalJobs" — que, ao ser clicado, abre uma aba da extensão com todas as vagas encontradas para você escolher quais abrir e aplicar.

### ✍️ Templates de E-mail Dinâmicos
- **Personalização por Vaga:** Crie modelos de e-mail personalizados para diferentes tipos de vagas (ex: um modelo para *Landscaping*, outro para *Housekeeping*).
- **Auto-Preenchimento Inteligente:** A extensão lê o anúncio da vaga, descobre o título da vaga, o nome da empresa contratante e o e-mail de recrutamento, e substitui as variáveis mágicas (`[Job Title]`, `[Company Name]`) automaticamente no seu texto.

### 📎 Anexo de Currículo Descomplicado
- Salve o link do seu portfólio, LinkedIn ou currículo em nuvem (Google Drive/Dropbox) nas configurações. A extensão anexa automaticamente a URL ao final de todo e-mail gerado.

### ⚡ Botão "Candidatar-se Agora"
- Ao abrir qualquer vaga compatível, um botão flutuante e verde surgirá na tela. Com apenas um clique, o e-mail abre com o destinatário, assunto (ex: `Application for Landscaper at Ortega's Lawn`) e o corpo 100% prontos para enviar!
- **Na CoolWorks:** o botão aparece na página da vaga (quando ela informa um e-mail — vaga que só tem "Apply Now" para um sistema externo não ganha botão) e em **cada vaga da lista do perfil da empresa**. Em perfil com várias vagas, o botão flutuante vira um aviso que leva até a lista.
- **Origem da vaga no e-mail:** logo depois da saudação, o e-mail diz onde a vaga foi encontrada, com o link dela — no SeasonalJobs, também o **ETA Case Number** (ex: `I found your job posting on SeasonalJobs.dol.gov, the U.S. Department of Labor website (ETA Case Number: H-400-00000-000000)`). Quem escreve essa frase é a extensão, com ou sem IA.
- **Gmail ou Outlook:** no popup, em "Enviar a candidatura pelo", escolha **Gmail** (padrão — abre a tela "Escrever" numa aba do Chrome) ou o **app de e-mail do Windows** (link `mailto:`, normalmente o Outlook). Com mais de uma conta Google no Chrome, informe a conta do Gmail que deve enviar; em branco, vale a conta principal.

### 📝 H2 Job Board: textos da candidatura
- Na candidatura rápida do [H2 Job Board](https://www.h2jobboard.com/), a etapa **"Provide Your Additional Information"** ganha o botão **"✍️ Preencher para esta vaga"**: ele lê o anúncio e preenche Cover Letter, Prior Education, Prior Work Experience e Social Media Info.
- A carta muda com a vaga: empresa, cargo, estado, tipo de trabalho, tarefas e exigências citadas no anúncio. Só afirma experiência que está no seu perfil; tarefa que o perfil não cobre entra como disposição para fazer.
- **Nada é enviado sozinho:** você revisa e clica em Next. Texto que você já digitou só é substituído com um segundo clique.

### 🤖 Textos com IA (Claude ou Gemini)
- Com a sua chave de API do **Claude** (Anthropic) ou do **Gemini** (Google), a IA lê o anúncio e o seu currículo e escreve **o corpo do e-mail da candidatura** (SeasonalJobs e CoolWorks) e **a Cover Letter do H2 Job Board**. Estudos, experiência e redes do H2 continuam os do `perfil/h2-perfil.json`.
- No e-mail, o botão tem dois cliques: **"✨ Escrever com IA"** pede o texto e, quando ele chega, o botão vira **"🚀 Candidatar-se Agora · Texto da IA"**, que abre o e-mail. O assunto e o link do currículo são os de sempre.
- No H2 Job Board, a carta da IA fica guardada enquanto a página estiver aberta: clicar de novo (inclusive para substituir texto seu) reaproveita a mesma carta, sem outra cobrança. Para uma carta nova, recarregue a página.
- **Se a IA falhar** (chave errada, sem saldo, limite de uso, sem internet), entra o texto padrão e o botão mostra o motivo. No e-mail, o clique seguinte abre esse texto padrão; para tentar a IA de novo, recarregue a página. No H2, o clique seguinte já tenta a IA de novo.
- A IA recebe o PDF do currículo e os fatos do `perfil/h2-perfil.json`, com a instrução de usar só o que está neles e nunca inventar experiência.
- **Claude:** modelo padrão `claude-opus-5-5`, pelo SDK oficial. Os *fallbacks* do servidor estão ligados: se o filtro de segurança recusar o pedido por engano, a própria API refaz o pedido em outro modelo. **Gemini:** modelo padrão `gemini-4-hydrogen`, com `store: false`, para o Google não guardar a conversa. O modelo pode ser trocado no popup.
- **Privacidade e custo:** o anúncio e o seu currículo vão para o provedor escolhido, e cada texto é cobrado na sua conta dele (no Claude Opus 5.5, uns US$ 0,05 por texto). A chave e o PDF ficam num banco interno da extensão (IndexedDB), sem criptografia, que só o popup e o service worker alcançam: nem os sites nem os scripts da extensão que rodam dentro das páginas chegam a eles. O popup mostra só os 4 últimos caracteres da chave.
- **Proteção da conta:** a IA só é chamada por clique de verdade (um script do site não consegue disparar), uma chamada por vez para cada vaga e no máximo 30 textos por hora (o teste da chave conta). Cada chamada espera no máximo 2 minutos (com uma nova tentativa automática se a conexão cair antes de a resposta começar).

---

## 🛠️ Como Instalar no Google Chrome

1. Clone ou baixe este repositório para o seu computador.
2. Abra o Google Chrome e digite `chrome://extensions/` na barra de endereços.
3. No canto superior direito, ative o **"Modo do desenvolvedor"** (Developer mode).
4. Clique no botão **"Carregar sem compactação"** (Load unpacked) no canto superior esquerdo.
5. Selecione a pasta onde você salvou este projeto.
6. Pronto! O ícone da maleta aparecerá na barra do seu navegador. 💼

---

## ⚙️ Como Usar (Configuração Rápida)

Tudo no popup é salvo automaticamente, na hora — não há botão de salvar.

1. Clique no ícone da extensão no navegador para abrir o popup.
2. **Currículo:** cole o link público do seu currículo.
3. **Enviar a candidatura pelo:** Gmail (padrão) ou app de e-mail do Windows; com Gmail e mais de uma conta Google no Chrome, informe a conta que deve enviar.
4. **Palavras-chave:** adicione termos (ex: `Landscaping`, `Farm`, `Cleaner`) e clique em cada um para escrever o modelo de e-mail dele. Palavra-chave que aparece no título da vaga vence a que só aparece na descrição.
5. **Variáveis:** no texto do e-mail, use `[Job Title]` e `[Company Name]` (ou `[Company/Resort Name]`); a extensão troca pelos dados da vaga na hora do clique.
6. **Sites monitorados:** ligue ou desligue o SeasonalJobs, a CoolWorks · J1/H2B e o H2 Job Board. O nome do site abre a página dele.
7. Navegue até [seasonaljobs.dol.gov](https://seasonaljobs.dol.gov) ou [a página J1/H2B da CoolWorks](https://www.coolworks.com/international-job-seekers) e abra uma vaga.
8. **Textos com IA (opcional):** em "Textos com IA", escolha Claude ou Gemini, cole a chave e clique em **Salvar** (campo vazio mantém a chave salva; "Apagar chave" remove), carregue o currículo em PDF (até 4 MB) e clique em **Testar a chave** (manda um PDF em branco, não o currículo, e custa menos de um centavo).
9. **H2 Job Board:** copie `perfil/h2-perfil.exemplo.json` para `perfil/h2-perfil.json` e escreva nele os seus dados. O arquivo fica fora do git e é lido a cada clique (não precisa recarregar a extensão). Marcadores da carta: `[Job Title]`, `[Company Name]`, `[In State]`, `[Name]`, `[Intro]`, `[Skills]`, `[Extras]` e `[Requirements]`; `[List]` é a lista montada pelo anúncio.

---

## 🧪 Testes

Sem dependências — só o Node (18 ou mais novo):

```
node --test tests/
```

- `tests/email-link.test.js` — link do botão (Gmail ou `mailto:`), conta do Gmail, aba nova, botões refeitos ao mudar a configuração, palavra-chave do título vencendo a da descrição, botões do perfil (uma vaga ou várias), origem da vaga depois da saudação.
- `tests/coolworks-job.test.js` — cargo e empresa lidos das páginas de vaga e de perfil da CoolWorks (JSON-LD primeiro, HTML como reserva), com o JSON-LD real em `tests/fixtures/`.
- `tests/coolworks-monitor.test.js` — monitor da página J1/H2B: registro inicial, perfil que falha ou devolve página de bloqueio, perfil sem vagas, atributos do HTML em outra ordem, empresa nova, limite da memória, decodificação de títulos e endereços, cookies nas consultas, migração do liga/desliga na instalação e na atualização, clique nas notificações (cards reais em `tests/fixtures/`).
- `tests/coolworks-job.test.js` também cobre a vaga sem e-mail (só "Apply Now"), que não ganha botão.
- `tests/seasonaljobs-page.test.js` — leitura da página de vaga do SeasonalJobs (e-mail, cargo, empresa, número do caso) com uma leitura do texto por verificação.
- `tests/new-jobs-list.test.js` — lista de vagas novas no popup e na aba dedicada (`?view=jobs`): exibição, contagem de não abertas, marcação de vaga já aberta ao clicar, botão Limpar e botão Abrir em aba.
- `tests/h2jobboard.test.js` — H2 Job Board: leitura da vaga (dados reais em `tests/fixtures/`), carta por tipo de vaga, exigências, preenchimento sem trocar o texto do usuário, perfil pessoal fora do git.
- `tests/ai-writer.test.js` — textos com IA: pedido ao Claude pelo SDK real (com `fetch` falso) e ao Gemini, cada erro da API virando aviso, falha caindo no texto padrão, dois cliques do e-mail, carta do H2, popup (chave mascarada, campo vazio mantém a chave, PDF recusado acima de 4 MB), cofre (`lib/vault.js`, com IndexedDB falso), clique de verdade, limite por aba e por hora, prazo de 2 minutos e guardas de que a chave e o PDF não passam pelo `chrome.storage`.
- `tests/h2jobboard-monitor.test.js` — monitor do H2 Job Board (lista real em `tests/fixtures/`): registro inicial, vaga nova, vaga antiga que sobe de página, várias páginas, falhas, clique na notificação e liga/desliga.

### SDK do Claude (`vendor/anthropic-sdk.js`)

A extensão não tem etapa de build: o SDK oficial `@anthropic-ai/sdk` vai pronto, num arquivo só, em `vendor/anthropic-sdk.js`. Para atualizar, mude a versão em `scripts/build-vendor.mjs` e rode `node scripts/build-vendor.mjs`; o `npm install` acontece numa pasta local fora do projeto (`%LOCALAPPDATA%\seasonaljobs-build`), porque `node_modules` não funciona dentro do Google Drive.

---

## 👨‍💻 Tecnologias Utilizadas

- **JavaScript Vanilla:** Lógica de Background Service Workers e manipulação avançada de DOM (Single Page Applications - SPA).
- **CSS3:** Interfaces responsivas e Injeção de UI (Botão Flutuante).
- **Manifest V3:** A mais recente, segura e rápida arquitetura de extensões do Google Chrome.
- **RESTful APIs:** Integração assíncrona com os endpoints nativos do Azure DataHub.

---

<div align="center">
  <i>Desenvolvido para automatizar o seu sucesso profissional! 🚀</i>
</div>
