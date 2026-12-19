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

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestLlm(config: LlmConfig, messages: ChatMessage[]) {
  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.2,
      max_tokens: 1024,
      messages,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    const error = new Error(`LLM ${response.status}: ${detail.slice(0, 300)}`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }

  const data = (await response.json()) as {
    choices?: Array<{
      finish_reason?: string;
      message?: { content?: unknown };
    }>;
  };
  const raw = data.choices?.[0]?.message?.content;
  const answer = Array.isArray(raw)
    ? raw
        .map((part) =>
          typeof part === 'string'
            ? part
            : part && typeof part === 'object' && 'text' in part
              ? String((part as { text?: unknown }).text ?? '')
              : ''
        )
        .join('')
        .trim()
    : typeof raw === 'string'
      ? raw.trim()
      : '';

  if (!answer) {
    throw new Error(
      `LLM sin respuesta (${data.choices?.[0]?.finish_reason ?? 'sin finish_reason'})`
    );
  }

  return answer;
}

export async function askLlm(messages: ChatMessage[]) {
  const config = getLlmConfig();

  if (!config) {
    throw new Error('LLM no configurado');
  }

  try {
    return await requestLlm(config, messages);
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    const empty =
      error instanceof Error && error.message.startsWith('LLM sin respuesta');

    if (status !== 429 && !empty) {
      throw error;
    }

    await wait(status === 429 ? 7000 : 500);
    return requestLlm(config, messages);
  }
}
