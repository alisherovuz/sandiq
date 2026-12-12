/* Text rules for letters and cards.
   Step one is this word list, run when a letter arrives. Because chests stay sealed until 1 January,
   a slower second check (see the worker in notify.js) has days to catch what the list misses. */

const BAD_PREFIX = ['хуй', 'хуе', 'хуи', 'хуя', 'хую', 'наху', 'поху', 'оху', 'ниху', 'пизд', 'ебат', 'ебан', 'ебал', 'ебуч', 'ебла', 'ебну', 'заеб', 'уеб', 'выеб', 'долбоеб', 'бляд', 'блят', 'мудак', 'мудил', 'гандон', 'пидор', 'пидар', 'шлюх',
  'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'whore', 'slut', 'jalab', 'qanjiq', 'dalbayob', 'dolboyob', 'pidaras', 'pidor', 'gandon', 'blyad', 'blyat', 'haromi', 'xaromi', 'sika', 'siki', 'sikd', 'qotoq', 'naxuy', 'nahuy', 'poxuy', 'pizd'];
const BAD_EXACT = ['бля', 'сука', 'суки', 'сучка', 'suka', 'blya'];
const BAD_PHRASE = ['oldiraman', 'убью', 'убить тебя', 'kill you', 'сдохни'];
const LINK = /(https?:\/\/|www\.|t\.me\/|@[a-z0-9_]{4,}|\b[a-z0-9-]{2,}\.(com|ru|uz|kz|kg|net|org|io|me|xyz|top|site|click|link)\b)/i;

/* Drop control characters and squeeze spaces. Line breaks survive, at most two in a row. */
export function cleanText(input, max) {
  return String(input ?? '')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁠-⁯﻿]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}
export function cleanName(input, max) {
  return cleanText(input, 200).replace(/\n/g, ' ').replace(/[<>]/g, '').slice(0, max).trim();
}

/* ok | short | blocked | link */
export function moderate(text, { minLength = 8 } = {}) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (raw.length < minLength) return 'short';
  if (LINK.test(raw)) return 'link';
  const norm = raw.toLowerCase().replace(/[ʻʼ’‘`']/g, '').replace(/ё/g, 'е').replace(/0/g, 'o').replace(/@/g, 'a').replace(/\$/g, 's');
  const tokens = norm.split(/[^a-zа-яўқғҳ]+/).filter(Boolean).map((w) => w.replace(/(.)\1{2,}/g, '$1'));
  for (const w of tokens) {
    if (BAD_EXACT.includes(w)) return 'blocked';
    for (const p of BAD_PREFIX) if (w.startsWith(p)) return 'blocked';
  }
  const flat = tokens.join(' ');
  for (const p of BAD_PHRASE) if (flat.includes(p)) return 'blocked';
  return 'ok';
}

/* Optional second check by a language model. Returns true when the letter should be hidden.
   Any failure counts as "not flagged": the word list has already run. */
export async function llmFlags(text, { apiKey, model, fetchImpl = fetch, timeoutMs = 8000 }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model,
        max_tokens: 5,
        system: 'You screen short New Year letters between friends, written in Uzbek, Russian or English. Reply with exactly one word. Reply HIDE if the letter contains threats, sexual content, slurs, harassment, or a serious insult meant to hurt. Reply KEEP for everything else, including teasing between friends, sad or emotional letters, and criticism.',
        messages: [{ role: 'user', content: 'Letter:\n' + text }],
      }),
    });
    if (!res.ok) return false;
    const json = await res.json();
    const word = String(json?.content?.[0]?.text || '').trim().toUpperCase();
    return word.startsWith('HIDE');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
