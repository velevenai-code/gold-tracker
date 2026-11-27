// Optional: Cloudflare Worker that keeps an AI API key server-side.
// Deploy (free plan): wrangler deploy, then `wrangler secret put OPENAI_API_KEY`.
// Put the Worker URL in the app's AI settings (gear icon). Any OpenAI-compatible
// upstream works: set UPSTREAM (e.g. https://api.openai.com/v1/chat/completions,
// https://api.groq.com/openai/v1/chat/completions) and MODEL as Worker variables.
export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('POST only', { status: 405, headers: cors });
    const body = await req.json();
    const r = await fetch(env.UPSTREAM || 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.OPENAI_API_KEY },
      body: JSON.stringify({ model: env.MODEL || 'gpt-4o-mini', messages: (body.messages || []).slice(-10), max_tokens: 600 })
    });
    return new Response(await r.text(), { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
