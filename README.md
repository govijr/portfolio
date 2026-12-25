# Govi

A letter lying in a WebGL 2 swimming pool, on snow or on desert sand. The switch in the corner changes the place, and its sun or moon button changes day and night. Both are remembered, and night follows the system until someone picks. Run `bun install` and `bun run dev` to preview. Use `bun run build` for the static site in `dist/` or `bun run standalone` to also produce an offline `govi.html`.

Edit the introduction, project list and contact links in `index.html`. The layout lives in `src/style.css`. The browser lays out the links and text, then `src/main.ts` mirrors them to a texture for the water shader in `src/field.ts`. Click or tap for a ripple. Reduced motion freezes the water, snowfall and wind. Without WebGL, the HTML stays visible on a blue background.

`src/places.ts` lists the places, their objects and sizes. `src/ground.ts` draws the snow and sand and the tracks pressed into them. `node scripts/ground.mjs` regrows their relief textures and needs `cwebp`.

Hold the page, or press D, to dive to the old computer. Its terminal takes `dance`, a GIF's name or `party`. The GIFs are listed in `src/dance.ts` and stream from GIPHY.
