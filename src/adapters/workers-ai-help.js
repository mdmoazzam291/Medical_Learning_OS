// Language-model adapter for the help assistant (ADR-191): Cloudflare Workers AI binding.
// Swappable: the domain only needs generate(messages) -> Promise<string>.
// llama-3.1-8b-instruct was retired by Cloudflare (error 5028, 410 Gone); gemma-4-26b-a4b-it is the
// recommended small replacement and runs on the Workers Free plan.
export const HELP_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export function workersAiGenerate(ai, { model = HELP_MODEL, maxTokens = 400 } = {}) {
  if (!ai?.run) return null;
  return async (messages) => {
    const out = await ai.run(model, { messages, max_tokens: maxTokens, temperature: 0.2 });
    // Older models return { response }; newer ones may return OpenAI-style { choices: [{ message: { content } }] }.
    const text = out?.response ?? out?.choices?.[0]?.message?.content;
    return typeof text === 'string' ? text : null;
  };
}
