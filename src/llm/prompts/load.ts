import { readFileSync } from 'node:fs';
import { join } from 'node:path';

function loadPrompt(fileName: string) {
  return readFileSync(join(__dirname, fileName), 'utf8').trim();
}

export const answerPrompt = loadPrompt('answer.prompt.txt');
export const intentPrompt = loadPrompt('intent.prompt.txt');
