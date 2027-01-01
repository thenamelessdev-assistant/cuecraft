export const reviewKinds = ['Fix', 'Listen', 'Confirm', 'Optional'];

// TTML uses one <p> per lead. Cuecraft adds a row for each nested backing vocal.
export function parseReview(source, lines) {
  let data;
  try { data = JSON.parse(source); }
  catch { throw Error('Paste valid JSON from your reviewer (without Markdown fences).'); }
  if (data?.version !== 1 || !Array.isArray(data.comments)) {
    throw Error('Expected a Cuecraft review with version 1 and a comments array.');
  }
  const groups = [];
  lines.forEach((line, row) => {
    if (!line.bg) groups.push([row]);
    else groups.at(-1)?.push(row);
  });
  const byRow = lines.map(() => []);
  data.comments.forEach((entry, i) => {
    const fail = message => { throw Error('Comment ' + (i + 1) + ': ' + message); };
    if (!Number.isSafeInteger(entry?.line) || entry.line < 1) fail('line must be a positive whole number.');
    const bg = entry.background === undefined ? 0 : entry.background;
    if (entry.background !== undefined && (!Number.isSafeInteger(bg) || bg < 1)) {
      fail('background must be a positive whole number when supplied.');
    }
    const row = groups[entry.line - 1]?.[bg];
    if (row == null) fail('L' + entry.line + (bg ? ', background ' + bg : '') + ' is not in this project. Open the TTML version the reviewer used.');
    if (!reviewKinds.includes(entry.kind)) fail('kind must be Fix, Listen, Confirm or Optional.');
    if (typeof entry.comment !== 'string' || !entry.comment.trim()) fail('comment must be non-empty text.');
    byRow[row].push({ kind: entry.kind, comment: entry.comment.trim() });
  });
  return byRow;
}
