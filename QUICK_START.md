# 🚀 Quick Start - Devver Overlay

Guide rapide pour intégrer le widget de commentaires Devver.

Pour la branche `feat/overlay-comment-screenshots`, consulter aussi
l’[état de réalisation et le travail restant](docs/comment-attachments-status.md)
et le [contrat backend proposé](docs/comment-attachments-api.md). Les captures
et images fonctionnent actuellement avec un stockage local ; le multipart au
clic Publier décrit par le contrat reste à implémenter.

## Installation (1 ligne)

```html
<script src="https://cdn.jsdelivr.net/gh/Devver-Inc/overlay@main/public/devver-overlay.iife.js"></script>
```

**C'est tout !** Une toolbar apparaît en bas de la page. ✨

---

## Exemple complet

```html
<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Mon site avec Devver</title>
</head>
<body>
    <h1>Mon contenu</h1>
    <p>Les utilisateurs peuvent commenter n'importe où sur cette page.</p>

    <!-- Devver Overlay via jsDelivr CDN -->
    <script src="https://cdn.jsdelivr.net/gh/Devver-Inc/overlay@main/public/devver-overlay.iife.js"></script>
</body>
</html>
```

---

## Comment ça marche ?

### 1. La Toolbar

Une barre d'outils apparaît en bas avec 3 boutons :

| Icône | Action |
|-------|--------|
| 💬 | Mode commentaire |
| 📋 | Liste des commentaires |
| ⚙️ | Paramètres |

### 2. Ajouter un commentaire

1. Cliquez sur **💬** → le mode commentaire s'active
2. Un voile blanc apparaît, le curseur devient ✛
3. Cliquez où vous voulez sur la page
4. Le pin apparaît immédiatement, l'éditeur s'ouvre
5. Écrivez votre commentaire et cliquez **Publier**

### 3. Définir son nom

1. Cliquez sur **⚙️** (Paramètres)
2. Entrez votre nom
3. Choisissez la position de la toolbar
4. Cliquez **Enregistrer**

> 💡 Le nom et la position sont sauvegardés dans le navigateur.

### 4. Voir les commentaires

**Option A** : Cliquez sur un pin numéroté sur la page

**Option B** : 
1. Cliquez sur **📋**
2. La liste de tous les commentaires s'affiche dans un drawer
3. Cliquez sur un commentaire pour y accéder

### 5. Raccourcis clavier

| Touche | Action |
|--------|--------|
| Échap | Ferme le panneau/modal actif |
| Échap | Annule le mode commentaire |

---

## API JavaScript

### Essayer les captures et imports de cette branche

Utiliser Node.js 24 ou supérieur pour le build, conformément au prérequis déclaré
par la dépendance `html2canvas-pro@2.6.6`.

```bash
npm ci
npm run build
python3 -m http.server 4187 --bind 127.0.0.1
```

Ouvrir [la démo locale](http://127.0.0.1:4187/example-screenshots.html), activer le
mode commentaire puis cliquer sur la carte. La démo active les captures avec :

```javascript
DevverOverlay.configureScreenshots({ enabled: true });
```

Pour le replay DOM, ouvrir [la démo d’interaction](http://127.0.0.1:4187/example-replay.html).
Elle active `DevverOverlay.configureReplay({ enabled: true })`. Le parcours et les
limites du prototype sont décrits dans [la note dédiée](docs/dom-replay-prototype.md).
Avant chaque capture, choisir le masquage. Par défaut, textes, saisies et zones
privées sont enregistrés sans masquage, avec un avertissement. Cocher « Masquer
les textes et les saisies » applique le masquage et exclut les zones privées.

Capturer/importer, vérifier et flouter une image l’ajoute au brouillon. Jusqu’à
10 images peuvent être jointes. Actuellement, Publier crée le commentaire puis
enregistre ses images dans IndexedDB, sans upload. La cible documentée est un
envoi unique commentaire + images au clic Publier.

Le build produit le SDK principal et `public/devver-capture.iife.js`, chargé à la
première capture confirmée. Publier ces fichiers et la licence ensemble sous la
même référence Git. Le backend garde une seule URL de SDK à injecter ; l’activation
des captures dans le contexte automatique de la preview reste à brancher.

### Activer le mode commentaire

```javascript
DevverOverlay.enableComments();
```

### Désactiver le mode commentaire

```javascript
DevverOverlay.disableComments();
```

### Définir le nom de l'utilisateur

```javascript
DevverOverlay.setAuthorName("Jean Dupont");
```

### Récupérer tous les commentaires

```javascript
const comments = DevverOverlay.listComments();
console.log(comments);
// [{ id, text, author, createdAt, x, y, ... }]
```

### Afficher un modal personnalisé

```javascript
DevverOverlay.show({
    title: "Information",
    content: "<p>Votre message ici</p>",
    closeOnClickOutside: true
});
```

### Fermer le modal

```javascript
    DevverOverlay.close();
```

---

## Configuration avancée (API backend)

Pour connecter à un backend :

```javascript
DevverOverlay.configureComments({
    mode: "api",
    baseUrl: "https://api.monsite.com",
    projectId: "mon-projet",
    organizationId: "org-id",
    authToken: "mon-token-jwt"
});
```

Si la page contient `window.__DEVVER__`, l'overlay lit automatiquement `projectId`, `organizationId`, `repo`, `branch`, `overlayAccessControl`, `apiBaseUrl` et `logto`. En mode `team_only`, il déclenche une connexion Logto avant de lire ou publier des commentaires.

---

## Personnalisation

### Changer les couleurs

```css
:root {
    --devver-accent: #3b82f6;       /* Couleur d'accent (boutons actifs) */
    --devver-pin: #ef4444;          /* Couleur des pins */
    --devver-bg-dark: #1a1a2e;      /* Fond de la toolbar */
}
```

### Repositionner la toolbar via CSS

```css
.devver-toolbar {
    bottom: 40px !important;
}
```

> 💡 La position de la toolbar peut aussi être changée via les paramètres (⚙️).

---

## Stockage des données

Par défaut, les commentaires sont stockés dans le **localStorage** du navigateur, indexés par URL de page.

Structure d'un commentaire :
```json
{
    "id": "abc123",
    "text": "Mon commentaire",
    "author": "Marie",
    "createdAt": "2026-01-12T14:30:00.000Z",
    "x": 450,
    "y": 800,
    "pageUrl": "https://monsite.com/page",
    "anchorSelector": "#section-1",
    "anchorOffsetX": 0.5,
    "anchorOffsetY": 0.3
}
```

---

## CDN jsDelivr

Le fichier est servi gratuitement via [jsDelivr](https://www.jsdelivr.com/) depuis GitHub :

| Version | URL |
|---------|-----|
| Dernière (main) | `https://cdn.jsdelivr.net/gh/Devver-Inc/overlay@main/public/devver-overlay.iife.js` |
| Tag spécifique | `https://cdn.jsdelivr.net/gh/Devver-Inc/overlay@v1.0.0/public/devver-overlay.iife.js` |

---

## Compatibilité

- Cible : Chrome, Firefox, Safari et Edge récents, souris et tactile. La validation
  sur appareils mobiles réels et sur une preview déployée reste à effectuer pour
  les fonctions ajoutées dans cette branche.
- Le décodage des images requiert `createImageBitmap`. Les aperçus sur canvas
  n’exigent pas d’autoriser `blob:` ou `data:` dans `img-src` ; les autres règles
  CSP nécessaires au SDK et au moteur restent applicables.
- Aucune installation de dépendance dans la page hôte : le moteur embarque
  `html2canvas-pro`, construit lors de la publication des assets.
- Build local observé : environ **29 Ko gzip** pour le SDK et **69 Ko gzip** pour
  le moteur de capture chargé à la demande. Ces tailles évolueront avec le code.
- [166 vérifications de l’ancrage et des captures](docs/anchor-fallback.md#validation).

---

## Support

- 📧 support@devver.app
- 🌐 https://www.devver.app
- 📚 Documentation complète : [README.md](./README.md)
- 🐙 GitHub : [Devver-Inc/overlay](https://github.com/Devver-Inc/overlay)

---

MIT - Projet Devver

Après vérification du replay, cliquer sur « Joindre à un commentaire », placer le
commentaire puis Publier. Ouvrir ensuite sa pastille et « Lire le replay ». La pièce
jointe est conservée localement après rechargement, sans upload backend.
