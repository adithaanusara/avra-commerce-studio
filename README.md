# Avra Commerce Studio

Avatar and virtual try-on studio, plus the **Tuutoo Clothing online store** in [`store/`](store/README.md): products, admin panel, PayHere/Koko payments, WhatsApp order PDFs, and custom-size ordering through this studio (served by the store at `/studio/`). See [store/README.md](store/README.md) for setup and deployment. The sections below describe the studio module in `dist/`.

See [SECURITY.md](SECURITY.md) for the current privacy boundaries and production requirements. Third-party asset licences are documented in [ASSET-SOURCES.md](ASSET-SOURCES.md).

A private, browser-based photo-to-measurements prototype and live editable, textured 3D human. Serve `dist/` over HTTP or HTTPS; no build or API key is required.

```sh
python3 -m http.server 4173 --directory dist
```

Upload a front and side full-body photograph (JPEG, PNG or WebP, up to 15 MB each), then supply known height in centimetres. MediaPipe Pose Landmarker runs locally using the bundled model and WASM. Two silhouette widths are combined as elliptical circumference estimates. Review every measurement and correct it with sliders or number fields, then confirm. The human model responds to height, shoulder width, chest, waist, hip circumference, arm length and inseam.

Photos remain in memory, are not sent to a server, and are not stored in drafts. Drafts store measurements and chosen body model and skin tone in browser localStorage only. Exports: GLB model in metres, JSON measurements in centimetres and PNG viewer snapshot.

Analysis warms up after the first photo is selected. WASM and model weights download in parallel and are cached on the device. Where supported, CPU inference runs in a dedicated worker, with a main-thread compatibility fallback. This path is preferred because measurement extraction needs the mask in CPU memory; it avoids device-specific GPU texture readback failures. The viewer pauses rendering during analysis. Input photos are capped at 1024 pixels on the longest edge; segmentation and pose inference use MediaPipe's fixed model resolution. Unchanged photos reuse their in-memory height-normalized results, so changing known height does not run inference again. Status text shows the actual stage, downloaded bytes and elapsed time. A first visit can still take longer while AI files download; speed depends on the device and connection.

Run `node --experimental-vm-modules --test verify-analysis.mjs` for inference scheduling, result reuse, fallbacks, parallel downloads, cached assets and measurement extraction checks. These checks use synthetic inputs; they do not measure live browser inference speed.

`verify-app.mjs` checks the form, missing-value guards, framing correction and partial draft restore against a DOM implementation with mocked AI and 3D backends. Install `linkedom@0.18.12` in a temporary directory, then run `node --experimental-vm-modules verify-app.mjs <temporary-package-directory>`. It does not replace testing real photos in a browser.

This is an approximate anthropometric prototype, not a calibrated scanner or photorealistic body reconstruction. Face likeness is an approximate portrait projection with bounded landmark fitting, not identity reconstruction. Absolute height requires user input. Clothing, pose, camera perspective, occlusion and segmentation errors affect estimates; the application reports detection errors instead of returning fabricated measurements. Preview 7 uses a subdivided MakeHuman CC0 human mesh with a generic face, eyes, fingers, toes, natural skin, hair and opaque basic underwear. Choose a feminine or masculine base and a skin tone. A clear neutral portrait can add visible facial detail and bounded shape fitting; it does not reconstruct hidden surfaces. The supported height range is 120–230 cm.

The app treats uncertain mask edge contact as a review warning rather than declaring a photograph cropped. **Check photo framing** displays the uploaded image with adjustable head and feet lines. Applying these lines recalibrates height-normalized estimates using the cached inference result. It cannot reconstruct genuinely missing body parts. Unreadable or out-of-range measurements remain blank and must be entered before confirmation or export; partial drafts preserve these fields as `null`. A separate manual measurement path remains available when pose detection fails.

The avatar uses smooth unit normals, studio environment lighting, a camera fitted to the viewport, a three-quarter view, zoom controls and higher-resolution PNG snapshots. The renderer sleeps when the view is stationary, leaving resources available for analysis. First-party module URLs carry the `preview13` release tag to avoid loading an earlier validation worker from the browser cache; update that tag consistently on future releases.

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

The estimate applies automatically after analysis. Use **Pick from photo** to click evenly lit skin, or use the colour picker. Manual corrections survive height/framing reanalysis of unchanged photos. Replacing photos enables a new estimate. JSON/drafts retain the colour; GLB downloads embed the recoloured diffuse texture. Texture detail is preserved and dark underwear/hair pixels remain unchanged. The selected base controls hair and unseen head surfaces. Preview 10 adds optional portrait-based face appearance, described below.

Run `node --test verify-skin-tone.mjs` for light/medium/dark samples, clothing/background rejection, direct sampling, lighting disagreement and texture-detail/garment preservation. DOM checks cover automatic application, manual correction retention and draft colour restore. The real GLB export check also exercises skin recolouring and verifies the exported image uses the new texture. Live browser visual QA remains unavailable in this environment.

## Face likeness (Preview 10)

Choose a base, add an optional sharp portrait in **Face likeness**, then select **Match my face**. Without a portrait the same button tries the front body photo, but distant faces will need a closer image. **Inspect face** zooms in; **Remove face match** restores the base. Face matching is separate from body analysis so its model download does not slow measurement inference.

A separate classic worker lazily loads the bundled Google MediaPipe Face Landmarker (about 3.7 MB) on CPU. It requires one frontal face, at least 140 pixels of facial width, enough eye detail, a level head and lips gently closed. These are quality heuristics, not a guarantee of likeness. Large smiles/open mouths are rejected because the base mouth is neutral.

Detected visible features guide a feathered portrait projection into the real head UV atlas at 2048px. A local interpolation of landmark offsets adjusts the front facial surface by at most 12 mm in the 175 cm rest model; the body fitting stage then scales it with height. Eyes, lips and cheeks are approximations; hair, back of head, unseen skin and depth remain based on the selected model. The base eyebrow mesh is hidden during face projection to avoid duplicated brows. This is not photogrammetry or a 100% scan.

Face images, landmarks and texture pixels remain in memory. Drafts/JSON record that a face approximation was applied but do not save the portrait or landmark data. Restoring a draft requires adding the portrait again. GLB and PNG exports include the applied portrait-derived appearance. Changing the selected base removes the face fit so it can be matched to the new head.

`build-face-maps.py` builds generic lookup maps using NumPy, SciPy and Pillow. Its references in `source-assets/face-reference` come from native face inference on frontal software renders of the bundled CC0 base heads; no person's photo is bundled. To regenerate references, render `qa-render-human.py` with `--face`, then run `qa-native-face.py` in the Python MediaPipe environment. The lookup maps contain atlas pixel locations, generic landmark triangle IDs, quantized barycentric weights and feather opacity.

Validation:

- `node --test verify-face.mjs`: face count, framing/size, tilt, neutral mouth, both real atlas lookup maps and pixel projection boundaries.
- `node --experimental-vm-modules verify-app.mjs /path/to/temporary-packages`: portrait upload, matching, close-up, removal, privacy metadata and draft reset, using mocked inference/rendering.
- `node --experimental-vm-modules verify-face-export.mjs /path/to/temporary-packages`: actual native-detected neutral reference portrait, actual head atlas projection, bounded head offsets, texture removal and embedded GLB export. Optional portrait and native landmark JSON paths can follow the package path.
- `qa-native-face.py <images...>`: actual native model detection. Google's official test portrait was also checked; its open-mouth smile is rejected by the neutral-expression rule.

Head previews use a software rasterizer, not browser screenshots. Browser visual QA remains unavailable; checks do not establish identity accuracy or mobile-browser performance.

## Image-based shirt fitting (Preview 11)

**Try on a shirt** accepts a front product photo and an optional back photo, each JPG/PNG/WebP up to 15 MB. Use the shirt alone on a plain background. A background-contrast heuristic estimates the crop; review or correct its percentage bounds. This heuristic does not reconstruct garment topology or infer physical dimensions. Edge-connected background pixels are replaced with the sampled fabric colour while enclosed print detail is preserved.

Choose one of three actual CC0 garment meshes: crew-neck T-shirt, polo or long-sleeve top. Enter chest circumference, hem circumference, shoulder width, high-shoulder-to-hem length and shoulder-seam-to-cuff sleeve length in centimetres. Circumferences are flat width multiplied by two. Size labels such as S/M/L are intentionally insufficient because brands differ. Photo pixels alone do not establish scale.

The shirt is a separate Three.js mesh with front/back image materials, sleeve topology and neckline/collar geometry. It follows the current avatar, entered garment dimensions and A-pose. Missing back design becomes a sampled solid colour, never a copied front logo. Cloth normals are smoothed across UV seams. The fitter first rejects chest, shoulder or hem sizes that are too small for the body. A selected knit assumption permits up to 6% negative circumference ease and is explicitly labelled as a stretch assumption. Radial torso and arm clearance reduce visible skin intersections; material clearance corrections are surfaced as review advice.

This is an approximate geometric fitting preview, not cloth simulation, a validated size recommendation or a full garment reconstruction. It cannot recover hidden cut/seams, exact print placement, fabric stretch, thickness or drape from a front image. Supported clothing now includes the three shirt templates and a sleeveless / A-line frock template (see Preview 14 below). User images remain in memory; drafts/JSON keep entered garment data but no clothing photo. Restore requires reapplying a photo. GLB and PNG downloads include the visible shirt appearance. Changing body measurements refits the current shirt; an incompatible size hides it with an explicit warning. Changing garment settings removes the previous shirt until it is applied again.

Rebuild with `python3 build-shirt-assets.py` (NumPy/Pillow). Sources, licenses and authors are in `ASSET-SOURCES.md`. This builder reuses this project's human fitting preparation, not MakeHuman program code. It emits about 1.6 MB of subdivided geometry, fitting weights and calibration data; image textures are generated locally at runtime.

Checks:

- `node --test verify-garment.mjs`: entered fit constraints, knit allowance, crop ambiguity, enclosed print preservation, real meshes for both body bases and size-driven geometry changes.
- `node --experimental-vm-modules verify-app.mjs /path/to/temporary-packages`: clothing upload, manual values, application, rejected undersize and draft restoration with mocked rendering.
- `node --experimental-vm-modules verify-garment-export.mjs /path/to/temporary-packages`: real Three.js shirt meshes, generated graphic test image, all three styles, body/garment GLB export with separate front/back textures, and automatic hiding after an incompatible body change. Generated checks do not prove real garment accuracy.

Software rasterizer previews inspect actual model geometry and image projection. They are not browser screenshots. Live browser visual QA remains unavailable.

## Shirt detail cleanup (Preview 12)

Crop estimation now keeps the largest foreground object, rejects a narrow hanger above the shoulders, and trims detached marks and bright lower shadows. Checkerboard-style light backgrounds are treated as background. Crop percentages remain editable for ambiguous images.

**Clean print** is the default for centred graphic T-shirts. It transfers the original central artwork onto a clean fabric base, excluding photographed necklines, outer borders and sleeve background. A hysteresis mask expands from bright/coloured ink and retains enclosed dark ink so black outlines are not erased. This mode is intended for central artwork; select **Full fabric photo** for all-over or off-centre patterns. Full-photo mode retains interior colour/pattern with neckline and edge cleanup. Neither mode reconstructs unseen garment detail.

Shirt textures are 2048px with high-quality source sampling and 8× requested anisotropy; source uploads retain up to 2400px. This preserves available source information without claiming to create missing high-resolution detail. Lower specular/sheens reduce grey glare on dark fabric. Added print scale and vertical-position controls let the user align the design after inspection. Inspect shirt fits the camera to the actual garment so print detail can be reviewed close up. A template note explicitly distinguishes crew-neck from a polo collar/placket.

Lower hem vertices are stabilised after fitting to prevent adjacent proxy weights creating pointed hem artifacts. This remains geometric fitting rather than fabric simulation.

Regression checks include hanger/watermark exclusion, checkerboard cleanup, white print and enclosed black ink retention, and removal of duplicated neckline/white borders. The supplied black graphic T-shirt image was exercised locally through crop, 2048px texture generation, actual 3D geometry and textured GLB export. It is not bundled in the site or committed. The optional source-image argument to `verify-garment-export.mjs` reproduces this check; software-rasterized output is not a live browser screenshot.


## Sleeve alignment repair (Preview 13)

Shirt arms now use the avatar's actual shoulder/elbow/wrist frames instead of building a second arm skeleton from garment shoulder width. A sleeve-length mapper follows the two-segment arm chain, ending at the wrist when entered sleeves are longer than the arm, with a visible note that excess fabric is not simulated. Extra garment shoulder width stays an approximate ease input; it no longer moves the sleeves away from the wearer. The arm envelope follows the same rig and excludes finger length from cuff radius. A smoothed shoulder clearance field prevents the body breaking through the shoulder caps. Lower hems are constrained to a continuous ellipse using the entered circumference to remove flared spikes. Camera rotation stays above the ground for natural inspection.

Regression checks include the reported feminine body at height 148, shoulder 31.5, chest 71.5, waist 56, hips 77.5, arm 39.5 and inseam 58 cm, with an oversized 54 cm sleeve. Native textured export and front/back software renders cover this case; they are not live-browser visual checks. `verify-garment-export.mjs <packages> <shirt-image> small` reproduces that profile. The pure mapper check verifies the cuff follows the bent arm extension and remains independent of garment shoulder width.


## Frock fitting (Preview 14)

The clothing panel now supports **Shirt / top** and **Frock / dress**. Frocks use a separate CC0 sleeveless shift mesh, with straight or A-line skirts controlled by the entered hem circumference. Choose the template closest to the garment; other cuts, sleeves and unseen construction are not reconstructed. A full-fabric-photo mode is selected for dresses so all-over patterns can be retained. Front and optional back photos, editable crop, local-only image processing, camera inspection and textured GLB export work for both categories.

Enter actual garment bust, waist, hip and hem **circumferences** plus high-shoulder-to-hem length in centimetres. Flat widths must be multiplied by two. Dress fit checks each body circumference independently, permits at most 6% negative ease only for the explicit knit assumption, and rejects floor-reaching length, above-hip length and hems narrower than the chosen template supports. Shirt sleeve/shoulder fields are disabled and excluded from dress profiles. Drafts retain category/style/measurements but never photos. Switching categories clears the applied garment; reapplying checks all active values. Body edits refit or hide incompatible clothing.

The skirt surrounds both legs continuously. Cross sections are scaled using the entered garment measurements, hip/waist positions follow the avatar, and length changes extend the skirt below the hips. A body clearance envelope reduces torso/leg intersections, and seams are welded after fitting. These are geometric approximations: clearance can alter the displayed circumference, and no pattern sewing, fabric physics, calibrated size recommendation or 100% accuracy is claimed. Use measured garments and real fitting validation for commercial sizing decisions.

Rebuild assets: `python3 build-dress-assets.py`. The separate dress geometry is about 2 MB and fetched only when a frock is applied. Sources are documented in ASSET-SOURCES.md.

Validation: `node --test verify-dress.mjs` covers independent bust/waist/hip constraints, length/hem limits, real geometry on both bases, skirt skinning, welded seams, length/hem changes and narrow-strapped crop retention. `verify-app.mjs` covers category switching, active fields, frock application, size rejection and draft restoration. `node --experimental-vm-modules verify-dress-export.mjs /path/to/temporary-packages` exercises the production Three.js geometry/material pipeline and GLTFExporter, embeds front/back textures and verifies incompatible-body hiding. Native software renders inspect front/back surfaces; live browser/device visual QA remains unavailable.


## Original artwork extraction (Preview 15)

The old Clean print heuristic operates on flat product photos; it can copy a model’s face, limbs and background when applied to a worn-garment photograph. Each front/back photo now has an explicit **Garment alone / flat photo** or **Worn by a model** source selector. A local colour/component heuristic suggests a model-photo source and a rectangular light print panel, but every artwork selection needs manual confirmation. It is a heuristic, not person segmentation or a claim to understand every garment. Model-photo sources use **Original artwork** mode.

Original artwork takes four clockwise photo corners (top left, top right, bottom right, bottom left), with clickable photo coordinates and keyboard-editable percentages. A straightened preview shows exactly the selected panel before **Use selected artwork**. A projective transform samples only source pixels inside the quadrilateral with bilinear interpolation. Thin-line mask closing is used only for corner suggestions; it does not redraw, threshold, recolour or erase the design. This retains black ink and the complete upper/lower border, unlike the previous central-colour heuristic. There is no AI re-generation of the artwork. Source resolution, occlusion, folds and watermarks remain limits.

The selected panel is placed on a clean, adjustable fabric colour. Front and back panels stay separate; a missing back stays solid. Print width, optional height and distance below the shoulder are in centimetres; zero height preserves the observed panel aspect ratio. Physical placement is mapped from the fitted 3D surface rather than the rest-pose photo rectangle so the print does not stretch with a longer dress. Oversized or out-of-bounds placement is rejected. The selected panel only replaces the print; it does not reconstruct the photographed neckline, sleeves or sewing pattern. The existing dress template is still sleeveless / A-line.

Changing corners revokes confirmation and clears the applied garment. Model-photo sources cannot use the full-photo or old clean-print paths. Both uploaded sides must be confirmed before applying Original artwork. Drafts retain selection/placement metadata without pixels, and restoring revokes selection confirmation. All image processing remains in the browser. No uploaded photograph or derived user artwork is bundled.

Validation: `node --test verify-artwork.mjs` exercises bounded source sampling, original corner values, invalid quadrilateral rejection, print aspect/placement and uncertain blank input. `verify-app.mjs` adds source-mode guards, per-side confirmation, re-confirmation after edits, physical print settings and safe draft restore. `node --experimental-vm-modules verify-artwork-export.mjs /path/to/packages /path/to/model-photo` reproduces the reported front-photo case using the real Three.js renderer adapter and GLTFExporter, checks that the selected panel excludes face/legs and includes the upper border, and exports original-pixel textures in the GLB. Native software-rendered QA shows the corrected print placement; it is not a live browser screenshot. Browser/device visual QA remains unavailable.


## Photo analysis crash recovery (Preview 16)

The reported browser displayed Emscripten’s raw `Aborted(). Build with -sASSERTIONS` error. Inspection found a recovery gap: worker inference errors retried on the main thread, but failures of that main-thread task left its failed WASM instance attached to the client. A later Analyze action could reuse that same task. The screenshot alone does not establish the original WASM crash cause.

Runtime inference failures now discard the failed task even when its `close()` throws, then attempt one fresh CPU-compatible task using a 512px input limit and segmentation output disabled. This mask-free safe mode returns approximate landmark-based shoulder/limb ratios and explicitly leaves chest, waist and hips missing for manual entry; it does not fabricate silhouette measurements. Normal inference uses at most 768px. If that retry also fails, both backend and readiness promise are cleared; a subsequent click starts a fresh task rather than reusing an aborted instance. Failed photo promises are not cached. Successful numeric results remain reusable, and `PhotoInputError` validation does not reset a healthy engine or trigger a runtime retry. Worker runtime failures also clear their engine promise.

The pose result callback consumes mask data while MediaPipe guarantees its lifetime, catches application validation errors there, and throws them after the callback returns. The app keeps its busy controls recoverable, resets failed runtime state and shows actionable retry/manual-entry guidance rather than Emscripten build flags. Original error details remain in the developer console/cause. Body upload instructions distinguish front/90-degree side body photos in fitted clothing from shop garment/model photos, which belong in the clothing panel. Existing body values are preserved after an error; no estimated measurements are fabricated to mask a failure.

Verification: `node --experimental-vm-modules --test verify-analysis.mjs` covers 21 cases including an aborted main task whose close also throws, repeated abort followed by a fresh successful request, preserved photo errors, input downscaling and deferred callback validation. `verify-app.mjs` injects the reported abort message, verifies recovery of buttons/photo inputs, excludes the raw build flags from the displayed message, and retries successfully. `qa-native-inference.py --max-side 512` processed the two reported clothing/model photographs with the bundled CPU model and the production measurement reader without crashing; the back/angled reference still produces feet/framing review advice. Those native results do not validate body accuracy from loose clothing and do not reproduce the browser WASM runtime. Live browser/device crash reproduction remains unavailable.

MediaPipe callback mask lifetime reference:
https://developers.google.com/edge/api/mediapipe/js/tasks-vision.poselandmarker


## Mouse-based artwork selection (Preview 17)

The sequential corner dropdown and eight X/Y percentage inputs are removed. **Select design with mouse** (or clicking the clothing photo) opens a large photo selection dialog. Drag anywhere with **Draw new box** to draw a rectangle in either direction. **Adjust / move** lets each corner be pulled independently to match perspective, while dragging inside translates the whole selection. **Move photo**, Fit photo, Zoom to design and a zoom slider provide close inspection without changing the crop coordinates. Touch uses the same pointer events and pointer capture. Keyboard users can focus a handle and move it with arrows (Shift moves ten pixels).

A live straightened preview and width × height readout describe the selected photo pixels. They do not claim physical centimetres without a known measurement; measured print dimensions remain separate. No image redraw or generative approximation is introduced. Cropping and 3D texture projection still use the original artwork pipeline. Front and back selections remain independent. The older clean-print scale sliders are hidden in Original artwork mode.

Edits remain a dialog draft until **Use this design**, which confirms the view and clears stale fitted clothing for re-application. Cancel and Escape preserve the previous selection/applied garment. Degenerate rectangles are rejected, corner crossing is prevented, moving is bounded to the photo, and pointer cancellation restores the pre-gesture draft. Pointer coordinates are resolved against the actual photo bounds at the current zoom/scroll. Uploading/replacing a photo cancels its active editor.

Validation: `node --test verify-artwork-selection.mjs verify-artwork.mjs` covers reverse-direction boxes, photo coordinates at zoom/scroll, separate handles, moving bounds, invalid corners and source sampling. `verify-app.mjs` exercises DOM pointer events for drawing and corner dragging, pixel dimensions, confirmation, cancellation, re-application and front/back independence while retaining the existing body/clothing/error-recovery checks. Browser visual QA remains unavailable; DOM interaction checks are not a live browser test.


## Avatar base selection synchronization (Preview 18)

The reported UI showed Feminine selected while Analyze still required choosing Masculine or Feminine. The previous app only copied the selection into state in an `onchange` handler, so browser-restored values or values chosen before the module finished starting could remain invisible to validation. A DOM regression reproduces a visible Feminine choice set without dispatching change.

The selector’s current valid value now synchronizes the avatar base on input/change, page restoration/focus, status refresh and before analysis, confirmation, portrait matching, profile saving and clothing checks. It never chooses a base from uploaded photos. Blank/invalid selection still requires an explicit choice, and base changes invalidate review/face projection as before. A valid choice clears only the stale base-choice warning. Draft restore explicitly selects either its stored base or the empty placeholder, avoiding loops that left a misleading selected option.

`node --experimental-vm-modules verify-app.mjs /path/to/packages restored` also starts with a pre-restored Feminine DOM value, then runs the complete form/clothing/selector/error-recovery integration checks. Cases cover selection without an event before Analyze, input-only selection, page/focus restoration, clearing selection, stale warning removal, draft-without-base and saving the visible choice without change. These DOM tests pass; live browser visual verification remains unavailable.


## Captured button rows and garment details (Preview 19)

The reported blue button-front frock only showed its selected embroidery panel; buttons were outside that crop and the previous renderer painted plain fabric there. Original artwork now has separate selections for **Print / embroidery** and **Buttons & centre strip** on each uploaded side. **Select buttons strip** opens the existing mouse selector for the complete row, preserving visible source buttons, stitching and placket pixels. Changing the print preserves the selected row. Removing a row leaves the print intact. Drafts keep metadata only and require reselecting photo details after restore.

The row is composited as a second source-pixel patch, with light boundary feathering so cloth patch edges blend without thresholding away the buttons/ink. **Keep the print beside the buttons as in the photo** uses the two selections’ relative positions and proportions instead of recentering side embroidery. The button-row length sets the image scale; enter its measured length for physical sizing. Defaults (60cm row length, 18cm below the shoulder, width inferred from the selected strip’s aspect) are preview settings, not measurements inferred from a photo. Manual print placement remains available by disabling the link. Both front and back remain separate.

A bounded connected-component heuristic finds contrasting brown/neutral button candidates inside the user-selected row. It rejects large skin/background regions and reports its detected count. Original strip pixels remain visible even if individual buttons cannot be detected. **Show detected raised 3D buttons** adds small source-textured button discs on the actual fitted cloth triangle surface. Detection is colour/contrast dependent and is not complete garment reconstruction. Collars, sleeves, hidden cut, fabric physics and exact sizing still depend on the template and supplied measurements. The normal garment fit eligibility checks are unchanged.

Pure checks in `verify-garment-details.mjs` cover distinct button rows, side-print position, physical placement bounds and front/back surface projection. `verify-app.mjs` exercises separate mouse selection, linked-control state, preserving print/row selections, removal, metadata-only drafts and reset after restore. `node --experimental-vm-modules verify-button-details-export.mjs /path/to/packages /path/to/blue-frock-photo` exercises the reported image through the actual extraction/material/geometry/export pipeline: all eight visible buttons are captured and all eight have raised geometry, side embroidery remains beside the row, and the GLB embeds the button mesh and its source atlas. Native front/angled software renders inspect these results; they are not live-browser screenshots. No user photograph, atlas or generated QA asset is bundled in the site.


## Measured frock sleeves (Preview 20)

Frocks now support sleeveless, short, ¾ and long sleeve choices. The three sleeved choices use one connected CC0 collared mesh with its shirt-tail boundary levelled and its lower torso extended to the measured dress hem. A second subdivision gives the stretched skirt and elbow enough vertices. Upper torso, shoulder and arm clearance reuse the shirt fitter; skirt sizing excludes arm vertices and blends into the bodice. Sleeve cuffs follow the actual avatar shoulder/elbow/wrist chain, with a wrist cap for extra-long fabric. This remains a geometric preview, without cloth drape or reconstructed hidden cuts.

Choosing a sleeve style supplies a clearly labelled approximate preset (35%, 75% or 98% of avatar arm length). The sleeve field is shown only for sleeved frocks; enter the real shoulder-seam-to-cuff centimetres to override the preset. Sleeve lengths are not inferred as physical measurements from a photograph. The garment profile/draft preserves the selected style and measurement. Existing source print, separate centre strip and raised buttons work on all four frock choices and remain included in avatar GLB exports.

Verification covers real meshes on both bases, short/¾/long cuffs on 175cm and 148cm avatars, seam continuity, hem/length changes, invalid sleeve inputs, DOM preset/measurement/draft behavior, and all eight source buttons in each exported frock. Front, rear and angled native software renders inspect garment clearance. Live browser visual QA remains unavailable.


## Automatic print and button extraction (Preview 21)

Uploading either garment side now starts automatic on-device analysis. The existing MediaPipe Pose Landmarker locates a single person's shoulders, hips and arm paths. The background worker then searches the constrained garment area for contrasting print components and a coherent button row, using source pixels at a bounded 1024px resolution. This is pose-assisted computer vision, not a trained semantic garment reconstruction model or a remote vision API. It cannot promise every print, button, collar or hidden detail on arbitrary photographs. No paid API, backend image upload or new model download was added. Existing model/WASM caching, worker fallback and runtime recovery remain in use.

Confidently located details are ready to apply immediately; mouse cropping and per-view confirmation are no longer mandatory. A separate automatic-status card appears above each clothing image. Original buttons, placket and embroidery pixels remain independent, and all detected button points are carried through to raised 3D geometry instead of being rediscovered from a narrow manual crop. Optional **Adjust detected design** / **Adjust detected buttons** controls remain for corrections. Manual edits invalidate automatic placement; detecting again restores it. Drafts preserve metadata only and require reuploading the photo.

Button-row candidates require coherent alignment, spacing, colour and size. The candidate set is bounded before the line search. Horizontal watermark candidates are rejected, the fitted strip encloses every detected button and terminates near the last button, and dense rectangular artwork uses robust edge fitting to keep its bottom border. Plain garments do not receive invented buttons or a placeholder print. Uncertain detections show retry/clearer-photo guidance without confirming an arbitrary crop; model-photo classification prevents falling through to full-photo projection after an AI failure.

Automatic placement estimates photo scale from the garment's detected shoulder-to-hem span and the entered real garment length. The print stays beside the button row as photographed. Front/back physical layouts remain independent. These are photo-based placement estimates, not exact measurements inferred from pixels. For a button-front frock with usable arm visibility, sleeve coverage can suggest the matching short/¾/long collared template, including when clothing type is selected after upload. Entered sleeve centimetres remain authoritative. Hidden cuts and fabric physics still depend on the template.

Verification: actual native inference with the bundled model on the two supplied source photographs provides the landmark input for `verify-garment-auto.mjs`. It detects all eight blue-frock buttons, the side embroidery and ¾ sleeve coverage without any supplied crop coordinates; the previous black frock print is also found, with no phantom button row. All eight button centres and their radii are enclosed. Plain-colour negative cases return no details. The production pose-engine callback path is covered by the analysis suite; garment analysis does not produce body circumferences. DOM integration covers automatic upload, immediate application without the crop dialog, re-detection, actual-length scaling, clothing-type changes after upload, optional manual corrections and metadata-only draft restore. `verify-button-details-export.mjs /path/to/packages /path/to/blue-photo auto` verifies all eight raised buttons in actual collared-frock meshes and exported GLBs. Native front/angled software renders inspect the final result. These are not live browser/device tests; browser visual verification remains unavailable.

Pose model task output reference: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker


## Source print isolation and short round-neck frocks (Preview 22)

The reported red dress exposed three different failures: a rectangle copied neckline skin around the butterfly, a small logo could lose its dark final letter, and stretching a polo lower torso introduced large rings in the skirt. Automatic print patches now isolate connected fabric and border-connected exposed skin, retain enclosed source ink and preserve non-rectangular prints without forcing trapezoid corners. The search includes wider artwork and dark neutral ink. This remains local colour/component processing guided by pose landmarks, not semantic garment recognition. Complex backgrounds, low contrast, folds and watermarks can still require correction.

A separate CC0 crew-neck mesh supplies short, three-quarter and long round-neck frock choices. Automatic front-photo sleeve coverage can choose these without a button row; button-front photos keep the collared options. Raised/obscured wrists no longer discard usable upper-arm coverage. Measured sleeves remain authoritative; a new photo resets previous-photo automatic sleeve presets. A visible back-neck skin region supplies a bounded opening-depth estimate for the round-neck template. This is a geometric approximation, not reconstructed sewing patterns.

Sleeved lower sections use continuous measured ellipse sections, a level open hem and bounded smoothing around the upper proxy surface. They do not stretch shirt folds into skirt rings. Real measured length still determines the hem. A photo proportion card shows an approximate length/hem location and an explicit **Use photo length estimate** action; it never silently overwrites the entered length. Print scale can use garment chest and the observed torso span so changing only skirt length does not enlarge the logo or butterfly. Without chest calibration it falls back to the original length-based estimate.

Validation includes native CPU pose inference on IMG_9977 and IMG_9976, the 1024px production detection path, both original-pixel patches, real round-neck geometry, measured skirt/arm fitting and textured GLB export in `verify-red-dress.mjs /path/to/temporary-packages`. Front/back CPU rasterizations inspect positioning and removal of neckline skin/rectangular backgrounds. DOM checks cover automatic choice of round-neck sleeves, photo-length opt-in, per-side detail isolation and preservation of calibrated print scale. Existing blue-button and black-print photo cases, geometry and analysis-recovery checks remain covered. Browser access was unavailable in this session; native and DOM checks are not live device/browser verification. User photos and generated QA artifacts remain ignored and are not deployed. No paid API or external photo upload was added.


## Clothing category and restored form synchronization (Preview 23)

The reported screen showed Frock / dress selected while the shirt template list, shoulder field and Shirt length label remained visible. The browser can restore a select value without dispatching change, while validation was already reading that restored category. The missing dress waist was therefore validated behind the shirt form.

The clothing controller now reconciles the visible category and valid template before form status updates, measurement reads and Apply. It also handles input-only category changes; existing page-show/focus status updates reconcile restored controls. Dress bust/waist/hips/hem/length and the applicable sleeve field are shown with their matching limits, while shirt-only fields are hidden and excluded. It clears incompatible applied clothing, preserves uploaded photos and entered values, and does not fabricate missing measurements. Existing manual/category/draft and automatic-detail flows remain in use.

Apply validates the active visible fields first, highlights all invalid active inputs with aria-invalid and focuses/scrolls to the first one. Hidden fields cannot retain validation highlights or cause a category-specific failure. Restored sleeve styles reveal their measurement without silently replacing an entered value.

`verify-app.mjs` reproduces the exact Frock selection without a change event, hidden waist, old crew template and invalid shirt-only values. It also checks input-only changes, page-show/focus restoration, active sleeve limits and startup restoration with the `restored` argument. The reproduction failed against Preview 22 and passes with this fix. These are DOM integration checks, not live browser/device verification. Geometry and AI processing are unchanged.
