# Captures et images : état de la branche

Captures validées le **3 décembre 2026** sur `feat/overlay-comment-screenshots`
(`f330e05`), puis fusionnées et poussées sur `dev` le **12 décembre 2026**
(`65d265f`). La reprise de l’ancrage se fait séparément sur
`fix/overlay-anchor-fallback` : voir [son état et ses validations](anchor-fallback.md).
Le test d’une preview déployée reste à réaliser.

## Documents de référence

- [Usage, limites et configuration](../README.md#captures-et-images).
- [Contrat backend proposé pour les pièces jointes](comment-attachments-api.md).
- [Piste suivante : capture et replay du DOM](https://github.com/orgs/Devver-Inc/projects/9?pane=issue&itemId=321321890).

Le contrat HTTP reste **à implémenter et à valider avec le backend**. Les exemples
de ce contrat ne sont pas des endpoints ou des types déjà disponibles.

## Ce qui fonctionne

| Fonction | État actuel |
| --- | --- |
| Capture de la page testée | Rendu du document hébergeant le SDK ; aucune API de partage d’écran ou de sélection d’un autre onglet. |
| Zone capturée | Rectangle à la souris ou au toucher, ou viewport visible entier ; coordonnées tenant compte du défilement. |
| Exclusion de l’interface | Barre Devver, pins, éditeur et contrôles de sélection exclus du rendu. |
| Import | Sélection de plusieurs PNG, JPEG ou WebP, vérifiés l’un après l’autre. |
| Galerie du brouillon | Jusqu’à 10 images, captures et imports mélangés, dans l’ordre d’ajout. |
| Vérification | Chaque image peut être revue ou retirée séparément. Annuler un lot arrête les fichiers restants et conserve les images déjà validées. |
| Floutage | Activation explicite à chaque ouverture ; zones fortement floutées avec coins arrondis ; flou aplati dans les pixels. |
| Historique | Annuler/Rétablir par icônes ; un nouvel ajout après annulation abandonne les rétablissements précédents. |
| Performance du flou | Ajouts et rétablissements incrémentaux ; validation sans recalcul ; cache des pixels d’annulation plafonné à 16 Mio, reconstruction des états anciens au besoin. |
| Aperçus | Décodage natif des octets avec `createImageBitmap`, puis dessin sur canvas ; pas d’URL `blob:` ou `data:` pour afficher ces aperçus. |
| Nettoyage | Bitmaps fermés après utilisation ; surfaces vidées au retrait/à la fermeture ; une résolution tardive du décodeur ne réaffiche pas une image retirée. |
| Gestes tactiles | Un seul `pointerId` actif ; les doigts secondaires sont ignorés ; perte de capture du pointeur gérée. |
| Fenêtres | Remplacement protégé contre un `onClose` qui appelle `show()` ; aucun modal orphelin dans les scénarios testés. |
| Persistance des images | Galerie locale IndexedDB, associée à l’identifiant du commentaire publié ; lecture et suppression individuelles. |
| Compatibilité des données | Les anciens enregistrements locaux à image unique restent lisibles. |
| Refus de publication | Une erreur HTTP 401/403 conserve le texte et les images du brouillon ; message dans l’éditeur et nouvelle tentative possible. Échap ferme d’abord la fenêtre d’erreur. |

Le mode floutage est désactivé à l’ouverture. Aucun bouton « flouter toute
l’image », formulaire de coordonnées ou masquage opaque n’est proposé.

## Parcours actuel et parcours cible

### Actuellement implémenté

1. Capture/import, vérification et retouches dans le brouillon en mémoire.
2. Au clic **Publier**, création du commentaire via le service existant :
   JSON envoyé à l’API en mode `api`, ou commentaire local en mode `local`.
3. Après création réussie, enregistrement des JPEG validés dans IndexedDB,
   sous l’identifiant du commentaire.

**Les images ne sont pas envoyées au backend**, même quand le texte du
commentaire est créé via l’API. Un échec IndexedDB conserve le commentaire et
affiche un message ; il n’existe pas encore de reprise de cet enregistrement.

Le brouillon n’est pas sauvegardé durablement. Fermer l’éditeur, changer de
contexte/page ou recharger peut l’abandonner. Une image déjà validée puis rouverte
ne permet pas de retirer les flous de la validation précédente.

Un refus d’authentification ou d’accès ne ferme plus l’éditeur. Le brouillon reste
disponible pour une nouvelle tentative, et des soumissions simultanées sont
ignorées pendant la publication. Cette protection ne remplace pas l’idempotence
serveur nécessaire après une réponse réseau perdue.

### Cible acceptée pour l’intégration

1. Les captures, imports et retouches restent dans le brouillon.
2. **Le clic Publier déclenche une requête de création contenant le commentaire
   et les fichiers validés.** Aucun pré-upload à la sélection ou au floutage.
3. Le backend coordonne MinIO et MongoDB, puis retourne le commentaire avec ses
   pièces jointes durables uniquement quand l’ensemble est enregistré.
4. Une reprise conserve la même clé d’idempotence tant que le contenu envoyé
   n’a pas changé, afin de ne pas créer un second commentaire.

La proposition HTTP est un `POST multipart/form-data` sur la route de création
existante. Les commentaires sans fichiers gardent leur format JSON actuel.
Il n’est pas prévu, en v1, d’ajouter des fichiers à un commentaire déjà publié.

## Formats et limites réellement appliqués

| Élément | Limite actuelle |
| --- | --- |
| Fichier sélectionné pour import | PNG/JPEG/WebP, 10 Mio maximum, 40 millions de pixels maximum après décodage. |
| Image validée | JPEG, qualité d’encodage 0,85, grand côté limité à 1 600 pixels, 2 Mio maximum. |
| Images par commentaire | 10 ; lot dépassant les places restantes refusé avant vérification. |
| Cache d’annulation | 16 Mio par aperçu ouvert ; l’éviction du cache ne supprime pas l’historique. |
| Images persistées localement | 40 images et 20 Mio au total, toutes galeries de cette origine confondues. |
| Éviction locale | Galeries les plus anciennes supprimées en entier, galerie en cours d’enregistrement conservée. |
| Expiration locale | 30 jours ; nettoyage à la lecture/à l’écriture, aucune purge quand le navigateur est fermé. |
| Chargement du moteur | Une promesse partagée, délai d’attente de 10 secondes, nouvel essai possible après échec. |

1 Mio = 1 048 576 octets. Les plafonds IndexedDB sont ceux de ce stockage local,
pas des quotas de production à appliquer globalement à MinIO.

La clé de galerie inclut le mode, l’API, le projet, le dépôt et la branche. Cette
séparation n’est pas une autorisation par compte : les scripts de la même origine
et les utilisateurs du même profil de navigateur peuvent accéder à IndexedDB.

## Architecture de distribution retenue

Le backend/deploy-agent conserve **un seul point d’entrée externe** à injecter,
`DEVVER_WIDGET_URL`, en plus du contexte `window.__DEVVER__` existant.

| Fichier | Disponibilité | Chargement |
| --- | --- | --- |
| `public/devver-overlay.iife.js` | Construit | Au chargement de la page ; interface, commentaires, authentification, galeries. |
| `public/devver-capture.iife.js` | Construit | Par le SDK à la première capture confirmée ; inutile pour un simple import. |
| `public/devver-capture.LICENSE.txt` | Construit | Licence de la dépendance embarquée, à publier avec les scripts. |
| `public/devver-recorder.iife.js` | Prototype sur `feat/overlay-dom-replay` | Au démarrage explicite d’un enregistrement DOM. |
| `public/devver-player.iife.js` | Prototype sur `feat/overlay-dom-replay` | À l’ouverture du replay dans l’overlay ; adaptateur pour l’application Devver à réaliser. |

`npm run build` construit le SDK, le moteur et la licence dans `dist/` et copie
les fichiers distribuables dans `public/`. Le script de build du moteur existe ;
il n’existe pas encore de pipeline de release atomique de tous les modules.

Le moteur actuel résout son URL à côté du script principal via
`document.currentScript`. Une intégration classique injectée avec `defer` garde
donc l’origine et la référence Git du SDK. Une intégration module/inline doit
fournir `rendererUrl`. Le nonce du script principal est repris pour le moteur.

Pour une publication reproductible, le contrat de distribution cible une même
référence Git immuable pour tous les fichiers. La configuration backend actuelle
pointe encore sur `overlay@dev/public/devver-overlay.iife.js` ; elle n’a pas été
modifiée par cette branche. Le SDK ne vérifie pas encore un numéro de protocole
ou de version du moteur chargé.

La capture est **désactivée par défaut**. La démo appelle
`DevverOverlay.configureScreenshots({ enabled: true })`. Le bootstrap automatique
des previews configure actuellement les commentaires et Logto, sans activer les
captures. `window.__DEVVER__` ne possède pas encore de configuration des pièces
jointes ou des futurs modules.

## Travail restant

### Overlay

- [ ] Valider puis implémenter le [contrat HTTP](comment-attachments-api.md).
- [ ] Introduire une publication du commentaire avec pièces jointes en une
  opération : implémentation locale et implémentation HTTP, au lieu de créer un
  commentaire API puis d’ajouter uniquement un sidecar IndexedDB.
- [ ] Construire le multipart au clic Publier, conserver le brouillon lors d’un
  échec et gérer les clés d’idempotence/reprises sans doublon.
- [ ] Uniformiser le traitement des erreurs API avant l’intégration distante :
  le chemin actuel peut encore utiliser un fallback local sur certaines erreurs
  hors authentification. Les refus 401/403 conservent déjà le brouillon.
- [ ] Ajouter les métadonnées distantes à `CommentItem` et au mapping des DTO ;
  lire les fichiers autorisés via l’API puis les dessiner sur canvas.
- [ ] Remplacer la suppression IndexedDB par la suppression API pour les
  pièces jointes distantes ; actualiser la galerie après une réponse réussie.
- [ ] Brancher l’activation/capacités autorisées depuis le contexte backend ou
  une réponse de capacités ; ne pas supposer que `enabled: true` active l’upload.
- [ ] Ajouter les tests du vrai transport multipart, de l’idempotence, des
  erreurs partielles serveur et des changements de droits.

### Backend et déploiement

- [ ] Étendre la création de commentaire au multipart tout en conservant le JSON.
- [ ] Valider les fichiers côté serveur, appliquer droits et quotas, enregistrer
  les métadonnées et les objets privés MinIO avec compensation/récupération.
- [ ] Implémenter l’idempotence, la lecture binaire et la suppression autorisées.
- [ ] Valider la politique d’accès des invités avant d’activer les fichiers pour
  `email_required` ; une adresse email déclarée n’authentifie pas son auteur.
- [ ] Appliquer la conservation côté serveur et purger les fichiers orphelins.
- [ ] Publier tous les assets dans une release commune et référencer cette
  release dans l’injection. Vérifier la CSP des vraies pages déployées.
- [ ] Réaliser un test de bout en bout sur une preview Devver injectée via
  jsDelivr, puis sur les navigateurs et appareils mobiles cibles.

### Évolutions distinctes

- [x] Reprise de l’ancrage sur `fix/overlay-anchor-fallback`, après fusion des
  captures : élément réellement cliqué et coordonnées enregistrées si la cible
  est introuvable. Voir [le détail de cette branche](anchor-fallback.md).
- [ ] GitHub : création d’issue côté serveur, références durables aux pièces
  jointes, politique d’accès explicite. La connexion GitHub est une dépendance
  externe encore attendue ; aucune image ne doit être annoncée comme disponible
  dans une issue avant confirmation du backend.
- [x] [Prototype local de replay DOM](dom-replay-prototype.md) sur
  `feat/overlay-dom-replay` : choix avant capture entre contenu sans masquage
  (textes, saisies et zones privées inclus) avec avertissement, ou textes et saisies
  masqués avec exclusion des zones privées ; limites et lecture dans
  l’overlay. Un replay peut maintenant être joint au brouillon ou à un commentaire
  existant, conservé dans IndexedDB et relu depuis le commentaire après rechargement.
  La reprise après un échec local ne republie pas le commentaire. Le transport
  serveur et la lecture dans l’application Devver restent à réaliser. Le flou d’un JPEG ne protège pas
  les données d’un enregistrement DOM.
- [x] Corrections de la review replay : l’échec du replay ne bloque plus les images ;
  les champs sont figés pendant l’envoi puis déverrouillés si rien n’a été publié ;
  la déconnexion ferme les brouillons et invalide les réponses tardives ; les replays
  aux métadonnées incompatibles restent supprimables. Voir les
  [23 vérifications dédiées](../tests/replay-error-recovery.html).

Le stockage local ne migre pas automatiquement vers le serveur. Une éventuelle
reprise des anciennes images nécessitera un parcours explicite d’envoi.

## Validation réalisée

Validation de la branche capture avant fusion : `npm run build` réussi.
Les suites ci-dessous ont aussi été relancées sur la branche d’ancrage ; ses
vérifications supplémentaires sont décrites dans [la note d’ancrage](anchor-fallback.md).

| Suite exécutée dans le navigateur local | Vérifications |
| --- | ---: |
| [Captures et galeries](../tests/comment-screenshots.html) | 92 |
| [Robustesse, CSP, mémoire, gestes, modales et chargement externe](../tests/screenshot-robustness.html) | 18 |
| [Ancrages](../tests/comment-anchors.html) | 11 |
| [Cycle de vie](../tests/overlay-lifecycle.html) | 24 |
| Total | **145** |

La suite de robustesse vérifie notamment `img-src 'none'`, les décodages tardifs,
l’annulation après éviction du cache et l’absence de recalcul lors de la
validation. Un SDK et son moteur servis depuis `localhost` ont capturé le document
hébergé sur `127.0.0.1`. Cela valide le chargement depuis une autre origine en
local, pas une publication réelle sur jsDelivr.

Mesure indicative sur une image de 1 000 × 1 000 pixels avec huit grandes zones :
le travail synchrone au clic de validation est passé d’environ 250 ms à 0–2 ms.
Ce chiffre n’inclut pas toute la durée de l’encodage asynchrone ou d’un futur
upload ; ce n’est pas un engagement de performance sur tous les appareils.

Un essai manuel a également vérifié la sélection, le flou, Annuler/Rétablir et
l’aperçu. Les tests de transport backend, l’envoi GitHub et le replay DOM ne font
pas partie de ces 145 vérifications historiques. La validation actuelle du replay
et de ses pièces jointes est détaillée dans [la note replay](dom-replay-prototype.md).

## Fichiers à reprendre pour l’intégration

- [Types de brouillon et stockage local](../src/services/screenshotService.ts).
- [Publication actuelle et galerie du commentaire](../src/core/DevverOverlay.ts).
- [Transport JSON et mapping actuels](../src/services/commentService.ts).
- [Brouillon de commentaire](../src/ui/commentEditor.ts).
- [Retouches et cache d’annulation](../src/ui/screenshotReview.ts).
- [Aperçus et libération des bitmaps](../src/ui/screenshotPreview.ts).
- [Chargement différé du moteur](../src/capture/capturePage.ts).
- [Build du moteur](../scripts/build-capture.js).
