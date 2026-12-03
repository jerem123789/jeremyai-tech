# Stripe : prototype de réception en environnement de test uniquement

Ce dossier ne s'exécute pas depuis le site statique. Aucun lien de paiement, secret ou fichier payant n'est inclus. Ne pas déployer sur le domaine de production.

1. Confirmer le régime de TVA actuel et le prix test. Créer le produit et un Payment Link de test à quantité fixe, en EUR, sans réduction. L'identifiant `plink_…` désigne précisément ce kit.
2. Sur un Worker Cloudflare de test distinct, appliquer `schema.sql` à une base D1 de test et l'associer sous `ORDERS`. Définir `STRIPE_KIT_SUBTOTAL_CENTS` et `STRIPE_KIT_PAYMENT_LINK_ID`. Ne pas partager les ressources de production.
3. Déclarer le webhook Stripe test sur `/stripe/webhook`, événements `checkout.session.completed` et `checkout.session.async_payment_succeeded`. Saisir `STRIPE_WEBHOOK_SECRET` exclusivement comme secret du Worker. Le Worker refuse les événements live et ne conserve ni coordonnées ni identifiants bancaires.
4. Le prototype vérifie le paiement et enregistre la commande une seule fois ; il **ne livre aucun fichier**. Avant publication, ajouter un stockage R2 privé et l'envoi transactionnel d'un lien temporaire ; prévoir une reprise en cas d'échec d'envoi et la révocation si remboursement. Ni le ZIP, ni un accès public au bucket, ni l'URL de succès Stripe ne doivent servir de preuve de paiement.
5. Contrôler le parcours complet en environnement de test avant d'ouvrir l'achat : paiement accepté/refusé, doublons, perte de connexion après paiement, reprise d'envoi, expiration et remboursement. Vérifier les informations vendeur, les conditions, la licence et le circuit de facturation avant activation réelle.

Tests locaux du code : `node --test worker.test.mjs` (Node 20+), avec un stockage simulé. Ils ne remplacent pas un test Stripe → Cloudflare réel.

- [Stripe : traitement après paiement](https://docs.stripe.com/checkout/fulfillment)
- [Stripe : vérification des webhooks](https://docs.stripe.com/webhooks/signature)
