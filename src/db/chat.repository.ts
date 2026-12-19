import { query } from './index.js';

export type ChatMessageRole = 'user' | 'bot';

export type ChatMessageRow = {
  id: string;
  user_id: string;
  role: ChatMessageRole;
  text: string;
  created_at: string;
};

export type CreateChatMessageInput = {
  user_id: string;
  role: ChatMessageRole;
  text: string;
};

export async function createChatMessage(input: CreateChatMessageInput) {
  const result = await query<ChatMessageRow>(
    `INSERT INTO chat_message (user_id, role, text)
     VALUES ($1, $2, $3)
     RETURNING id, user_id, role, text, created_at`,
    [input.user_id, input.role, input.text]
  );

  return result.rows[0];
}

export async function listChatMessagesByUserId(userId: string, limit = 50) {
  const result = await query<ChatMessageRow>(
    `SELECT id, user_id, role, text, created_at
     FROM (
       SELECT id, user_id, role, text, created_at
       FROM chat_message
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT $2
     ) recent
     ORDER BY created_at ASC, id ASC`,
    [userId, limit]
  );

  return result.rows;
}
