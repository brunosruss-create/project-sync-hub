/** Teto global de chamadas Gemini simultâneas (uma chave para toda a plataforma). */
export const GEMINI_SLOT_LIMIT = 18;

let active = 0;
const waiters: Array<() => void> = [];

function acquire(): Promise<void> {
  if (active < GEMINI_SLOT_LIMIT) {
    active++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiters.push(() => {
      active++;
      resolve();
    });
  });
}

function release() {
  active = Math.max(0, active - 1);
  const next = waiters.shift();
  if (next) next();
}

/** Segura um slot só durante a API Gemini. Digitacao/envio ficam de fora. */
export async function withGeminiSlot<T>(fn: () => Promise<T>): Promise<T> {
  await acquire();
  try {
    return await fn();
  } finally {
    release();
  }
}

export function resetGeminiSlotForTests() {
  active = 0;
  waiters.length = 0;
}

export function geminiSlotActiveForTests() {
  return active;
}
