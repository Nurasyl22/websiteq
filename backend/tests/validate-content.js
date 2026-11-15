// ============================================================================
//  Контент JSON валидациясы (тест ретінде де, CLI ретінде де істейді).
//  Тексереді: міндетті өрістер, ID бірегейлігі, дұрыс жауаптардың барлығы.
//
//    npm run validate:content
// ============================================================================
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(BACKEND, 'content');

export async function loadContent() {
  const read = async name => JSON.parse(await readFile(path.join(CONTENT, name), 'utf8'));
  return {
    questions: await read('game-questions.json'),
    answers: await read('game-answers.json'),
    wordGames: await read('word-games.json'),
    debateCases: await read('debate-cases.json')
  };
}

/** Барлық контентті тексереді, қателер массивін қайтарады. */
export async function validateContent() {
  const errors = [];
  const content = await loadContent();

  // ── game-questions ──
  if (!Array.isArray(content.questions)) errors.push('game-questions.json массив болуы керек');
  else {
    const ids = new Set();
    content.questions.forEach((question, index) => {
      const where = `game-questions[${index}]`;
      if (!question || typeof question !== 'object') { errors.push(`${where}: объект емес`); return; }
      if (typeof question.id !== 'string' || !question.id.trim()) errors.push(`${where}: id жоқ`);
      else if (ids.has(question.id)) errors.push(`${where}: id қайталанған (${question.id})`);
      else ids.add(question.id);
      if (typeof question.prompt !== 'string' || !question.prompt.trim()) errors.push(`${where}: prompt жоқ`);
      if (!Array.isArray(question.options) || question.options.length < 2) errors.push(`${where}: options кемінде 2 болуы керек`);
      else {
        const optionIds = new Set();
        question.options.forEach((option, optionIndex) => {
          if (!option || typeof option.id !== 'string' || typeof option.label !== 'string') errors.push(`${where}.options[${optionIndex}]: id/label жоқ`);
          else if (optionIds.has(option.id)) errors.push(`${where}.options: қайталанған option id (${option.id})`);
          else optionIds.add(option.id);
        });
      }
    });
  }

  // ── game-answers ──
  if (!content.answers || typeof content.answers !== 'object' || Array.isArray(content.answers)) {
    errors.push('game-answers.json объект болуы керек');
  } else {
    const questionById = new Map((content.questions || []).map(question => [question.id, question]));
    for (const [id, answerId] of Object.entries(content.answers)) {
      const question = questionById.get(id);
      if (!question) { errors.push(`game-answers: ${id} сұрағы табылмады`); continue; }
      if (!question.options.some(option => option.id === answerId)) errors.push(`game-answers: ${id} үшін ${answerId} жауабы жоқ`);
    }
    for (const id of questionById.keys()) {
      if (!(id in content.answers)) errors.push(`game-answers: ${id} сұрағының дұрыс жауабы жоқ`);
    }
  }

  // ── word-games ──
  if (!Array.isArray(content.wordGames)) errors.push('word-games.json массив болуы керек');
  else {
    const ids = new Set();
    content.wordGames.forEach((item, index) => {
      const where = `word-games[${index}]`;
      if (!item || typeof item !== 'object') { errors.push(`${where}: объект емес`); return; }
      if (typeof item.id !== 'string' || !item.id.trim()) errors.push(`${where}: id жоқ`);
      else if (ids.has(item.id)) errors.push(`${where}: id қайталанған (${item.id})`);
      else ids.add(item.id);
      for (const field of ['quote', 'author', 'start', 'end']) {
        if (typeof item[field] !== 'string' || !item[field].trim()) errors.push(`${where}: ${field} жоқ`);
      }
      if (!Array.isArray(item.optionsAuthor) || item.optionsAuthor.length < 2) errors.push(`${where}: optionsAuthor кемінде 2 болуы керек`);
      else if (!item.optionsAuthor.includes(item.author)) errors.push(`${where}: author optionsAuthor ішінде жоқ`);
      if (!Array.isArray(item.optionsEnd) || item.optionsEnd.length < 2) errors.push(`${where}: optionsEnd кемінде 2 болуы керек`);
      else if (!item.optionsEnd.includes(item.end)) errors.push(`${where}: end optionsEnd ішінде жоқ`);
    });
  }

  // ── debate-cases ──
  if (!Array.isArray(content.debateCases)) errors.push('debate-cases.json массив болуы керек');
  else {
    const ids = new Set();
    content.debateCases.forEach((item, index) => {
      const where = `debate-cases[${index}]`;
      if (!item || typeof item !== 'object') { errors.push(`${where}: объект емес`); return; }
      if (typeof item.id !== 'string' || !item.id.trim()) errors.push(`${where}: id жоқ`);
      else if (ids.has(item.id)) errors.push(`${where}: id қайталанған (${item.id})`);
      else ids.add(item.id);
      for (const field of ['title', 'context', 'answer', 'explanation']) {
        if (typeof item[field] !== 'string' || !item[field].trim()) errors.push(`${where}: ${field} жоқ`);
      }
      // sideA/sideB — {who, claim} нысандары.
      for (const side of ['sideA', 'sideB']) {
        const value = item[side];
        if (!value || typeof value !== 'object') errors.push(`${where}: ${side} объект болуы керек`);
        else if (typeof value.who !== 'string' || !value.who.trim()) errors.push(`${where}: ${side}.who жоқ`);
        else if (typeof value.claim !== 'string' || !value.claim.trim()) errors.push(`${where}: ${side}.claim жоқ`);
      }
      if (!Array.isArray(item.options) || item.options.length < 2) errors.push(`${where}: options кемінде 2 болуы керек`);
      else if (!item.options.some(option => option.id === item.answer)) errors.push(`${where}: answer options ішінде жоқ`);
    });
  }

  return { errors, counts: {
    questions: content.questions?.length || 0,
    answers: Object.keys(content.answers || {}).length,
    wordGames: content.wordGames?.length || 0,
    debateCases: content.debateCases?.length || 0
  } };
}

describe('Контент JSON валидациясы', () => {
  test('барлық контент файлдары дұрыс', async () => {
    const { errors, counts } = await validateContent();
    assert.deepEqual(errors, [], `Контент қателері:\n${errors.join('\n')}`);
    assert.ok(counts.questions >= 10, 'кемінде 10 сұрақ болуы керек');
    assert.ok(counts.wordGames >= 10, 'кемінде 10 сөз ойыны болуы керек');
    assert.ok(counts.debateCases >= 1, 'кемінде 1 дау кейсі болуы керек');
  });
});

// CLI режимі
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { errors, counts } = await validateContent();
  console.log('Контент саны:', counts);
  if (errors.length) {
    console.error(`\n${errors.length} қате табылды:`);
    for (const error of errors.slice(0, 50)) console.error('  ✗', error);
    process.exitCode = 1;
  } else {
    console.log('✓ Барлық контент дұрыс.');
  }
}
