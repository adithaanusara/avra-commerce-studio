# Avra Avatar Studio

A private, browser-based photo-to-measurements prototype and live editable, textured 3D human. Serve `dist/` over HTTP or HTTPS; no build or API key is required.

```sh
python3 -m http.server 4173 --directory dist
```

Upload a front and side full-body photograph (JPEG, PNG or WebP, up to 15 MB each), then supply known height in centimetres. MediaPipe Pose Landmarker runs locally using the bundled model and WASM. Two silhouette widths are combined as elliptical circumference estimates. Review every measurement and correct it with sliders or number fields, then confirm. The human model responds to height, shoulder width, chest, waist, hip circumference, arm length and inseam.

Photos remain in memory, are not sent to a server, and are not stored in drafts. Drafts store measurements and chosen body model and skin tone in browser localStorage only. Exports: GLB model in metres, JSON measurements in centimetres and PNG viewer snapshot.

Analysis warms up after the first photo is selected. WASM and model weights download in parallel and are cached on the device. Where supported, CPU inference runs in a dedicated worker, with a main-thread compatibility fallback. This path is preferred because measurement extraction needs the mask in CPU memory; it avoids device-specific GPU texture readback failures. The viewer pauses rendering during analysis. Input photos are capped at 1024 pixels on the longest edge; segmentation and pose inference use MediaPipe's fixed model resolution. Unchanged photos reuse their in-memory height-normalized results, so changing known height does not run inference again. Status text shows the actual stage, downloaded bytes and elapsed time. A first visit can still take longer while AI files download; speed depends on the device and connection.

Run `node --experimental-vm-modules --test verify-analysis.mjs` for inference scheduling, result reuse, fallbacks, parallel downloads, cached assets and measurement extraction checks. These checks use synthetic inputs; they do not measure live browser inference speed.

`verify-app.mjs` checks the form, missing-value guards, framing correction and partial draft restore against a DOM implementation with mocked AI and 3D backends. Install `linkedom@0.18.12` in a temporary directory, then run `node --experimental-vm-modules verify-app.mjs <temporary-package-directory>`. It does not replace testing real photos in a browser.

This is an approximate anthropometric prototype, not a calibrated scanner or photorealistic body reconstruction. It does not reconstruct face identity. Absolute height requires user input. Clothing, pose, camera perspective, occlusion and segmentation errors affect estimates; the application reports detection errors instead of returning fabricated measurements. Preview 7 uses a subdivided MakeHuman CC0 human mesh with a generic face, eyes, fingers, toes, natural skin, hair and opaque basic underwear. Choose a feminine or masculine base and a skin tone. Photos do not reconstruct face identity. The supported height range is 120–230 cm.

The app treats uncertain mask edge contact as a review warning rather than declaring a photograph cropped. **Check photo framing** displays the uploaded image with adjustable head and feet lines. Applying these lines recalibrates height-normalized estimates using the cached inference result. It cannot reconstruct genuinely missing body parts. Unreadable or out-of-range measurements remain blank and must be entered before confirmation or export; partial drafts preserve these fields as `null`. A separate manual measurement path remains available when pose detection fails.

The avatar uses smooth unit normals, studio environment lighting, a camera fitted to the viewport, a three-quarter view, zoom controls and higher-resolution PNG snapshots. The renderer sleeps when the view is stationary, leaving resources available for analysis. First-party module URLs carry the `preview9` release tag to avoid loading an earlier validation worker from the browser cache; update that tag consistently on future releases.

The mask reader validates array length, finite probabilities and foreground content. If the default red-channel readback is unusable, it tries an RGBA/FLOAT readback while restoring framebuffer bindings. Failed or misaligned readbacks are runtime errors rather than photo-framing errors. An explicitly requested GPU backend retries once on CPU after a mask readback failure. Front chest measurements also check nearby rows for a sharp separation from merged sleeves/upper arms, and surface a review warning when this correction is used.

Actual sample-photo verification: create a Python 3.12 environment with `mediapipe==0.10.21`, then run `qa-native-inference.py --front <front.png> --side <side.png>` from this directory. It executes the bundled model on CPU and writes masks and landmarks under ignored `qa-output/native/`. `node verify-real-photos.mjs` passes those real outputs into the production JavaScript reader and checks that complete profiles fit the UI ranges at 160 cm and 175 cm. Both generated sample images passed. These are native-model and JS-integration checks; they do not establish accuracy against a tape measure or replace a live mobile-browser test.

## Bundled dependencies

- Three.js 0.170.0 (MIT): renderer, OrbitControls, RoomEnvironment and GLTFExporter.
- MediaPipe Tasks Vision 0.10.22-rc.20250304 (Apache-2.0), Pose Landmarker Lite model from Google MediaPipe.
- DM Sans and Manrope are requested from Google Fonts, with system font fallbacks.

The deployment is static; uploading images does not create any remote records.

## Detailed human assets and verification

Sources and CC0 attribution are documented in `ASSET-SOURCES.md`. No MakeHuman application code is included. Run `python3 build-human-assets.py` with NumPy and Pillow to rebuild. The pipeline applies adult morph targets, fits accessories, subdivides the body, preserves UV seams and fitting weights, bakes smooth opaque underwear into skin textures and emits compact binary geometry plus WebP textures. `--geometry-only` skips texture baking. The published model uses about 4 MB of geometry plus optimized textures.

Run `node verify-human.mjs` to check both bases, supported heights, finite vertices, face indices, normalized fitting weights and measurement deformation. `verify-geometry.mjs` retains the original entry point and runs these same checks.

Run `node --experimental-vm-modules verify-human-export.mjs <temporary-package-directory>` with `@napi-rs/canvas@0.1.80` installed there to verify actual textured downloads. It uses the production Three.js exporter and real textures, checking both GLBs contain five visible meshes and five embedded PNG images. Model loading gates GLB and PNG controls.

`qa-render-human.py` renders actual geometry and textures with a software rasterizer for asset visual inspection. These renders and native export checks are not live-browser screenshots or browser visual tests.

Preview 8 respects the eye atlas alpha mask in both visible and shadow materials, revealing the iris beneath the transparent shell. Skin uses lower specular intensity. Avatar base selection now sits above photo uploads and is required before analysis, confirmation or export; changing it preserves measurements and reopens review. Photo analysis does not infer the user's gender or select a base.

## Photo skin-tone matching (Preview 9)

Analysis samples locally from pose-guided, foreground-masked cheek regions, then accepts forearm/calf samples only when their colour agrees with the face. The output is a small colour estimate, not retained photo pixels or a classification of identity, gender or ethnicity. Covered faces and unsuitable samples leave colour unresolved. Front/side disagreement prompts a lighting warning. This is an appearance estimate, not a colour-calibrated scan.

The estimate applies automatically after analysis. Use **Pick from photo** to click evenly lit skin, or use the colour picker. Manual corrections survive height/framing reanalysis of unchanged photos. Replacing photos enables a new estimate. JSON/drafts retain the colour; GLB downloads embed the recoloured diffuse texture. Texture detail is preserved and dark underwear/hair pixels remain unchanged. The selected base controls hair/face shape; the face remains generic and is not reconstructed from photographs.

Run `node --test verify-skin-tone.mjs` for light/medium/dark samples, clothing/background rejection, direct sampling, lighting disagreement and texture-detail/garment preservation. DOM checks cover automatic application, manual correction retention and draft colour restore. The real GLB export check also exercises skin recolouring and verifies the exported image uses the new texture. Live browser visual QA remains unavailable in this environment.
