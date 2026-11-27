# Detailed human avatar assets

All human data comes from MakeHuman Community core assets, released under CC0 1.0 Universal. No MakeHuman AGPL program code is copied into the application. The full asset license is included in `source-assets/makehuman/LICENSE.ASSETS.md` and the published `dist/assets/human/LICENSE.txt`.

Primary license statement: https://www.makehumancommunity.org/about/license.html

Primary source repository: https://github.com/makehumancommunity/makehuman

Files retrieved from `makehuman/data/`:

- `3dobjs/base.obj` — human body, face, fingers, toes and UV layout.
- `targets/macrodetails/caucasian-female-young.target`, `caucasian-male-young.target`, and the corresponding `universal-*-young-averagemuscle-averageweight.target` files — adult base shapes.
- `rigs/default.mhskel` and `rigs/default_weights.mhw` — joint locations and fitting weights.

Selected files from the official system asset pack:

https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip

- Natural young female and male skin textures.
- High-poly eye mesh and brown eye texture.
- `eyebrow001`, `eyelashes01`, `ponytail01`, `short04` meshes, fitting definitions and textures.

These core asset definitions explicitly state CC0 in their headers. `build-human-assets.py` fits the accessories to the morphed base, subdivides the body once, preserves UV seams and skinning regions, and optimizes textures to WebP. This project's texture-baking code adds smooth, opaque basic-underwear masks in UV space. The assets are presented as generic adult base models; they do not represent the person in uploaded photos or reconstruct their face.


## Optional face landmark model and generic UV references

Google MediaPipe Face Landmarker task:
https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task

Official guide: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web

Model card (Apache License 2.0): https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf

The model is bundled for local, optional portrait analysis. Face-map references are generated from software-rendered generic CC0 heads, rather than from user photographs. Source portraits are not part of the published site. Google's official portrait test asset was used only for transient native QA and is not bundled or distributed.


## Shirt meshes

Official MakeHuman Community Shirts 01 CC0 pack:
https://static.makehumancommunity.org/assets/assetpacks/shirts01.html

Download: https://files.makehumancommunity.org/asset_packs/shirts01/shirts01_cc0.zip

Selected original mesh and fitting definitions are kept in `source-assets/garments`:

- `toigo_basic_tucked_t-shirt` by MargaretToigo (MRT): crew-neck template.
- `namuhekam_male_polo_shirt` by namuhekam: collared polo template.
- `toigo_fisherman_sweater` by MargaretToigo (MRT): long-sleeve template.

Each selected MHCLO explicitly declares CC0. `build-shirt-assets.py` fits both base body shapes, subdivides the garment and packages coordinates, weights and sizing calibration. No original garment diffuse image is published; front/back textures come from the user's local clothing images. Runtime sizing and photo projection are this project's code. The published garment directory includes the core CC0 license text.


## Frock meshes

Official MakeHuman Community Dress 01 CC0 pack:
https://static.makehumancommunity.org/assets/assetpacks/dress01.html

Download: https://files.makehumancommunity.org/asset_packs/dress01/dress01_cc0.zip

Selected OBJ and MHCLO files by MargaretToigo (MRT), with CC0 in both headers:

- `toigo_shift_dress`: sleeveless shift frock.
- `namuhekam_male_polo_shirt` from the CC0 shirts pack above: connected collared and sleeved frock foundation. Its shirt tail boundary is levelled before subdivision; the lower torso is extended to the measured dress hem at runtime. Short, ¾ and long sleeves share this mesh and follow the avatar’s elbow and wrist chain.

`build-dress-assets.py` uses the existing project asset preparation functions, fits both generic adult bases, subdivides the surface, forces skirt weights to the torso to prevent split-leg deformation, and stores circumference sections. No original product texture is bundled.
