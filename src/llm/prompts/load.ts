import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const answerPrompt = readFileSync(
  join(__dirname, 'answer.prompt.txt'),
  'utf8'
).trim();
