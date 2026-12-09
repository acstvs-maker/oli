// Camada de armazenamento. Hoje usa o localStorage do aparelho.
// Para trocar (IndexedDB, nuvem...), basta reescrever este arquivo
// mantendo as mesmas funções: load, save, clear, persist.

const KEY = 'oli:dados:v1';

export const storage = {
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error('Não consegui ler os dados', e);
      return null;
    }
  },

  save(state) {
    localStorage.setItem(KEY, JSON.stringify(state));
  },

  clear() {
    localStorage.removeItem(KEY);
  },

  /** Pede ao navegador para não apagar os dados sozinho. */
  async persist() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        if (await navigator.storage.persisted()) return true;
        return await navigator.storage.persist();
      }
    } catch { /* sem suporte */ }
    return false;
  },
};
