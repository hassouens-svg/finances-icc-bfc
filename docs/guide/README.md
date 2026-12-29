# Sources des documents du guide

- `deck.html` → `public/guide/ICC-BFC-Finances-Guide.pdf` (guide d'utilisation, 24 slides)
- `schemas.html` → `public/guide/ICC-BFC-Finances-Schemas.pdf` (un schéma de fonctionnement par fonctionnalité)
- `flux.html` → `public/guide/circuit.png` (qui fait quoi, vue d'ensemble)

Régénérer, depuis ce dossier :

```bash
cp ../../.next/static/media/586e57b3d60ee73a-s.p.woff2 Inter.woff2 && cp ../../public/brand/icc-dijon.jpg logo.jpg
```

```bash
node render.cjs "$PWD/deck.html" pdf ../../public/guide/ICC-BFC-Finances-Guide.pdf
```

```bash
node render-schemas.cjs "$PWD/schemas.html" pdf ../../public/guide/ICC-BFC-Finances-Schemas.pdf
```

```bash
node flux.cjs "$PWD/flux.html" 2 ../../public/guide/circuit.png
```

(Le nom du fichier de police Inter dépend de la construction Next.js : prendre le `.p.woff2` déclaré pour `font-family:Inter` dans `.next/static/css`.)
