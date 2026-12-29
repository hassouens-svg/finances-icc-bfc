// Cloudflare Workers : remplace `undici` (client HTTP de Node, non supporté) par le fetch natif du Worker.
// Utilisé par le SDK node-appwrite ; Agent ne sert qu'aux certificats auto-signés (non utilisé ici).
export const fetch = (input, init = {}) => {
  const { dispatcher: _d, ...rest } = init ?? {};
  return globalThis.fetch(input, rest);
};
export const FormData = globalThis.FormData;
export const File = globalThis.File;
export class Agent { destroy() {} }
export default { fetch, FormData, File, Agent };
