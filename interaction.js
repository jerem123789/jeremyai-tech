// Signaux locaux uniquement. Aucun identifiant, stockage, script tiers ou envoi réseau.
(() => {
  const page = location.pathname;
  const signal = name => document.dispatchEvent(new CustomEvent('jeremyai:action', {
    detail: {name, page}
  }));

  for (const button of document.querySelectorAll('button[data-copy-target]')) {
    const source = document.getElementById(button.dataset.copyTarget);
    if (!source) continue;
    const message = document.createElement('span');
    message.className = 'ja-feedback';
    message.setAttribute('role', 'status');
    button.after(message);
    button.hidden = false;
    button.addEventListener('click', async () => {
      message.textContent = '';
      try {
        await navigator.clipboard.writeText(source.textContent.trim());
        message.textContent = 'Consigne copiée.';
        signal('example_copy');
      } catch {
        const selection = window.getSelection();
        if (selection) {
          selection.selectAllChildren(source);
          message.textContent = 'Texte sélectionné. Utilisez la commande Copier de votre appareil.';
        } else {
          message.textContent = 'Sélectionnez le texte puis copiez-le manuellement.';
        }
      }
    });
  }

  if (page === '/kit-ia-dirigeant/') signal('kit_view');
  if (/^\/(blog|metiers)\/.+/.test(page)) {
    const article = document.querySelector('main article') || document.querySelector('main');
    if (article && 'IntersectionObserver' in window) {
      // Un repère de profondeur de lecture, sans prétendre que le guide a été lu.
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          signal('guide_end_view');
          observer.disconnect();
        }
      });
      if (article.lastElementChild) observer.observe(article.lastElementChild);
    }
  }
  document.addEventListener('click', event => {
    const a = event.target.closest('a[href]');
    if (!a) return;
    if (a.protocol === 'mailto:' && a.closest('#memoire-metier')) signal('demo_email_click');
    if (a.hostname === 'www.jeremyai.fr' && a.pathname !== '/a-propos') signal('consulting_outbound');
    if (a.hostname === 'calendly.com') signal('booking_click');
    if (a.pathname === '/kit-ia-dirigeant/' && a.hash === '#essai') signal('example_link_click');
  });
  document.querySelector('#acheter form')?.addEventListener('submit', event => {
    if (!event.defaultPrevented) signal('checkout_start');
  });
})();
