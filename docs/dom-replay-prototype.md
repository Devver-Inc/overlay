# Prototype de capture et replay du DOM

État au **13 décembre 2026**, branche `feat/overlay-dom-replay`, créée depuis
`dev` (`2780940`). Ce document décrit la capture, la lecture et les pièces jointes locales aux
commentaires, et distingue leur futur transport backend.

Référence : [cadrer le replay pour un retour utilisateur](https://github.com/orgs/Devver-Inc/projects/9?pane=issue&itemId=321321890).
Le but est de comparer l’utilité d’une séquence avec celle d’une capture d’écran
avant de décider de poursuivre l’intégration.

## Parcours disponible

1. Activer explicitement la fonctionnalité, puis ouvrir « Enregistrer une interaction ».
2. Choisir le masquage avant chaque capture. **Aucun masquage par défaut** :
   textes, valeurs des champs (y compris les mots de passe) et contenu des zones
   privées sont enregistrés. L’avertissement le précise avant de démarrer.
   Cocher « Masquer les textes et les saisies » pour masquer textes et champs et
   exclure les régions signalées comme privées.
3. Démarrer l’enregistrement ; la page reste interactive et un indicateur affiche
   le temps écoulé et l’action Arrêter. Les interactions de commentaire sont
   désactivées pendant la capture.
4. Reproduire une interaction sur la page, y compris ses routes SPA.
5. Arrêter, puis relire la séquence dans l’overlay de cette page : lecture/pause,
   déplacement dans la timeline et vitesses 0,5×, 1× et 2×.
6. Fermer puis rouvrir la lecture, supprimer le replay ou le remplacer par une
   nouvelle capture. « Nouvel enregistrement » redemande le choix ; fermer ou
   revenir au replay conserve la capture précédente. Un démarrage qui échoue
   conserve aussi le précédent replay validé.
7. Cliquer sur « Joindre à un commentaire », puis sélectionner l’élément à annoter
   et écrire le commentaire. Depuis un éditeur ouvert, « Joindre le replay enregistré »
   permet aussi de sélectionner la capture disponible.
8. Cliquer sur Publier : le commentaire est créé et son replay est conservé dans
   IndexedDB. Ouvrir ensuite le commentaire, puis « Lire le replay ». La lecture
   reste disponible après rechargement sur la même origine et dans le même contexte.

Un commentaire peut réunir sa galerie d’images et un replay DOM. Le replay peut
être retiré du brouillon ou supprimé depuis le commentaire. Un replay disponible
peut également être joint à un commentaire existant, sans republier son texte.
L’enregistrement peut être lancé depuis l’éditeur : celui-ci est masqué et
suspendu pendant la capture, puis restauré avec son texte et ses images. Si la
capture traverse des routes SPA, le commentaire conserve la page où sa cible
avait été choisie.

L’upload et le partage entre utilisateurs ne sont pas implémentés. Les captures
JPEG existantes conservent leur propre stockage indépendant.

Les textes visibles permettent d’identifier les boutons, messages et changements
de contenu. Le masquage optionnel rend ces textes illisibles, mais conserve les
changements de disposition, les interactions et le défilement. Les identifiants de
la page ne sont pas modifiés. Le choix n’est pas mémorisé pour la capture suivante.

## Démo et API

Après `npm run build`, servir la racine du dépôt :

```bash
python3 -m http.server 4187 --bind 127.0.0.1
```

Ouvrir [la démo](http://127.0.0.1:4187/example-replay.html). Le scénario permet
d’ouvrir des options, de choisir une livraison, de changer de route et d’afficher
une erreur après défilement. Les données de démonstration sont fictives.

```javascript
DevverOverlay.configureReplay({ enabled: true });
await DevverOverlay.startReplayRecording();
// Ouvre le choix et l’avertissement ; ne démarre pas encore d’observateurs.
// L’utilisateur clique Enregistrer, reproduit une interaction, puis :
await DevverOverlay.stopReplayRecording(); // ouvre la lecture
DevverOverlay.showReplay();
const draft = DevverOverlay.getReplayDraft();
// draft?.blob : application/gzip, enveloppe devver-dom-replay/v1
// draft?.privacy : "unmasked-v1" ou "strict-v1"
DevverOverlay.discardReplay();
```

`configureReplay` accepte aussi `recorderUrl`, `playerUrl`, `blockSelector`,
`maxDurationMs` et `maxBytes`. Les deux plafonds peuvent être réduits, jamais relevés.
`blockSelector` ajoute des zones privées sans demander de modifier le HTML de
l’application. Il ne s’applique que lorsque le masquage est choisi ; sans masquage,
ces régions sont enregistrées. Le sélecteur est validé avant application de la configuration.

Une intégration qui fournit son propre écran de choix peut démarrer directement
avec `await DevverOverlay.startReplayRecording({ maskTexts: false })` (textes et
saisies non masqués, zones privées incluses) ou `{ maskTexts: true }` (textes et
saisies masqués, régions privées exclues). L’appelant doit alors présenter
le choix et l’avertissement avant cet appel. Une option absente ouvre l’interface
Devver ; une option fournie sans booléen valide est refusée. Le choix est figé au
démarrage, avant le chargement asynchrone du moteur.

`getReplayDraft()` retourne une copie des métadonnées et le Blob immuable, seulement
quand la capture est finalisée. Il ne contient pas de référence au DOM vivant.
Le prototype est désactivé par défaut ; `window.__DEVVER__` ne l’active pas encore.

## Distribution

Le backend garde une seule balise externe pour `devver-overlay.iife.js`.

| Asset | Chargement |
| --- | --- |
| `devver-overlay.iife.js` | Interface et orchestration ; aucun moteur rrweb embarqué. |
| `devver-recorder.iife.js` | Au premier démarrage explicite ; `@rrweb/record` 2.4.0. |
| `devver-player.iife.js` | Dans la fenêtre de lecture, à son ouverture ; `@rrweb/replay` 2.4.0. |
| `devver-replay.LICENSE.txt` | Notices MIT des dépendances distribuées. |

`npm run build` compile les moteurs dans `dist/` puis les copie dans `public/`.
Le moteur de capture JPEG reste indépendant. Les notices rrweb, mitt, XState et
base64-arraybuffer sont assemblées par le build ; la licence rrweb officielle est
conservée dans [licenses/rrweb-MIT.txt](../licenses/rrweb-MIT.txt).

Les URL des moteurs sont résolues à côté du SDK, avec sa query string et son nonce.
Une intégration module/inline peut fournir les deux URL. Le chargeur partage sa
promesse et autorise une nouvelle tentative après échec. Le protocole est vérifié,
ainsi que la version du moteur de capture ; le lecteur vérifie schéma, version et
mode de confidentialité. Le protocole SDK/moteurs est **3** : les anciens recorders qui
masquent toujours les saisies sont refusés pour éviter un choix silencieusement ignoré.
Une release de production devra publier tous les assets sous la même référence
Git immuable. Le chargement sur une vraie preview jsDelivr reste à valider.

Tailles indicatives après build : environ 35,6 Ko gzip pour le SDK, 29,4 Ko pour
le recorder chargé à la demande et 74,6 Ko pour le player chargé à la lecture.

## Données conservées et confidentialité

Le choix s’applique à tout le contenu textuel de la capture :

| Choix avant capture | Textes et attributs descriptifs | Valeurs des champs et contenus éditables | Régions privées |
| --- | --- | --- | --- |
| Masquage décoché (défaut) | Conservés | Conservées, y compris les mots de passe et les changements de saisie | Enregistrées |
| Masquage coché | Masqués | Masquées dès la sérialisation | Exclues |

Sans masquage, `data-devver-private`, `blockSelector` et les classes natives
`rr-mask`, `rr-block` et `rr-ignore` ne provoquent aucun masquage ni exclusion.
Les valeurs initiales et leurs mutations restent lisibles dans le fichier et
à la lecture. Un champ HTML de type `password` conserve son type : le navigateur
l’affiche naturellement avec des points, mais sa valeur est bien conservée dans
le fichier sans remplacement par Devver.

L’avertissement avant capture indique explicitement que les textes, saisies,
mots de passe et zones privées seront enregistrés quand le masquage est décoché.
Il disparaît quand le masquage est coché et réapparaît si on le désactive.

L’adaptateur conserve dans les deux modes les limites techniques du lecteur :

- IDs et classes CSS deviennent des identifiants opaques propres à la capture,
  avec réécriture des sélecteurs correspondants ;
- attributs de données, attributs d’URL, handlers et propriétés exécutables sont
  retirés ; le CSS est analysé et limité aux règles/valeurs autorisées ;
- les métadonnées utilisent `about:blank`, et les routes SPA des marqueurs numérotés,
  sans chemin, query string ou fragment d’origine ;
- l’interface Devver et ses descendants Shadow DOM sont exclus, avec filtrage
  des références aux parents/frères exclus pour garder un flux rejouable ;
- aucun plugin de console, réseau, stockage, canvas ou iframe n’est activé.

Les nouvelles captures conservent `privacy: "unmasked-v1"` ou `privacy: "strict-v1"` ;
le brouillon expose la même métadonnée. Le lecteur utilise le mode **du fichier**,
pas le dernier choix de l’interface : il ne remasque ni les textes ni les champs
à la lecture d’un fichier `unmasked-v1` et ne peut pas retrouver les contenus
originaux d’un replay masqué.

Les anciens fichiers `strict-v1` et `visible-text-v1` restent acceptés sans migration.
Le second désigne uniquement l’ancien fonctionnement (textes visibles, champs
masqués) et n’est plus produit par le recorder. Les données déjà masquées ou
exclues dans ces anciens fichiers ne peuvent pas être récupérées. Un mode inconnu
ou absent est rejeté. Le futur contrat backend devra conserver ce mode, valider
sa valeur et annoncer la présence de données non masquées aux destinataires.

Les événements rrweb ne sont pas conservés bruts. La copie interne du dernier
snapshot est vidée après encodage, et le miroir natif des nœuds est réinitialisé
à l’arrêt. Les octets temporaires et tables d’identifiants sont libérés à la
finalisation ou à l’annulation.

## Pièces jointes locales et reprise

Le brouillon non publié reste en mémoire. Le replay choisi est copié dans le
brouillon du commentaire ; le remplacer ou le retirer demande une action explicite.
La fermeture de cet éditeur libère ses références, sans supprimer l’enregistrement
encore disponible dans le gestionnaire. Après publication et stockage réussis,
le brouillon d’enregistrement consommé est libéré.

[ReplayStore](../src/replay/store.ts) conserve un `ReplayDraft` (Blob et métadonnées)
dans IndexedDB `devver-overlay-replays`, version 1, object store `replays`. La clé
est `[scope, commentId]`, où `scope` représente `[mode, baseUrl, projectId, repo, branch]`.
La même clé de commentaire dans un autre contexte ne donne pas accès à ce fichier.
Le navigateur fournit également la séparation par origine. Aucun fichier n’est
enregistré pendant la sélection ou la vérification d’un brouillon.

Le détail du commentaire charge uniquement la pièce jointe correspondante. Le
moteur de lecture n’est monté qu’au clic « Lire le replay » ; aucune nouvelle capture
n’est démarrée. Le lecteur du commentaire ne remplace pas le brouillon de capture
courant. Sa fermeture détruit l’iframe et restaure le focus sur le bouton d’origine.
La suppression retire le fichier local sans supprimer le commentaire ni ses images.

Les limites du fichier restent 5 Mio gzip et 10 Mio décompressés. Aucune expiration
ni éviction automatique supplémentaire n’est appliquée aux replays joints. Ils
restent soumis au quota et à l’effacement du stockage par le navigateur.

- Un refus de création du commentaire conserve le texte modifiable et le replay
  dans le brouillon ; aucun fichier orphelin n’est persisté.
- Pendant l’envoi, le texte, l’email invité et l’auteur sont verrouillés. Un refus
  sans création les rend à nouveau modifiables. Une publication partielle affiche
  les valeurs réellement envoyées et les garde en lecture seule pendant la reprise.
- Si le commentaire est créé mais que le stockage du replay échoue, l’éditeur
  tente aussi d’enregistrer la galerie d’images, indépendamment du replay. Le
  message distingue les images enregistrées de celles qui ont également échoué.
  « Réessayer l’ajout » écrit les pièces jointes sous le même ID ; aucun second
  POST de commentaire n’est envoyé. Fermer à ce stade conserve les images dont
  l’écriture a réussi ; le replay non enregistré reste disponible pour être joint
  depuis le détail du commentaire tant que la page n’est pas rechargée. Les pièces
  jointes dont les écritures ont toutes échoué restent uniquement dans le brouillon.
- Une erreur de stockage du commentaire local remonte maintenant à l’éditeur :
  aucune publication réussie n’est affichée si le commentaire n’a pas été conservé.
- Un fichier corrompu échoue dans le lecteur borné ; une suppression échouée garde
  la pièce jointe disponible et permet de réessayer. Des métadonnées invalides ou
  incompatibles affichent un état explicite avec « Supprimer le replay », sans
  tenter de lecture. La suppression utilise la clé du commentaire et du contexte,
  sans exiger de décoder ni de valider le fichier. Après suppression, un autre replay
  peut être joint au commentaire existant.
- La déconnexion ferme l’éditeur et le lecteur et libère les copies du replay
  détenues par le brouillon et le contrôleur. Une réponse de publication commencée
  avant la déconnexion ne restaure pas l’interface et ne démarre pas la persistance
  des pièces jointes. Cela n’annule pas une création déjà reçue par le serveur ni
  ne supprime les fichiers déjà enregistrés.

Aucun champ ni octet de replay n’est ajouté au JSON de l’API de commentaires.
Le futur adaptateur devra remplacer le sidecar local par une publication des
pièces jointes au clic Publier et une lecture distante, en conservant le schéma,
le moteur et le mode de masquage de chaque fichier. L’ajout local à un commentaire
existant ne constitue pas un endpoint backend. Le contrat image HTTP v1 ne prend
pas encore en charge le type `dom_replay`.

## Isolation du lecteur

La fenêtre technique contient uniquement le code compilé de Devver/rrweb. Elle
partage l’origine de la page et autorise les scripts nécessaires au lecteur ;
elle n’est pas une frontière d’isolation d’origine pour ce code de confiance.

Le DOM enregistré est reconstruit **uniquement dans une iframe interne** avec
exactement `sandbox="allow-same-origin"`, sans `allow-scripts`. Les options de
reconstruction non protégée et de replay canvas restent désactivées. Le contenu
est à nouveau filtré avant reconstruction, selon le mode du fichier. Le filtrage
ne remasque pas les champs d’un fichier `unmasked-v1`. Le choix de masquage ne
change ni la liste autorisée des attributs/CSS ni les protections d’exécution et de réseau.

Une CSP restrictive est appliquée à la fenêtre technique et réintroduite en tête
de chaque snapshot reconstruit : scripts du contenu, formulaires, connexions,
images, polices, médias et documents imbriqués sont bloqués. Les interactions avec
le contenu rejoué sont désactivées. Les contrôles utilisent un MessageChannel
associé à la fenêtre attendue ; fermeture et destruction ferment aussi le canal.

Le lecteur ne relance pas le JavaScript ni les actions backend de l’application.
Sa fermeture ne modifie pas le DOM métier de la page testée.

## Limites appliquées

| Élément | Limite |
| --- | --- |
| Durée | 60 secondes ; minimum configurable de 100 ms pour les essais. |
| Enregistrements | Un seul actif ; un replay disponible en mémoire ; un replay joint par commentaire. |
| Octets sérialisés | 10 Mio maximum, enveloppe comprise ; ce n’est pas un plafond de mémoire totale du navigateur. |
| Fichier gzip | 5 Mio maximum ; lecture décompressée bornée à 10 Mio avant JSON.parse. |
| Événements | 20 000 maximum ; conservation d’un préfixe complet, sans supprimer le snapshot initial. |
| Structure | 20 000 nœuds par snapshot/lot, profondeur 128 ; tables d’identifiants bornées. |
| Échantillonnage | Pointeur et défilement : 100 ms ; dernière valeur de saisie par séquence. |
| Chargement du moteur | Délai de 10 secondes ; annuler une attente empêche toute capture tardive. |
| Conservation | Brouillon en mémoire ; pièces jointes publiées dans IndexedDB jusqu’à suppression ou effacement du navigateur. |

Masquer la page finalise le préfixe enregistré ; quitter/recharger la page annule
la capture active. Les navigations internes au même document continuent la capture.
Un changement de projet ou une déconnexion annule l’opération et libère les brouillons
en mémoire. Les pièces jointes enregistrées restent dans leur contexte IndexedDB ;
elles ne sont pas transférées dans celui du nouveau projet.

Un snapshot initial trop gros est refusé. Atteindre une limite pendant la capture
arrête proprement l’enregistrement. La lecture exige les API modernes de
compression et de styles constructibles ; les navigateurs non compatibles
reçoivent une erreur sans démarrage d’observateurs.

## Limites de fidélité et suite

La fidélité du prototype couvre HTML et un sous-ensemble CSS. Les ressources
externes, iframes, médias, canvas/WebGL et références SVG externes sont remplacés
ou exclus. Les chemins SVG, règles CSS complexes et modifications CSSOM ne sont
pas reproduits. Les racines Shadow DOM fermées ne sont pas accessibles au SDK.

La suite, après comparaison avec une capture d’écran :

- [ ] Décider si le gain sur quelques problèmes réels justifie de poursuivre.
- [x] Joindre un replay au brouillon/commentaire, le conserver localement, le relire
  après rechargement et préserver le brouillon en cas d’échec.
- [ ] Étendre le contrat de pièces jointes au `kind: "dom_replay"` versionné ;
  le contrat JPEG v1 actuel n’accepte pas ce fichier.
- [ ] Envoyer uniquement au clic Publier, avec idempotence et validation serveur
  bornant aussi la décompression et la structure des événements.
- [ ] Décider des accès membres/invités, quotas et conservation serveur ;
  30 jours était une proposition de cadrage, pas une rétention implémentée ici.
- [ ] Ajouter l’adaptateur de lecture dans l’application Devver et les capacités injectées.
- [ ] Valider CSP, assets, navigateurs et coût CPU/mémoire sur de vraies previews.

Les types `ReplayDraft`/`ReplayDocument` séparent déjà le fichier et sa version du
DOM vivant ; aucun transport backend n’est simulé comme une publication réussie.

## Validation

| Suite navigateur | Vérifications |
| --- | ---: |
| [Parcours, confidentialité, limites et cycle de vie](../tests/dom-replay.html) | 36 |
| [Choix de masquage, saisies, zones privées et fidélité](../tests/dom-replay-texts.html) | 33 |
| [Lecteur hostile, schémas et décompression](../tests/dom-replay-security.html) | 19 |
| [Pièces jointes DOM, persistance, images et reprise](../tests/comment-replays.html) | 34 |
| [Régressions de stockage, déconnexion, texte et métadonnées](../tests/replay-error-recovery.html) | 23 |
| [Élément cliqué et repli](../tests/anchor-fallback.html) | 21 |
| [Ancrages et routes](../tests/comment-anchors.html) | 11 |
| [Cycle de vie de l’overlay](../tests/overlay-lifecycle.html) | 24 |
| [Captures et galeries](../tests/comment-screenshots.html) | 92 |
| [Robustesse des captures](../tests/screenshot-robustness.html) | 18 |
| Total | **311** |

Les vérifications sont exécutées avec les bundles construits, dans le navigateur
local. Elles comprennent une CSP par nonce, le chargement du SDK depuis une autre
origine locale, un contrôle du DOM reconstruit et une tentative réseau effectivement
bloquée après reconstruction.

Le build TypeScript/Vite est réussi. `npm audit` et `npm audit --omit=dev` ne
signalent aucune vulnérabilité après mise à jour compatible de Vite, Rollup et
Picomatch dans les plages déjà déclarées. Les bundles publics correspondent à
ceux de `dist/` et les licences sont construites avec les moteurs.

Un essai manuel a également vérifié le parcours de la démo, la navigation SPA,
la lecture, la timeline et les deux choix de masquage. L’équipe doit encore comparer
l’utilité avec une image sur quelques problèmes réels avant de décider de poursuivre.

Sources techniques : [guide des modules rrweb](https://github.com/rrweb-io/rrweb/blob/main/guide.md),
[sandbox rrweb](https://github.com/rrweb-io/rrweb/blob/main/docs/sandbox.md).
