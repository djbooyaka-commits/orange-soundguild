// Presentation only. No native API or credentials are exposed to the page.
window.addEventListener('DOMContentLoaded', () => {
  if (window.location.origin !== 'https://orangesoundguild.com') return;
  const style = document.createElement('style');
  style.textContent = 'aside[aria-label="Advertisement"] { display: none !important; }';
  document.head.appendChild(style);
});
