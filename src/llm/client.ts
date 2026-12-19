type ChatMessage = {
  role: 'system' | 'user';
  content: string;
};

type LlmConfig = {
  url: string;
  apiKey: string;
  model: string;
};

function getLlmConfig(): LlmConfig | null {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const customModel = process.env.LLM_MODEL?.trim();

  if (groqKey) {
    return {
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: groqKey,
      model: customModel || 'openai/gpt-oss-20b',
    };
  }

  if (geminiKey) {
    return {
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      apiKey: geminiKey,
      model: customModel || 'gemini-3.5-flash-lite',
    };
  }

  return null;
}

export function isLlmConfigured() {
  return getLlmConfig() !== null;
}

export async function askLlm(messages: ChatMessage[]) {
  const config = getLlmConfig();

  if (!config) {
    throw new Error('LLM no configurado');
  }

  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      messages,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`LLM ${response.status}: ${detail.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const answer = data.choices?.[0]?.message?.content?.trim();

  if (!answer) {
    throw new Error('LLM sin respuesta');
  }

  return answer;
}
