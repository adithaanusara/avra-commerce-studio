# Avra Avatar Studio

A private, browser-based photo-to-measurements prototype and live parametric 3D mannequin. Serve `dist/` over HTTP or HTTPS; no build or API key is required.

```sh
python3 -m http.server 4173 --directory dist
```

Upload a front and side full-body photograph (JPEG, PNG or WebP, up to 15 MB each), then supply known height in centimetres. MediaPipe Pose Landmarker runs locally using the bundled model and WASM. Two silhouette widths are combined as elliptical circumference estimates. Review every measurement and correct it with sliders or number fields, then confirm. The mannequin responds to height, shoulder width, chest, waist, hip circumference, arm length and inseam.

Photos remain in memory, are not sent to a server, and are not stored in drafts. Drafts store measurements and chosen finish in browser localStorage only. Exports: GLB model in metres, JSON measurements in centimetres and PNG viewer snapshot.

Analysis warms up after the first photo is selected. WASM and model weights download in parallel and are cached on the device. Where supported, CPU inference runs in a dedicated worker, with a main-thread compatibility fallback. This path is preferred because measurement extraction needs the mask in CPU memory; it avoids device-specific GPU texture readback failures. The viewer pauses rendering during analysis. Input photos are capped at 1024 pixels on the longest edge; segmentation and pose inference use MediaPipe's fixed model resolution. Unchanged photos reuse their in-memory height-normalized results, so changing known height does not run inference again. Status text shows the actual stage, downloaded bytes and elapsed time. A first visit can still take longer while AI files download; speed depends on the device and connection.

Run `node --experimental-vm-modules --test verify-analysis.mjs` for inference scheduling, result reuse, fallbacks, parallel downloads, cached assets and measurement extraction checks. These checks use synthetic inputs; they do not measure live browser inference speed.

`verify-app.mjs` checks the form, missing-value guards, framing correction and partial draft restore against a DOM implementation with mocked AI and 3D backends. Install `linkedom@0.18.12` in a temporary directory, then run `node --experimental-vm-modules verify-app.mjs <temporary-package-directory>`. It does not replace testing real photos in a browser.

This is an approximate anthropometric prototype, not a calibrated scanner or photorealistic body reconstruction. It does not reconstruct face identity. Absolute height requires user input. Clothing, pose, camera perspective, occlusion and segmentation errors affect estimates; the application reports detection errors instead of returning fabricated measurements. The avatar is an anatomically neutral mannequin. The supported height range is 120–230 cm.

Preview 6 treats uncertain mask edge contact as a review warning rather than declaring a photograph cropped. **Check photo framing** displays the uploaded image with adjustable head and feet lines. Applying these lines recalibrates height-normalized estimates using the cached inference result. It cannot reconstruct genuinely missing body parts. Unreadable or out-of-range measurements remain blank and must be entered before confirmation or export; partial drafts preserve these fields as `null`. A separate manual measurement path remains available when pose detection fails.

The avatar uses smooth unit normals, studio environment lighting, a camera fitted to the viewport, a three-quarter view, zoom controls and higher-resolution PNG snapshots. The renderer sleeps when the view is stationary, leaving resources available for analysis. First-party module URLs carry the `preview6` release tag to avoid loading an earlier validation worker from the browser cache; update that tag consistently on future releases.

The mask reader validates array length, finite probabilities and foreground content. If the default red-channel readback is unusable, it tries an RGBA/FLOAT readback while restoring framebuffer bindings. Failed or misaligned readbacks are runtime errors rather than photo-framing errors. An explicitly requested GPU backend retries once on CPU after a mask readback failure. Front chest measurements also check nearby rows for a sharp separation from merged sleeves/upper arms, and surface a review warning when this correction is used.

Actual sample-photo verification: create a Python 3.12 environment with `mediapipe==0.10.21`, then run `qa-native-inference.py --front <front.png> --side <side.png>` from this directory. It executes the bundled model on CPU and writes masks and landmarks under ignored `qa-output/native/`. `node verify-real-photos.mjs` passes those real outputs into the production JavaScript reader and checks that complete profiles fit the UI ranges at 160 cm and 175 cm. Both generated sample images passed. These are native-model and JS-integration checks; they do not establish accuracy against a tape measure or replace a live mobile-browser test.

## Bundled dependencies

- Three.js 0.170.0 (MIT): renderer, OrbitControls, MarchingCubes and GLTFExporter.
- MediaPipe Tasks Vision 0.10.22-rc.20250304 (Apache-2.0), Pose Landmarker Lite model from Google MediaPipe.
- DM Sans and Manrope are requested from Google Fonts, with system font fallbacks.

The deployment is static; uploading images does not create any remote records.
