# 💬 Devver Overlay

Widget de commentaires façon Figma pour annoter n'importe quelle page web. Design dark moderne inspiré du dev toolbar d'Astro.

## État de la branche captures et images

- [Ce qui est fait, ce qui reste à faire et les validations réalisées](docs/comment-attachments-status.md).
- [Contrat backend proposé : commentaire et images envoyés au clic Publier](docs/comment-attachments-api.md).
- [Prototype local de capture et replay du DOM](docs/dom-replay-prototype.md).

La capture, les imports, le floutage et les galeries ont été intégrés à `dev`
(`65d265f`) avec une persistance locale des images. Leur upload backend
et leur activation automatique dans une preview injectée ne sont pas encore
implémentés. Le contrat HTTP documenté est une proposition à valider avec le back.

## ✨ Fonctionnalités

- 📍 **Pins cliquables** : Posez des commentaires n'importe où sur la page
- 👤 **Auteur personnalisable** : Chaque commentaire affiche le nom et la date
- 📋 **Liste des commentaires** : Drawer latéral listant tous les commentaires
- ⚙️ **Paramètres** : Panneau pour définir son nom et la position de la toolbar
- 🎨 **Design dark** : Interface élégante inspirée d'Astro
- 💾 **Persistance** : Stockage localStorage (API-ready pour backend)
- ⌨️ **Raccourcis** : Échap pour fermer/annuler
- 📱 **Responsive** : Adapté mobile et desktop

## 📦 Installation

### CDN (recommandé)

```html
<script src="https://cdn.jsdelivr.net/gh/Devver-Inc/overlay@main/public/devver-overlay.iife.js"></script>
```

### Build local

```bash
npm install
npm run build
# → dist/devver-overlay.iife.js
```

## 🚀 Utilisation

```html
<script src="https://cdn.jsdelivr.net/gh/Devver-Inc/overlay@main/public/devver-overlay.iife.js"></script>
```

Le widget s'initialise automatiquement avec une **toolbar en bas** de l'écran.

### Toolbar

| Bouton | Action |
|--------|--------|
| 💬 | Active/désactive le mode commentaire |
| 📋 | Ouvre la liste des commentaires |
| ⚙️ | Ouvre les paramètres |

### Ajouter un commentaire

1. Cliquez sur 💬 pour activer le mode commentaire
2. Un voile blanc apparaît, le curseur devient une croix
3. Cliquez où vous voulez placer le commentaire
4. Le pin apparaît immédiatement, l'éditeur s'ouvre
5. Rédigez votre texte et cliquez "Publier"

### Voir un commentaire

- Cliquez sur un **pin numéroté** sur la page
- Ou ouvrez la **liste** 📋 et cliquez sur un commentaire
- Le modal s'affiche à côté du pin avec auteur + date

## ⚙️ API JavaScript

```javascript
// Mode commentaire
DevverOverlay.enableComments();      // Activer
DevverOverlay.disableComments();     // Désactiver

// Définir le nom de l'utilisateur (optionnel, sinon via UI)
DevverOverlay.setAuthorName("Marie Dupont");

// Récupérer les commentaires
const comments = DevverOverlay.listComments();

// Configuration API des commentaires
DevverOverlay.configureComments({
  mode: "api",                       // "local" (défaut) ou "api"
  baseUrl: "https://api.example.com",
  projectId: "mon-projet",
  organizationId: "org-id",
  authToken: "bearer-xxx"
});

// Modal générique
DevverOverlay.show({ title: "Info", content: "<p>Hello</p>" });
DevverOverlay.close();
DevverOverlay.isOpen();

// Recalcul explicite après une animation JavaScript du site hôte
DevverOverlay.refreshPositions();

// Retirer l’overlay et libérer ses observateurs et écouteurs
DevverOverlay.destroy();
```

L’ancrage est automatique et cible l’élément sous le clic, y compris un texte ou
une forme SVG dans un bouton. Aucun attribut Devver n’est nécessaire. Le SDK
utilise les identifiants et attributs existants, puis un chemin CSS structurel,
sans dépendre du texte de l’élément.

Si la cible est introuvable, masquée ou ambiguë, la pastille reste affichée aux
coordonnées enregistrées : coordonnées normalisées du document, puis coordonnées
absolues si les premières sont absentes. Une cible qui réapparaît est suivie à
nouveau automatiquement.

`data-devver-anchor` reste un identifiant stable **facultatif**, par exemple
`<button data-devver-anchor="cart-submit">Commander</button>`. Les clés de ligne
`data-id` déjà présentes peuvent identifier une ligne dans le sélecteur. Si cette
ligne n’est plus retrouvée, la pastille revient aux coordonnées enregistrées.
Voir le [fonctionnement et les validations de l’ancrage](docs/anchor-fallback.md).

Les commentaires des anciennes versions dont la route avec `#` a été perdue
restent accessibles dans la liste avec « Page à confirmer ». « Afficher sur cette
page » associe le commentaire à la route courante dans ce navigateur, sans
modifier la position enregistrée sur le serveur.

### Configuration auto Devver + Logto

Quand le backend injecte `window.__DEVVER__`, l'overlay configure automatiquement l'API commentaires et Logto :

```html
<script>
window.__DEVVER__ = {
  repo: "react",
  branch: "main",
  projectId: "project-id",
  organizationId: "org-id",
  overlayAccessControl: { commentPermission: "team_only" },
  apiBaseUrl: "https://app.devver.app/api/v1",
  logto: {
    endpoint: "https://auth.devver.app/",
    appId: "spa-app-id",
    authPortalUrl: "https://app.devver.app/overlay-auth"
  }
}
</script>
```

Pour `team_only`, l'overlay ouvre `authPortalUrl` dans un popup, puis cette page Devver renvoie un token d'organisation a l'overlay avec `postMessage`. L'URL `https://app.devver.app/overlay-auth` doit donc etre enregistree dans les redirect URIs Logto de l'application SPA. Pour `email_required`, les invites peuvent continuer a publier avec une adresse email.

## Captures et images

La fonctionnalité est désactivée par défaut. Après chargement de l’overlay :

```js
DevverOverlay.configureScreenshots({ enabled: true });
```

Ouvrir `example-screenshots.html` depuis un serveur HTTP local pour essayer le
parcours. « Capturer une zone de cette page » masque la barre Devver, les pins et
l’éditeur. Faire glisser à la souris ou au toucher pour sélectionner un rectangle,
puis cliquer sur « Capturer la sélection ». « Zone visible entière » permet de
capturer le viewport courant. Le rendu est limité au document qui héberge
l’overlay : il ne peut pas capturer un autre onglet, une application ou un écran.
Le bouton « Importer des images » permet aussi de choisir plusieurs fichiers PNG,
JPEG ou WebP (10 Mo et 40 mégapixels maximum par fichier), redimensionnés à
1 600 pixels au plus sur leur grand côté. Les fichiers passent l’un après l’autre
par le même aperçu de validation, avec une indication de leur position dans le lot.
Annuler interrompt les fichiers restants et conserve les images déjà validées.
Un fichier invalide est signalé sans empêcher de vérifier les suivants.

Un commentaire peut réunir jusqu’à **10 images**, en mélangeant captures et
imports successifs. Chaque ajout complète la galerie du brouillon. Une miniature
permet de vérifier ou retirer chaque image séparément ; une nouvelle vérification
met à jour cette image en conservant sa position. Le compteur indique les places
disponibles. Un lot dépassant les places restantes est refusé avant son ouverture.

Dans l’aperçu, le mode floutage est désactivé à l’ouverture. Activer « Flouter »
pour dessiner des zones de flou fort aux coins arrondis ; désactiver le bouton
empêche tout nouveau floutage. Les arrondis sont appliqués aux pixels de l’image
validée, comme le flou. Les deux boutons à icônes Annuler et Rétablir parcourent
l’historique des flous ; une nouvelle zone après annulation remplace l’historique
de rétablissement. Seules les images validées et aplaties sont associées au
commentaire. Le détail du commentaire affiche la galerie et permet de supprimer
chaque image locale sans toucher aux autres.

Les imports et les aperçus utilisent `createImageBitmap` et des canevas, sans URL
`blob:` ou `data:` pour afficher les images. Il n’est donc pas nécessaire
d’élargir `img-src` pour ces aperçus. Les bitmaps sont libérés après dessin et les
surfaces sont vidées lors du retrait ou de la fermeture. Le navigateur doit
prendre en charge `createImageBitmap` ; un message explicite est affiché sinon.
La CSP doit toujours autoriser le script principal, le moteur chargé à la demande
et les styles nécessaires à l’overlay.

Un ajout ou un rétablissement n’applique que le flou concerné. La validation
encode directement le résultat déjà calculé. Pour l’annulation, un cache des
pixels précédents est plafonné à 16 Mio par aperçu ; les états plus anciens sont
reconstruits si nécessaire, sans supprimer l’historique des retouches.

Le moteur [html2canvas-pro](https://github.com/yorickshan/html2canvas-pro) reconstitue
le rendu HTML de la zone sélectionnée. L’overlay et tous ses contrôles sont exclus
de la copie du document, même pendant la sélection. Les coordonnées tiennent
compte du défilement et du ratio de pixels. Les images externes sans CORS, les
iframes d’une autre origine, les médias protégés et certains effets graphiques
peuvent ne pas être reproduits. Ce rendu est vérifié dans l’aperçu avant validation.
Pour une zone plus bas dans la page, défiler avant de lancer la capture.

Le moteur est construit dans `devver-capture.iife.js` et chargé seulement à la
première capture confirmée. Pour un script classique, il est recherché à côté de
`devver-overlay.iife.js` ; publier les deux fichiers et `devver-capture.LICENSE.txt`.
Pour une intégration par module ou un autre emplacement, préciser son URL :

```js
DevverOverlay.configureScreenshots({
  enabled: true,
  rendererUrl: '/assets/devver-capture.iife.js'
});
```

Le prototype ne floute pas automatiquement les données du site : les zones arrondies
doivent couvrir les informations à exclure avant validation. Le flou fort est
appliqué dans les pixels avant encodage JPEG ; il réduit les détails sans garantir
l’illisibilité d’une information sensible. L’image originale n’est pas persistée.
Une nouvelle ouverture d’une capture déjà validée ne permet pas de retirer ses
flous précédents.

**Stockage et accès :** une galerie par commentaire, côté navigateur dans IndexedDB,
séparée par projet, API, dépôt et branche. Chaque image a un identifiant local
stable, conservé lors de sa vérification. La galerie complète est enregistrée dans
une seule transaction ; une suppression ne retire que l’image ciblée. Les données
de l’ancien prototype à image unique restent lisibles. Les images ne sont pas incluses dans
les requêtes de commentaires et ne sont pas partagées entre utilisateurs ou
origines de prévisualisation. Ce stockage n’est pas une protection d’accès par
compte : les scripts de la même origine et les utilisateurs du même profil de
navigateur peuvent y accéder. Le résultat est limité à 1 600 pixels sur le plus
grand côté et 2 Mio par image. Le stockage global est limité à 40 images et 20 Mio ;
les galeries les plus anciennes sont évincées en entier, en préservant la galerie
en cours d’enregistrement.

Les captures expirent après 30 jours. Le nettoyage est réalisé à la lecture et
à l’enregistrement ; un navigateur fermé n’effectue aucune purge en arrière-plan.
Le bouton de suppression efface l’image d’IndexedDB sans supprimer le commentaire.
Effacer les données du site efface également les captures. Un échec de stockage
conserve le commentaire et affiche que ses images n’ont pas pu être enregistrées.

Un refus de publication pour authentification ou accès (401/403) conserve le texte
et les images dans l’éditeur pour réessayer. Échap ferme d’abord le message
d’erreur. Le brouillon reste en mémoire : fermer l’éditeur ou recharger la page
l’abandonne.

**Intégration cible, non implémentée :** capture/import → floutage et validation
dans le brouillon → **clic Publier : une requête contenant le commentaire et les
JPEG validés** → enregistrement coordonné côté backend → réponse avec les IDs
durables des pièces jointes. Il n’y a pas de pré-upload à la sélection d’un fichier.

Le [contrat backend proposé](docs/comment-attachments-api.md) décrit le multipart,
la compatibilité du POST JSON existant, les limites, la réponse, l’idempotence,
la lecture/suppression et les décisions d’accès restant à valider. Une reprise
de la publication ne devra pas créer un deuxième commentaire. MinIO et MongoDB
devront être coordonnés côté serveur avec récupération des opérations interrompues.

L’[état de branche et le plan d’intégration](docs/comment-attachments-status.md)
séparent les fonctions disponibles, les travaux overlay/backend/déploiement et
les futures pistes GitHub/replay DOM. Les images validées pourront ensuite être
référencées dans une issue via un lien Devver durable et autorisé ; le partage
GitHub reste à définir avec le backend. Les originaux non floutés, identifiants
locaux, clés de bucket et URLs signées expirantes ne sont pas des liens d’issue.

## Capture et replay du DOM

Le prototype permet d’enregistrer explicitement une interaction sur la page
testée, puis de la relire dans l’overlay avec pause, timeline et vitesse. Avant
chaque enregistrement, aucun masquage n’est appliqué par défaut : textes, saisies
et zones privées sont enregistrés, avec un avertissement. L’utilisateur peut
choisir « Masquer les textes et les saisies » ; ce choix masque les textes et
les champs et exclut les zones privées. L’interface Devver est exclue de la capture. La capture continue pendant les routes SPA et s’arrête au rechargement.

```javascript
DevverOverlay.configureReplay({ enabled: true });
```

Le SDK charge les moteurs d’enregistrement et de lecture à la demande depuis la
même release, avec une seule balise injectée. Après vérification, « Joindre à un
commentaire » ouvre le placement du commentaire avec le replay sélectionné. Dans
l’éditeur, on peut aussi enregistrer une interaction ou joindre la capture disponible.
Le brouillon conserve son texte et ses images pendant l’enregistrement.

Au clic Publier, le replay est conservé localement dans IndexedDB avec le commentaire.
Ouvrir le commentaire puis « Lire le replay » permet de le relire, y compris après
rechargement. On peut joindre un replay à un commentaire existant et le supprimer
indépendamment du texte et des images. Un commentaire contient un replay et peut
garder sa galerie d’images. L’upload et la lecture partagée via le backend restent
à implémenter ; aucun fichier DOM n’est envoyé dans l’actuel JSON de commentaire.

Un échec du stockage du replay ne bloque pas la sauvegarde des images. La reprise
réutilise le commentaire déjà créé et garde son texte envoyé en lecture seule.
La déconnexion ferme les brouillons et invalide leurs réponses tardives. Un replay
aux métadonnées incompatibles reste supprimable depuis le commentaire.

Voir [la démo locale](http://127.0.0.1:4187/example-replay.html) et
[le périmètre, la confidentialité, l’isolation et les limites](docs/dom-replay-prototype.md).

## 🎨 Personnalisation CSS

Variables CSS disponibles :

```css
:root {
  --devver-bg-dark: #13151a;
  --devver-bg-card: #1e2028;
  --devver-accent: #ffffff;
  --devver-pin: #ff5d5d;
  --devver-text: #f1f1f1;
  --devver-radius: 8px;
}
```

Classes principales :

| Classe | Élément |
|--------|---------|
| `.devver-toolbar` | Barre d'outils en bas |
| `.devver-comment-pin` | Pins sur la page |
| `.devver-comment-editor` | Formulaire de commentaire |
| `.devver-comment-drawer` | Liste des commentaires |
| `.devver-settings` | Panneau paramètres |

## 🛠️ Développement

```bash
npm install
npm run dev      # Serveur de dev Vite
npm run build    # Build production
npm run preview  # Preview du build
```

Après `npm run build`, servir la racine du dépôt avec un serveur HTTP puis ouvrir :

- `tests/comment-anchors.html` : ancrage, navigation et compatibilité des positions ;
- `tests/anchor-fallback.html` : élément réellement cliqué, SVG, changements de
  texte après rechargement, cibles absentes/masquées/ambiguës et coordonnées de repli ;
- `tests/overlay-lifecycle.html` : libellés, lignes réutilisées, animations,
  commentaires historiques, changements de contexte et nettoyage ;
- `tests/comment-screenshots.html` : rendu réel de la page, sélection et recadrage,
  exclusion de l’overlay, défilement, import d’images, activation du floutage,
  coins arrondis et historique Annuler/Rétablir, galeries de captures et imports
  multiples, suppression individuelle, compatibilité du stockage et limite d’ajout,
  persistance, suppression, isolation des projets et annulation, conservation du
  brouillon après un refus 401/403 et nouvelle tentative sans double soumission ;
- `tests/screenshot-robustness.html` : CSP restrictive, libération des bitmaps et
  canevas, fenêtres réentrantes, gestes tactiles interrompus, historique et coût
  du flou, chargement du SDK et du moteur depuis une autre origine ;
- `tests/dom-replay.html` : enregistrement et lecture réels, secrets de contrôle,
  limites, annulation, nettoyage, distribution externe et nonce CSP ;
- `tests/dom-replay-texts.html` : choix avant capture, avertissement, textes lisibles,
  mutations, saisies et zones privées sans masquage, respect du mode enregistré à la lecture ;
- `tests/comment-replays.html` : association au brouillon et aux commentaires existants,
  persistance après rechargement, images, erreurs et reprise sans double publication ;
- `tests/replay-error-recovery.html` : sauvegardes indépendantes des images et du replay,
  déconnexion et réponses tardives, champs verrouillés, nettoyage des métadonnées invalides ;
- `tests/dom-replay-security.html` : contenu actif hostile, formats incompatibles
  et plafonds de décompression du lecteur ;
- `tests/overlay-performance.html` : mesures instrumentées sur 100, 500 et 1 000
  commentaires, avec cibles distinctes ou partagées. Le paramètre
  `?baseline=/ancien-bundle.js` ajoute une comparaison avec un bundle précédent.

Le benchmark envoie des événements de scroll synthétiques sans déplacer la page :
il mesure le coût des callbacks et les accès DOM après initialisation, pas le coût
complet de rendu du navigateur pendant un défilement réel.

### Structure

```
src/
├── core/
│   ├── DevverOverlay.ts    # Orchestrateur principal
│   └── globalScope.ts      # Utilitaires globaux
├── services/
│   └── commentService.ts   # Persistance (local/API)
├── ui/
│   ├── toolbar.ts          # Barre d'outils
│   ├── commentLayer.ts     # Couche des pins
│   ├── commentEditor.ts    # Éditeur de commentaire
│   ├── commentDrawer.ts    # Liste des commentaires
│   ├── settingsPanel.ts    # Panneau paramètres
│   └── modal.ts            # Modal générique
├── utils/
│   ├── anchor.ts           # Positionnement robuste
│   ├── position.ts         # Calculs de position
│   └── sanitize.ts         # Échappement HTML
├── style.ts                # CSS injecté
├── types.ts                # Types TypeScript
└── index.ts                # Point d'entrée
```

## 📝 Licence

MIT - Projet Devver
