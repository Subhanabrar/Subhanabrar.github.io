/* Email links still open a mail app, and also copy the address for people without one. */
const note = document.getElementById('copied');
let timer = 0;
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the older way */ }
  const box = document.createElement('textarea');
  box.value = text;
  box.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(box);
  box.select();
  const ok = document.execCommand('copy');
  box.remove();
  return ok;
}
for (const a of document.querySelectorAll('a[href^="mailto:"]')) {
  a.addEventListener('click', async () => {
    const address = a.getAttribute('href').slice(7);
    const ok = await copy(address);
    a.focus({ preventScroll: true });
    note.textContent = ok ? `Email address copied: ${address}` : `Email me at ${address}`;
    note.classList.add('is-on');
    clearTimeout(timer);
    timer = setTimeout(() => note.classList.remove('is-on'), 4000);
  });
}
