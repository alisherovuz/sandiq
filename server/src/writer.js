/* Optional: Claude writes a fresh greeting when someone taps "another one". Falls back to the text bank on any problem. */
import { letterText } from './texts.js';
import { moderate, cleanText } from './moderation.js';

const WHO = {
  uz: { ona: 'onasi', ota: 'otasi', dost: "do'sti", sevgili: 'sevgilisi', ustoz: 'ustozi', hamkasb: 'hamkasbi' },
  ru: { ona: 'мама', ota: 'папа', dost: 'друг', sevgili: 'любимый человек', ustoz: 'учитель', hamkasb: 'коллега' },
  en: { ona: 'mother', ota: 'father', dost: 'friend', sevgili: 'partner', ustoz: 'teacher', hamkasb: 'colleague' },
};
const LANG = { uz: "Uzbek in Latin script, typed with plain apostrophes (o', g'), never ş ç ö ğ", ru: 'Russian', en: 'English' };
const TONE = { warm: 'warm and sincere', respect: 'respectful', fun: 'light and funny, kind teasing only' };

export async function writeLetter({ lang, rel, tone, n, config, fetchImpl = fetch }) {
  const fallback = letterText(lang, rel, tone, n).text;
  if (!config.writerLlm || !config.anthropicKey) return fallback;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': config.anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: config.writerModel, max_tokens: 300,
        system: `You write short New Year 2027 greeting cards. Write in ${LANG[lang] || LANG.uz}. 2 to 4 short sentences, at most 240 characters. Look back on 2026 in one sentence and wish something for 2027. No greeting line at the start (the card adds "Dear ..." itself), no signature, no emojis, no quotation marks, no religious phrases. Plain, natural words a real person would write.`,
        messages: [{ role: 'user', content: `The card is for the sender's ${(WHO[lang] || WHO.uz)[rel] || 'friend'}. Tone: ${TONE[tone] || TONE.warm}. Variant number ${n}.` }],
      }),
    });
    if (!res.ok) return fallback;
    const json = await res.json();
    const text = cleanText(json?.content?.[0]?.text || '', 260);
    return text.length >= 40 && moderate(text) === 'ok' ? text : fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
