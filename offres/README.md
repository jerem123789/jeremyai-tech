# Ajouter un kit à JeremyAI Tech

La page `offres/index.html` est le catalogue. Chaque produit possède une fiche dans
`/<slug>/index.html`. Garder les produits en préparation sans bouton de paiement.

Pour ouvrir une nouvelle offre :

1. Préparer et relire le vrai contenu du ZIP. Décrire exactement les fichiers, la cible,
   le prix total et les limites sur la fiche.
2. Créer un produit et un lien Stripe propres à cette offre. Utiliser un identifiant
   d'offre stable côté livraison, pour ne jamais expédier le mauvais fichier.
3. Configurer le retour de paiement et les événements Stripe, puis vérifier un achat
   de test complet jusqu'à la réception du fichier.
4. Vérifier les informations légales et les conditions de vente entre professionnels.
   Recueillir la dénomination, le SIRET et la confirmation de l'achat professionnel
   avant d'activer le lien réel. Prévoir le traitement des remboursements.
5. Ajouter la carte au catalogue, la navigation et l'URL au `sitemap.xml`.

Ne jamais mettre les ZIP payants, les clés API ou les secrets webhook dans ce dépôt
public. Le catalogue et les fiches ne contiennent que les textes et liens publics.
