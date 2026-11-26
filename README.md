# Avra Avatar Studio

A private, browser-based photo-to-measurements prototype and live parametric 3D mannequin. Serve `dist/` over HTTP or HTTPS; no build or API key is required.

```sh
python3 -m http.server 4173 --directory dist
```

Upload a front and side full-body photograph (JPEG, PNG or WebP, up to 15 MB each), then supply known height in centimetres. MediaPipe Pose Landmarker runs locally using the bundled model and WASM. Two silhouette widths are combined as elliptical circumference estimates. Review every measurement and correct it with sliders or number fields, then confirm. The mannequin responds to height, shoulder width, chest, waist, hip circumference, arm length and inseam.

Photos remain in memory, are not sent to a server, and are not stored in drafts. Drafts store measurements and chosen finish in browser localStorage only. Exports: GLB model in metres, JSON measurements in centimetres and PNG viewer snapshot.

Analysis warms up after the first photo is selected. WASM and model weights download in parallel and are cached on the device. Where supported, inference runs in a dedicated worker with GPU acceleration and CPU/main-thread compatibility fallbacks. The viewer pauses rendering during analysis to avoid competing for GPU time. Input photos are capped at 1024 pixels on the longest edge; segmentation and pose inference use MediaPipe's fixed model resolution. Unchanged photos reuse their in-memory height-normalized results, so changing known height does not run inference again. Status text shows the actual stage, downloaded bytes and elapsed time. A first visit can still take longer while AI files download; speed depends on the device and connection.

Run `node --experimental-vm-modules --test verify-analysis.mjs` for inference scheduling, result reuse, fallbacks, parallel downloads, cached assets and measurement extraction checks. These checks use synthetic inputs; they do not measure live browser inference speed.

This is an approximate anthropometric prototype, not a calibrated scanner or photorealistic body reconstruction. It does not reconstruct face identity. Absolute height requires user input. Clothing, pose, camera perspective, occlusion and segmentation errors affect estimates; the application reports detection errors instead of returning fabricated measurements. The avatar is an anatomically neutral mannequin. The supported height range is 120–230 cm.

## Bundled dependencies

- Three.js 0.170.0 (MIT): renderer, OrbitControls, MarchingCubes and GLTFExporter.
- MediaPipe Tasks Vision 0.10.22-rc.20250304 (Apache-2.0), Pose Landmarker Lite model from Google MediaPipe.
- DM Sans and Manrope are requested from Google Fonts, with system font fallbacks.

The deployment is static; uploading images does not create any remote records.
