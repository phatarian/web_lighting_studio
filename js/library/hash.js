/** SHA-256 (hex) of one or more text files, line endings normalised so Windows/Unix checkouts hash alike. Works in Node and in secure browser contexts. */
export async function hashTexts(texts) {
  const subtle = globalThis.crypto?.subtle; if (!subtle) return null;
  const data = new TextEncoder().encode(texts.map(t => t.replace(/\r\n/g, '\n')).join('\u0000'));
  return [...new Uint8Array(await subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
}
