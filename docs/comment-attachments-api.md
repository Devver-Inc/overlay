# Contrat proposé : créer un commentaire avec des images

**Statut : proposition v1 à valider avec le backend, non implémentée.**
Rédigée le 2 décembre 2026 pour `feat/overlay-comment-screenshots`.
Consulter l’[état réel de la branche](comment-attachments-status.md) pour ne pas
confondre ces exemples avec le transport disponible aujourd’hui.

## Décisions de parcours

- Les images restent dans le brouillon pendant capture/import, floutage et
  vérification. **L’envoi au backend intervient au clic Publier.**
- Une requête de création porte le texte, la position et tous les JPEG validés.
- Un succès signifie que le commentaire et l’ensemble des pièces jointes sont
  disponibles. Aucun succès partiel « commentaire créé, images manquantes ».
- Une reprise après une erreur ou une réponse perdue ne crée pas un deuxième
  commentaire : elle réutilise la même clé d’idempotence.
- La v1 permet de lire/supprimer les images publiées, mais pas d’en ajouter à un
  commentaire existant. Le replay DOM est une évolution séparée.

Ces décisions sont retenues pour le parcours. Les noms de champs, routes
additionnelles et codes d’erreur ci-dessous sont la proposition de contrat HTTP.

## Existant à préserver

Base d’API configurée par l’overlay, par exemple `https://app.devver.app/api/v1`.
Les chemins ci-dessous sont relatifs à cette base.

| Route actuelle | Comportement existant |
| --- | --- |
| `POST /projects/:projectId/comments` | JSON : `content`, `guestEmail?`, `repo?`, `branch?`, `position?`. |
| `GET /projects/:projectId/comments` | Liste paginée, filtres `repo` et `branch` notamment. |

La position garde le DTO existant : `pageUrl`, `anchor`, `normX`, `normY`,
`anchorOffsetX`, `anchorOffsetY`. L’ancre est une chaîne opaque pour le serveur ;
préserver sa valeur et la route complète, y compris le fragment `#`.

Le backend actuel n’accepte pas encore les pièces jointes. `GetCommentDto` ne
contient pas `attachments`, et le mapper du SDK ne sait pas les restituer.

## Création multipart proposée

```http
POST /projects/:projectId/comments
Authorization: Bearer <token autorisé, selon la politique du projet>
Idempotency-Key: <UUID de la publication>
Content-Type: multipart/form-data; boundary=<générée par le navigateur>
```

Deux noms de parties, sans dépendance au nom de fichier :

| Partie | Type | Cardinalité | Contenu |
| --- | --- | --- | --- |
| `payload` | Champ texte UTF-8 contenant du JSON | Exactement 1 | Métadonnées de la publication et manifeste des images. |
| `files` | Fichier binaire `image/jpeg` | 1 à 10, champ répété | Dans l’ordre référencé par `fileIndex`. |

Exemple de `payload` :

```json
{
  "schemaVersion": 1,
  "content": "Le bouton de validation est décalé.",
  "repo": "frontend-app",
  "branch": "dev",
  "position": {
    "pageUrl": "https://preview.devver.app/frontend-app/dev/#/checkout",
    "anchor": "[data-devver-anchor=\"checkout-submit\"]",
    "normX": 0.42,
    "normY": 0.75,
    "anchorOffsetX": 0.5,
    "anchorOffsetY": 0.5
  },
  "attachments": [
    {
      "clientId": "f416116c-65ad-4b56-a84a-d7ed864eb388",
      "kind": "image",
      "fileIndex": 0,
      "width": 1200,
      "height": 800
    }
  ]
}
```

- `clientId` reprend l’identifiant stable du brouillon (`ScreenshotAttachment.id`).
  Il corrèle réponse et miniature ; ce n’est ni une autorisation ni un ID serveur.
  Les valeurs doivent être non vides, uniques dans le lot et limitées à 128
  caractères. Une version de manifeste inconnue est refusée.
- `fileIndex` est un entier de `0` à `files.length - 1`. Chaque index apparaît une
  seule fois ; le nombre de fichiers doit correspondre au manifeste. L’ordre du
  tableau `attachments` est l’ordre de la galerie à conserver.
- Le serveur vérifie les dimensions réelles et la cohérence du manifeste. Il
  calcule lui-même taille, type, auteur, organisation et identifiants persistants.
- `guestEmail` conserve sa signification dans le DTO existant, mais l’accès des
  invités aux fichiers nécessite la décision de politique décrite plus bas.
- En v1, seul `kind: "image"` est accepté. Le JSON d’un replay n’est pas un JPEG
  et ne doit pas être accepté en le renommant ou en changeant son MIME déclaré.

Sans pièce jointe, conserver le POST JSON existant. Le futur SDK fournit aussi
`Idempotency-Key` pour ce cas ; les anciens clients JSON restent acceptés sans
cette nouvelle obligation. Le multipart exige la clé et le manifeste versionné.

Assemblage futur côté SDK, non disponible dans le code actuel :

```js
// requestKey est créé une seule fois pour ce contenu et conservé pour les reprises.
// drafts ne contient que les images validées, déjà encodées en JPEG.
const payload = {
  ...commentPayload,
  schemaVersion: 1,
  attachments: drafts.map((draft, fileIndex) => ({
    clientId: draft.id,
    kind: "image",
    fileIndex,
    width: draft.width,
    height: draft.height
  }))
};
const body = new FormData();
body.append("payload", JSON.stringify(payload));
for (const draft of drafts) {
  body.append("files", draft.blob, `${draft.id}.jpg`);
}
const response = await fetch(
  `${apiBaseUrl}/projects/${encodeURIComponent(projectId)}/comments`,
  {
    method: "POST",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Idempotency-Key": requestKey
    },
    body,
    signal
  }
);
// Ne pas définir Content-Type à la main : FormData fournit la boundary.
// Ne fermer le brouillon qu’après un succès validé et sa réponse exploitable.
```

## Réponse de création

`201 Created`, forme actuelle de `GetCommentDto` enrichie avec `attachments` :

```json
{
  "id": "607f1f77bcf86cd799439011",
  "author": {
    "id": "user-123",
    "name": "Marie",
    "email": "marie@example.test",
    "avatarUrl": null
  },
  "repo": "frontend-app",
  "branch": "dev",
  "content": "Le bouton de validation est décalé.",
  "position": {
    "pageUrl": "https://preview.devver.app/frontend-app/dev/#/checkout",
    "anchor": "[data-devver-anchor=\"checkout-submit\"]",
    "normX": 0.42,
    "normY": 0.75,
    "anchorOffsetX": 0.5,
    "anchorOffsetY": 0.5
  },
  "createdAt": "2026-12-02T10:00:00.000Z",
  "attachments": [
    {
      "id": "707f1f77bcf86cd799439011",
      "clientId": "f416116c-65ad-4b56-a84a-d7ed864eb388",
      "kind": "image",
      "mimeType": "image/jpeg",
      "size": 184320,
      "width": 1200,
      "height": 800,
      "createdAt": "2026-12-02T10:00:00.000Z",
      "expiresAt": "2027-01-01T10:00:00.000Z",
      "contentPath": "/projects/507f1f77bcf86cd799439011/comments/607f1f77bcf86cd799439011/attachments/707f1f77bcf86cd799439011/content"
    }
  ]
}
```

`contentPath` est relatif à la base API et construit par le serveur. Il ne contient
ni clé MinIO, ni URL publique de bucket, ni URL signée utilisée comme identifiant.
La réponse confirme uniquement des images enregistrées et accessibles selon les
droits applicables. Il n’est pas nécessaire d’exposer `pending/error` pour chaque
image dans ce flux synchrone ; l’attente et l’erreur portent sur la publication.

Le GET paginé existant garde `{ data: [...], meta: {...} }` et ajoute les mêmes
métadonnées aux commentaires. Normaliser une ancienne réponse sans `attachments`
en `[]`. Le GET retourne les images encore disponibles et autorisées ; les
fichiers supprimés/expirés ne sont pas réintroduits dans la galerie.

## Limites proposées côté serveur

| Contrôle | Proposition v1 |
| --- | --- |
| Fichiers par publication | 10 maximum. |
| Type binaire accepté | JPEG réel uniquement, indépendamment de l’extension et du MIME déclarés. |
| Taille par image | 2 097 152 octets maximum (2 Mio). |
| Total des fichiers | 20 971 520 octets maximum (20 Mio). |
| Dimensions | Chaque dimension entre 1 et 1 600 pixels ; comparaison avec le manifeste. |
| Champ `payload` | 65 536 octets UTF-8 maximum ; schéma connu, DTO et manifeste validés. |
| Corps multipart au proxy et au parseur | 21 Mio maximum, enveloppe multipart comprise ; les plafonds binaires restent contrôlés séparément. |
| Conservation des images | Proposition : 30 jours à partir de la publication, appliqués côté serveur. |

La limite d’import locale de 10 Mio/40 MP ne s’applique pas au fichier reçu : le
SDK envoie le JPEG final réduit, pas le fichier PNG/JPEG/WebP original.

Décoder avec des limites de ressources et produire une sortie raster assainie
sans métadonnées personnelles. Refuser les fichiers malformés et les dimensions
mensongères ; ne pas se fier uniquement au nom ou à `Content-Type`. Le serveur ne
peut pas déduire qu’un client a flouté toutes ses données sensibles.

Les quotas cumulés par projet/organisation et les limites de fréquence sont à
fixer côté backend. Ne pas réutiliser les plafonds globaux IndexedDB comme quota
global du service partagé.

## Cohérence MinIO/MongoDB et idempotence

Le contrat exige une création cohérente visible par le client. MinIO et MongoDB
ne constituent pas une transaction distribuée : prévoir une opération durable
et des compensations, pas uniquement un `try/catch` autour de deux écritures.

1. Vérifier les droits sur le projet et les fichiers avant toute écriture MinIO.
   Réserver la clé d’idempotence avec une contrainte unique et empêcher deux
   traitements concurrents de la même publication.
2. Valider le corps borné et calculer une empreinte du contenu logique : JSON
   canonique, ordre du manifeste et octets des fichiers. Les boundaries multipart
   et noms de fichiers ne changent pas cette identité.
3. Enregistrer les images sous des clés privées générées par le serveur, avec
   des IDs de commentaire/pièces jointes préalloués. Aucun chemin `public/` utilisé
   pour les avatars/logos ne doit être repris pour ces fichiers.
4. Enregistrer le commentaire, les métadonnées et le succès de l’opération dans
   une transaction MongoDB ; n’exposer le commentaire dans la liste qu’une fois
   l’ensemble validé. Répondre ensuite `201`.
5. Si l’opération échoue avant ce succès, compenser les objets écrits. Prévoir
   une récupération des opérations interrompues et un nettoyage des orphelins.
   Si l’issue du commit MongoDB est incertaine, vérifier l’opération avant de
   supprimer les objets : ne pas effacer les fichiers d’un commentaire validé.

Règles de reprise :

- Clé UUID conservée avec la publication et corrélée au projet/organisation et
  au principal authentifié lorsqu’il existe ; ce n’est pas un jeton d’accès.
  Refaire les contrôles d’autorisation avant de restituer un résultat existant.
- Même clé et même contenu après succès : retourner le même commentaire, sans
  recréer de commentaire ou de fichier. Restituer ses métadonnées courantes ; une
  suppression/expiration ultérieure ne doit jamais recréer les images.
- Même clé et contenu différent : `409 IDEMPOTENCY_CONFLICT`.
- Opération encore en cours : `409 IDEMPOTENCY_IN_PROGRESS`, avec `Retry-After`.
- Échec transitoire avant succès : reprise de la même opération avec la même clé.
  Une réservation interrompue ne doit pas bloquer indéfiniment la publication.
- Conserver la correspondance d’une création réussie pendant la durée de vie du
  commentaire pour garantir la déduplication des reprises tardives.

Côté SDK, changer la clé après une modification du contenu, de la position ou
des pièces jointes. Conserver texte, JPEG validés et clé après une erreur ; garder
un instantané immuable du contenu pendant l’envoi. Un abandon de `fetch` ne
garantit pas que le serveur a abandonné : une réponse perdue se traite avec la
même clé. Aucun fallback local silencieux en cas d’échec de publication distante.

Le backend possède déjà `MinioService` et `FileUploadService.uploadFilesWithCleanup`.
Ce dernier est une base de compensation ; il ne fournit pas à lui seul les
garanties de concurrence, d’idempotence et de récupération ci-dessus.

## Lecture et suppression proposées

| Route | Réponse | Règle |
| --- | --- | --- |
| `GET /projects/:projectId/comments/:commentId/attachments/:attachmentId/content` | Octets JPEG, `Content-Type: image/jpeg` | Vérifier les relations projet/commentaire/fichier et le droit de lecture à chaque appel. |
| `DELETE /projects/:projectId/comments/:commentId/attachments/:attachmentId` | `204 No Content` | Supprimer uniquement cette pièce jointe ; conserver le commentaire et les autres images. |

L’overlay lit le contenu via `fetch` autorisé, obtient un Blob puis utilise le
même décodage/canvas que les aperçus locaux. Cela évite de dépendre d’un `<img>`
pointant vers MinIO ou une URL signée et d’élargir `img-src` pour les aperçus.
`connect-src` doit autoriser l’API ; fournir les en-têtes CORS correspondants.

Lecture avec cache privé/non stockable et `X-Content-Type-Options: nosniff`.
Un fichier expiré, supprimé ou hors du projet demandé ne doit pas être servi
(`404`). La suppression répétée est idempotente (`204`) après contrôle du projet,
du commentaire et des permissions. Une suppression/expiration est appliquée aux
objets et aux métadonnées, avec reprise serveur si le stockage est indisponible.

Un éventuel lien GitHub pointe vers une vue Devver durable qui applique les
droits. Une URL signée expirante n’est pas le lien durable de l’issue. Aucun
partage public implicite n’est autorisé par ce contrat.

## Authentification et décisions d’accès à valider

- `team_only` : jeton Logto valide et droits du projet, comme pour les commentaires.
- Le projet/organisation et l’auteur sont résolus côté serveur. `projectId`,
  `repo`, `branch`, une adresse email ou une clé d’idempotence ne prouvent pas
  à eux seuls un droit d’accès.
- `email_required` autorise actuellement une création invitée et la lecture
  publique des commentaires dans `ProjectDomain`. Cette règle ne doit pas rendre
  les images ou futurs replays publics par accident. **La politique des fichiers
  invités reste à valider avant activation.**
- Proposition de lancement : activer les fichiers pour les membres autorisés du
  projet ; garder les commentaires invités JSON existants. Si un accès invité aux
  fichiers est retenu, définir ses autorisations de création, lecture, suppression
  et sa corrélation d’idempotence sans prendre `guestEmail` pour une identité.
- Communiquer les capacités effectives au SDK pour afficher les actions
  autorisées. Le format de ces capacités et leur branchement dans le contexte
  injecté restent à définir/implémenter ; les exemples actuels `__DEVVER__` ne les
  prennent pas encore en charge.

## Erreurs et compatibilité

Codes proposés pour le nouveau transport ; conserver les statuts 401/403 et
l’ancienne erreur `COMMENT_ACCESS_DENIED` pour les clients existants.

| HTTP | Code proposé | Effet attendu dans le SDK |
| --- | --- | --- |
| 400 | `INVALID_ATTACHMENT_MANIFEST`, `ATTACHMENT_METADATA_MISMATCH`, `IDEMPOTENCY_KEY_REQUIRED` | Conserver le brouillon, signaler la validation à corriger. |
| 401 | `AUTH_REQUIRED` | Reconnexion, brouillon conservé. |
| 403 | `COMMENT_ACCESS_DENIED`, `ATTACHMENT_ACCESS_DENIED` | Afficher le refus sans nouvelle tentative automatique. |
| 404 | `ATTACHMENT_NOT_FOUND` | Image indisponible, aucune lecture d’un autre projet. |
| 409 | `IDEMPOTENCY_CONFLICT` | Ne pas écraser le résultat précédent ni renouveler la clé automatiquement. |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | Attendre `Retry-After`, reprise bornée avec la même clé. |
| 413 | `ATTACHMENT_TOO_LARGE`, `ATTACHMENT_BATCH_TOO_LARGE` | Conserver les fichiers, demander de réduire le lot. |
| 415 | `ATTACHMENT_TYPE_UNSUPPORTED` | Refuser le format ; aucun SVG/replay déguisé en image. |
| 429 | `RATE_LIMITED` | Respecter `Retry-After`, aucun doublon. |
| 503 | `ATTACHMENT_STORAGE_UNAVAILABLE` | Reprise possible avec la même clé. |
| 500 | `COMMENT_PUBLICATION_FAILED` | Conserver le brouillon, aucune réussite affichée. |

Les nouvelles erreurs doivent exposer un code stable et un message exploitable,
avec les `clientId` concernés si nécessaire ; le format exact de l’enveloppe
d’erreur reste à aligner sur celui du backend. Configurer CORS pour
`Authorization`, `Idempotency-Key` et `Content-Type`, les méthodes et les origines
de preview autorisées. Exposer `Retry-After` pour qu’il soit lisible par le SDK.

## Conditions de validation du contrat

- [ ] Noms multipart, forme de réponse et codes d’erreur acceptés par les deux côtés.
- [ ] Politique invités, suppression et quotas cumulés décidée explicitement.
- [ ] Création sans fichier : ancien JSON toujours accepté, `attachments` normalisé.
- [ ] Création avec 1 puis 10 JPEG : ordre, dimensions, IDs et accès conservés au rechargement.
- [ ] Aucun upload avant Publier ; annuler une vérification ne touche pas le serveur.
- [ ] Fichier invalide, dépassement et refus d’accès : aucun commentaire partiel visible.
- [ ] Échec MinIO, échec MongoDB et interruption : compensation et récupération vérifiées.
- [ ] Réponse perdue, double clic et requêtes concurrentes : un seul commentaire.
- [ ] Même clé/contenu différent : conflit ; reprise après suppression : aucun fichier recréé.
- [ ] Lecture/suppression interprojets refusées ; expiration serveur et lecture CSP testées.
- [ ] Test sur une vraie preview Devver injectée via une release jsDelivr commune.

Le replay ajoutera un format versionné et des limites propres après son prototype.
Il pourra utiliser la même publication au clic Publier et le même stockage de
pièces jointes, mais il n’est pas accepté par cette v1 image.


## Replay DOM : état local de la branche

Le [prototype DOM](dom-replay-prototype.md) permet désormais de joindre un fichier
versionné à un commentaire et de le lire depuis ce commentaire, via un sidecar
IndexedDB séparé des JPEG. Cela ne modifie aucun endpoint, manifeste ou format JSON
de la v1 ci-dessus. L’ajout à un commentaire existant est uniquement local.

L’extension backend devra définir `kind: "dom_replay"`, le MIME `application/gzip`,
le schéma `devver-dom-replay/v1`, la version du moteur, le mode de masquage,
la durée, le nombre d’événements et les tailles compressée/décompressée. Elle devra
valider ces informations contre le fichier et borner la décompression avant JSON.parse.
Les nouvelles captures produisent `privacy: "strict-v1"` ou `"unmasked-v1"` ; le
lecteur sait également ouvrir les anciens `"visible-text-v1"`. Le mode doit rester
lié au fichier et ne pas dépendre du dernier choix de l’interface.

Le Blob et ces métadonnées sont déjà séparés du DOM vivant par `ReplayDraft` ;
`ReplayStore` est le point à remplacer par le transport distant. Aucun envoi de
replay, partage de fichier ou lien GitHub n’est simulé comme une réussite serveur.
