# Ancrage sur l’élément cliqué et coordonnées de repli

État vérifié le **12 décembre 2026**, sur `fix/overlay-anchor-fallback`, créée
depuis `dev` après la fusion des captures (`65d265f`, incluant `f330e05`).
Les corrections d’ancrage décrites ici sont distinctes de cette fusion.

## Comportement

1. Le SDK identifie l’élément sous le point cliqué, sans remonter automatiquement
   au bouton, au lien ou au label parent. Un `span` ou une forme SVG possède donc
   sa propre ancre et ses propres offsets relatifs.
2. Le sélecteur est généré automatiquement à partir des identifiants/attributs
   existants ou d’un chemin CSS structurel. Il n’incorpore plus d’empreinte du texte.
   Aucun changement du code de la page testée n’est requis.
3. Si la cible est retrouvée et possède un rectangle visible, la pastille suit
   ses dimensions et les offsets enregistrés.
4. Si la cible est absente, masquée, ambiguë, invalide ou réutilisée pour une
   autre ligne qui ne correspond plus au sélecteur, la pastille reste présente.
   Sa position utilise d’abord
   `normX × largeur du document` et `normY × hauteur du document`, puis `x`/`y`
   pour les anciennes données qui ne possèdent pas de coordonnées normalisées.
   Les coordonnées sont converties dans le viewport en tenant compte du scroll.
5. Si la cible redevient disponible, l’overlay reprend automatiquement son ancrage.

La liste et le détail du commentaire indiquent « Position enregistrée utilisée »
pendant le repli. La pastille est conservée sur la page du commentaire ; le
filtrage des pages et des routes SPA reste actif.

## Compatibilité et limites

- Les anciens sélecteurs suffixés par `/*devver-anchor-v1:...*/` restent lisibles :
  leur chemin CSS est utilisé sans imposer l’ancien libellé ou `aria-label`.
- `data-devver-anchor` reste reconnu comme identifiant stable facultatif.
- Le cache des éléments, les mesures partagées par frame, le suivi des mutations,
  du scroll, des redimensionnements et des animations sont conservés.
- Si une clé métier `data-id` fait partie du sélecteur et que cette ligne n’est
  plus retrouvée, la pastille utilise les coordonnées enregistrées. Une identité
  de parent modifiée n’invalide pas un sélecteur de cible toujours unique.
- Après rechargement, un chemin structurel retrouve la position dans le DOM.
  Si la structure change, il peut désigner un autre élément. Les coordonnées de
  repli donnent également une position approximative si la page a changé.
- Le format HTTP et les données de commentaire ne changent pas. Le backend
  existant fournit les coordonnées normalisées ; les coordonnées absolues sont
  utilisées quand elles existent dans les données locales historiques.
- Les commentaires historiques dont la route est incertaine restent accessibles
  dans la liste avec le parcours « Page à confirmer » existant.

## Validation

`npm run build` compile le SDK et reconstruit les fichiers distribués.

| Suite navigateur | Vérifications |
| --- | ---: |
| [Élément cliqué et repli](../tests/anchor-fallback.html) | 21 |
| [Ancrages et routes](../tests/comment-anchors.html) | 11 |
| [Cycle de vie et cache](../tests/overlay-lifecycle.html) | 24 |
| [Captures et galeries](../tests/comment-screenshots.html) | 92 |
| [Robustesse des captures](../tests/screenshot-robustness.html) | 18 |
| Total | **166** |

La nouvelle suite couvre notamment les clics sur un enfant HTML ou SVG, les
changements de texte après rechargement, les anciens suffixes d’empreinte,
la suppression/le masquage/la réapparition d’une cible, les sélecteurs ambigus ou
invalides, le scroll, le redimensionnement et les anciennes coordonnées absolues.

Les tests de cycle de vie vérifient aussi qu’une ancre partagée garde une seule
lecture de géométrie par frame, sans requête de sélecteur répétée ni réécriture
des pastilles inchangées.

Le [benchmark local](../tests/overlay-performance.html) a également terminé ses
six scénarios : 100, 500 et 1 000 commentaires, avec cibles distinctes ou partagées.
Sur ces scrolls synthétiques, aucune nouvelle requête de sélecteur ni écriture de
pastille inchangée n’a été mesurée ; les cibles partagées gardent une seule lecture
de géométrie par frame.
