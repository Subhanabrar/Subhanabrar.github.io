/* Switches the trunnion between its two SolidWorks configurations. */
const box = document.getElementById('trunnion');
const btns = document.querySelectorAll('[data-alt]');
for (const b of btns) b.addEventListener('click', () => {
  box.classList.toggle('alt', b.dataset.alt === '1');
  for (const o of btns) o.setAttribute('aria-pressed', o === b);
});
