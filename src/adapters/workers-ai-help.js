// Language-model adapter for the help assistant (ADR-191): Cloudflare Workers AI binding.
// Swappable: the domain only needs generate(messages) -> Promise<string>.
export const HELP_MODEL = '@cf/meta/llama-3.1-8b-instruct';
export function workersAiGenerate(ai, { model = HELP_MODEL, maxTokens = 160 } = {}) {
  if (!ai?.run) return null;
  return async (messages) => {
    const out = await ai.run(model, { messages, max_tokens: maxTokens, temperature: 0.2 });
    return typeof out?.response === 'string' ? out.response : null;
  };
}
