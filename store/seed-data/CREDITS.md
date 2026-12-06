# Demo photo credits

The sample photos in `images/` are from [Unsplash](https://unsplash.com) and are used under the [Unsplash License](https://unsplash.com/license), which allows free commercial and non-commercial use without permission. They are **demo placeholders only**. Replace them with Tuutoo Clothing's real product photos before launch (`npm run seed -- --remove-demo`, then upload through Admin → Bulk import).

Source photo IDs (https://unsplash.com/photos/<id>): 1515372039744, 1532675432006, 1542295669297, 1551113006, 1595777457583, 1609357605129, 1609505848912, 1611235116156, 1612336307429, 1612722432474, 1617019114583, 1627117204847, 1627292441194, 1630888314374, 1659522761084, 1664515226058, 1671848633245, 1676327478489, 1680690517143, 1681408467659, 1685703203919, 1736342182642, 1763539818199, 1766365350485, 1770294758906, 1783881210991, 1789110521592, 1496747611176, 1554882195, 1612731486606.

The logo (`public/img/logo*.webp/png`) belongs to Tuutoo Clothing.

## Tuutoo product photos (`images/tt-*.webp`)

These are Tuutoo Clothing's own photos (supplied by the client), not Unsplash images:

- `tt-red-*`, `tt-leaf-*`, `tt-lilac-*`, `tt-cats-*`, `tt-lotus-*`, `tt-folk-*`, `tt-kurta-*` — the brand's studio shoot (front and back), resized to 1200×1800 WebP. The watermark and logo are the brand's own.
- All other `tt-*` files — cropped from the brand's video.

They are used by the `TT-xxx` products, which `npm run seed -- --remove-demo` does **not** delete.
