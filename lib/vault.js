// Cofre da extensão: a chave da API e o currículo em PDF ficam no IndexedDB da própria extensão, e não no
// chrome.storage.local. O storage.local é lido pelos content scripts (que rodam dentro das páginas dos sites) e o
// storage.onChanged entrega cada valor novo a todas as abas abertas; o IndexedDB da origem chrome-extension:// só o
// popup e o service worker alcançam (revisão independente de 18/12/2026).
//
// Carregado pelo popup (<script>) e pelo service worker (importScripts).

const VAULT_DB = 'seasonaljobs-vault';
const VAULT_STORE = 'kv';

function openVault() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(VAULT_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(VAULT_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// work(store) faz os pedidos e devolve o valor final, que só vale depois que a transação termina
async function vaultRun(mode, work) {
  const db = await openVault();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(VAULT_STORE, mode);
      const value = work(tx.objectStore(VAULT_STORE));
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Mesmo formato do chrome.storage: só as chaves que existem
function vaultGet(keys) {
  return vaultRun('readonly', (store) => {
    const found = {};
    for (const key of keys) {
      const request = store.get(key);
      request.onsuccess = () => { if (request.result !== undefined) found[key] = request.result; };
    }
    return found;
  });
}

function vaultSet(items) {
  return vaultRun('readwrite', (store) => {
    for (const [key, value] of Object.entries(items)) store.put(value, key);
  });
}

function vaultRemove(keys) {
  return vaultRun('readwrite', (store) => {
    for (const key of [].concat(keys)) store.delete(key);
  });
}
