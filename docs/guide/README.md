# Sources du guide PDF et du schéma « Qui fait quoi »

- `deck.html` → `public/guide/ICC-BFC-Finances-Guide.pdf` (24 slides 16:9)
- `flux.html` → `public/guide/circuit.png`

Régénérer (depuis ce dossier, après `cp ../../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2 . && cp ../../public/brand/icc-dijon.jpg logo.jpg`) :

```bash
node render.cjs "$PWD/deck.html" pdf ../../public/guide/ICC-BFC-Finances-Guide.pdf
node flux.cjs "$PWD/flux.html" 2 ../../public/guide/circuit.png
```
