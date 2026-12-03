# Livraison privée : environnement de test uniquement
Le code ne se déploie pas avec le site statique. La sandbox ne distribue qu'un fichier factice et ne collecte aucun e-mail. Pas de production ni de lien sur l'accueil.

## Configuration de recette
1. Préparer un Worker HTTPS dédié (sans route de production), une base D1 **neuve** et un bucket R2 privé dédié, sans URL publique. Appliquer `schema.sql`, lier D1 à `ORDERS` et R2 à `PRIVATE_KITS`. Ajouter uniquement `kit-ia-dirigeant-demo.txt` dans le bucket de test.
2. Configurer `SANDBOX_ORIGIN` (sans slash final), `STRIPE_KIT_TEST_LINK` (le Payment Link de test), `STRIPE_KIT_PAYMENT_LINK_ID` et `STRIPE_KIT_SUBTOTAL_CENTS=4900`. La confirmation de test Stripe doit rediriger vers `/stripe/success?session_id={CHECKOUT_SESSION_ID}` sur ce Worker. Configurer également `payment_intent_data.metadata.offer=kit_ia_dirigeant` pour identifier les remboursements.
3. Déclarer le webhook Stripe test sur `/stripe/webhook` (types `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`) et saisir `STRIPE_WEBHOOK_SECRET` comme secret du Worker. Aucune clé et aucun fichier payant ne doivent être ajoutés au dépôt.
4. Démarrer à `/stripe/start`, payer avec la carte de test, puis récupérer le fichier factice dans le même navigateur. Tester l'échec, la duplication, le remboursement total et l'accès dans un autre navigateur. Le lien Stripe nu ne donne aucun droit au fichier. Le téléchargement expire sous 24 h. Tester aussi le retour client si le webhook arrive après la redirection.
5. Avant une vente réelle, prévoir la récupération sécurisée d'un achat après fermeture du navigateur ou expiration (par exemple par un e-mail transactionnel vérifié), l'assistance/les remboursements partiels, la licence/les conditions et la configuration en production distincte. Ne pas brancher le ZIP réel à ce Worker de test.

Exécuter `node --test worker.test.mjs delivery.test.mjs` (Node 24+). Les tests locaux ne remplacent pas la recette de bout en bout entre Stripe et Cloudflare.
