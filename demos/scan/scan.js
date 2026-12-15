function analyser(exemple = {}) {
  const {titre, libelle, cible, destinations, informative, alternative} = exemple;
  function verdict(connu, valide, preuve) {
    if (!connu) return {statut: 'non_mesure', preuve: 'Donnée indisponible'};
    return {statut: valide ? 'conforme' : 'a_corriger', preuve};
  }
  return [
    {id: 'titre', ...verdict(typeof titre === 'string',
      /menuiserie/i.test(titre) && /nord-isère/i.test(titre), 'Titre observé — « ' + titre + ' »')},
    {id: 'contact', ...verdict(typeof libelle === 'string' && typeof cible === 'string' && Array.isArray(destinations),
      libelle === 'Demander un devis' && !!cible && destinations?.includes(cible),
      '« ' + libelle + ' » · ' + (cible || 'sans destination'))},
    {id: 'image', ...verdict(typeof informative === 'boolean' && typeof alternative === 'string',
      informative ? !!alternative?.trim() : alternative === '',
      (informative ? 'Image informative' : 'Décoration') + ' · ' + (alternative || 'alternative vide'))}
  ].map((result, i) => ({...exemple.fiches?.[i], ...result}));
}

function initialiser() {
  const get = id => document.getElementById(id);
  const cards = [...document.querySelectorAll('.report details')];
  const fiches = cards.map(card => {
    const [, effet_possible, action, verification, effort] =
      [...card.querySelectorAll('p,small')].map(node => node.textContent);
    return {effet_possible, action, verification, effort};
  });
  const destinations = [...document.querySelectorAll('[id]')].map(el => '#' + el.id);
  const initial = {titre: get('headline').textContent, libelle: get('sample').textContent,
    cible: '', informative: true, alternative: '', destinations, fiches};
  const corrected = {...initial, titre: get('newTitle').textContent,
    libelle: get('quote').textContent, cible: get('quote').hash, alternative: get('description').textContent};
  const caption = get('caption').textContent;
  function render(after) {
    const data = after ? corrected : initial;
    get('headline').textContent = data.titre;
    get('sample').hidden = after;
    get('quote').hidden = !after;
    get('devis').hidden = true;
    get('caption').textContent = after ? 'Aperçu mobile · Essayez le lien de devis fictif.' : caption;
    get('before').setAttribute('aria-pressed', !after);
    get('after').setAttribute('aria-pressed', after);
    const results = analyser(data);
    get('state').textContent = results.every(r => r.statut === 'conforme')
      ? 'Trois contrôles réussis' : 'Trois priorités';
    results.forEach(({statut, preuve}, i) => {
      const card = cards[i];
      card.open = i === 0;
      card.querySelector('.proof').textContent = preuve;
      card.querySelector('summary').dataset.mark = statut === 'conforme' ? '✓' : '0' + (i + 1);
      card.querySelectorAll('p:not(.proof),small').forEach((el,j) => {
        el.hidden = after && j !== 2;
      });
    });
  }
  get('quote').onclick = event => {
    event.preventDefault();
    get('devis').hidden = false;
    get('devis').focus();
  };
  get('before').onclick = () => render(false);
  get('after').onclick = () => render(true);
  get('print').onclick = () => window.print();
  get('duplicate').onclick = async () => {
    const notice = document.querySelector('[role=status]');
    try {
      await navigator.clipboard.writeText(get('model').textContent);
      notice.textContent = 'Modèle copié.';
    } catch {
      window.getSelection().selectAllChildren(get('model'));
      notice.textContent = 'Copiez le texte sélectionné avec votre appareil.';
    }
  };
  render(false);
  get('duplicate').hidden = document.querySelector('.tools').hidden = false;
}
if (typeof document !== 'undefined') initialiser();
if (typeof module !== 'undefined') module.exports = analyser;
