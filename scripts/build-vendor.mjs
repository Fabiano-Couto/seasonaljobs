// Gera vendor/anthropic-sdk.js: o SDK oficial do Claude empacotado num arquivo só, para o service worker carregar com
// importScripts (a extensão não tem etapa de build e o service worker é script clássico).
//
// Rodar: node scripts/build-vendor.mjs
//
// As dependências de build NÃO ficam na pasta do projeto: ela mora no Google Drive, que quebra o node_modules (o node
// não conseguiu ler o package.json que o npm acabara de gravar). O script monta uma pasta local fora do Drive, instala
// ali as versões fixadas abaixo, empacota e copia só o resultado para vendor/.

import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSIONS = { '@anthropic-ai/sdk': '1.22.0', esbuild: '0.25.12' };

const project = join(dirname(fileURLToPath(import.meta.url)), '..');
const work = join(process.env.LOCALAPPDATA || tmpdir(), 'seasonaljobs-build');
mkdirSync(work, { recursive: true });

writeFileSync(join(work, 'package.json'), JSON.stringify({ private: true, devDependencies: VERSIONS }, null, 2));
writeFileSync(join(work, 'entry.js'), "import Anthropic from '@anthropic-ai/sdk';\nexport { Anthropic };\n");

const run = (command) => execSync(command, { cwd: work, stdio: 'inherit' });
run('npm install --no-audit --no-fund');
run('npx esbuild entry.js --bundle --format=iife --global-name=AnthropicSDK --platform=browser --target=chrome120 '
  + '--minify --legal-comments=eof --outfile=anthropic-sdk.js');

mkdirSync(join(project, 'vendor'), { recursive: true });
copyFileSync(join(work, 'anthropic-sdk.js'), join(project, 'vendor', 'anthropic-sdk.js'));
console.log(`vendor/anthropic-sdk.js gerado com @anthropic-ai/sdk ${VERSIONS['@anthropic-ai/sdk']} (pasta de build: ${work})`);
