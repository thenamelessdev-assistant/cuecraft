import { backgroundProblem, clock, interval, lineText } from './timing.js';

// These are Cuecraft heuristics, not a copy of the private Discord bot.
const confusables = { 'а':'a','е':'e','о':'o','р':'p','с':'c','х':'x','у':'y','і':'i','ј':'j','ѕ':'s','А':'A','В':'B','Е':'E','К':'K','М':'M','Н':'H','О':'O','Р':'P','С':'C','Т':'T','Х':'X','Α':'A','Β':'B','Ε':'E','Ζ':'Z','Η':'H','Ι':'I','Κ':'K','Μ':'M','Ν':'N','Ο':'O','Ρ':'P','Τ':'T','Χ':'X' };

export function lintProject(lines, songwriters = [], audioDuration = null) {
  const results = [];
  const add = (severity, code, message, line = null, word = null) => results.push({ severity, code, message, line, word });
  if (!lines.length) add('error', 'no-lyrics', 'Add lyrics before exporting.');
  if (!songwriters.some(name => name.trim())) add('warning', 'songwriters-missing', 'Add the songwriters as separate credits.');
  const seenWriters = new Set();
  for (const name of songwriters.map(n => n.trim()).filter(Boolean)) {
    const key = name.toLocaleLowerCase();
    if (seenWriters.has(key)) add('hint', 'duplicate-songwriter', `“${name}” appears more than once. Check the credits.`);
    seenWriters.add(key);
  }
  let previous = null;
  lines.forEach((line, row) => {
    const text = lineText(line), bounds = interval(line);
    const background = backgroundProblem(lines, row);
    if (background) add('error', 'background', background, row);
    if (!text.trim()) add('error', 'empty-line', 'This line has no lyric text.', row);
    if (!line.bg && bounds.b != null && previous != null && bounds.b < previous) add('error', 'line-order', 'This line starts before the preceding line. Move it into chronological order.', row);
    if (!line.bg && bounds.b != null) previous = bounds.b;
    const cues = line.mode === 'word' ? line.words : [line];
    cues.forEach((cue, index) => {
      const word = line.mode === 'word' ? index : null;
      if (cue.b == null || cue.e == null) add('error', 'timing-missing', 'Set both a start and an end time.', row, word);
      else if (!Number.isSafeInteger(cue.b) || !Number.isSafeInteger(cue.e) || cue.b < 0 || cue.e <= cue.b) add('error', 'timing-invalid', 'The start and end must be valid, and the end must follow the start.', row, word);
      else {
        if (audioDuration != null && cue.e > audioDuration) add('warning', 'past-audio', `This cue ends at ${clock(cue.e)}, after the loaded audio ends.`, row, word);
        if (cue.e - cue.b < 40) add('hint', 'very-short-cue', 'This cue lasts under 40 ms. Check the timing by ear.', row, word);
        if (cue.e - cue.b > 15000) add('hint', 'very-long-cue', 'This cue lasts over 15 seconds. Check the timing by ear.', row, word);
      }
      if (line.mode !== 'word' || index === 0) return;
      const before = line.words[index - 1];
      if (cue.b != null && before.b != null && cue.b < before.b) add('error', 'word-order', 'This word starts before the preceding word; Cuecraft cannot export overlapping word cues.', row, word);
      else if (cue.b != null && before.e != null && cue.b < before.e) add('error', 'word-overlap', `This word starts ${before.e - cue.b} ms before the preceding word ends. Snap their boundary together.`, row, word);
      else if (cue.b != null && before.e != null && !before.gap && cue.b - before.e > 300) add('hint', 'gap-inside-word', `A split word has a ${cue.b - before.e} ms gap. Check whether it is sung continuously.`, row, word);
    });
    if (/[–-]\s*$/u.test(text)) add('hint', 'fake-dash', 'The line ends with a hyphen or en dash. If this is a cut-off, consider an em dash (—).', row);
    if (/\s{2,}/u.test(text)) add('hint', 'extra-spaces', 'This line contains consecutive spaces. Check whether they are intentional.', row);
    if (/[\u200B\u200C\u200D\u2060\uFEFF]/u.test(text)) add('hint', 'invisible-character', 'This line contains an invisible formatting character. Check whether it is intentional.', row);
    // Only flag mixed-script tokens; normal Cyrillic and Greek lyrics must remain valid.
    for (const token of text.match(/[\p{L}\p{M}]+/gu) ?? []) {
      if (!/[A-Za-z]/u.test(token)) continue;
      const foreign = [...token].find(char => confusables[char]);
      if (foreign) add('warning', 'lookalike-letter', `“${token}” mixes Latin text with “${foreign}” (U+${foreign.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}), which resembles “${confusables[foreign]}”. Check the intended spelling.`, row);
    }
  });
  return results;
}
