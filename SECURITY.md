# Security and privacy status

This repository contains a static avatar/virtual try-on prototype. A private GitHub repository limits source visibility; it does not secure a deployed storefront or make this prototype production-ready.

## Current data flow

- Uploaded body, portrait and garment images are processed in the browser. The current application does not upload them to an image-analysis backend.
- Saved drafts use browser localStorage for measurements, appearance and selection metadata. Drafts do not save uploaded image files. Other people using the same browser profile may be able to access those drafts.
- Exported GLB/PNG files can contain image-derived facial and garment details. Measurement JSON contains the profile data selected for export.
- Models and WASM assets are downloaded and cached on the device. Google Fonts requests and hosting requests still reach their respective providers; local image processing does not mean zero external network traffic.
- Qwen/SAM hosting and paid vision APIs are not connected. Adding either requires updating the actual data flow, consent and privacy notice before enabling external image uploads.

## Repository handling

Do not commit credentials, environment secrets, customer photographs, customer measurement records or generated QA exports. Local `.env` files, private key files, `qa-output/` and `output/` are ignored. The generic face-reference landmarks and bundled avatar textures come from generic CC0 assets, not customer photographs; see ASSET-SOURCES.md.

If a real credential is ever committed, revoke/rotate it and remove it from repository history. Adding it to `.gitignore` alone does not remove a tracked secret.

## Store (store/)

The store implements server-side validation and pricing, signature-verified payment callbacks (PayHere MD5 signature, Koko RSA), hosted payment pages (no card data on our server), an admin panel with scrypt password hashing, strict session cookies, CSRF tokens and lockout, a strict CSP, and re-encoded uploads. Customer orders, including custom measurements, are stored in `store/data/` (git-ignored) and sent to the owner's WhatsApp as a PDF. See store/README.md → Security summary. Store policy pages live in `store/tools/pages/` and must be reviewed by the business owner before launch.

## Before launching ecommerce

Implement and verify authentication, server-side authorization and validation for any accounts/admin APIs, keep API credentials on the server, and use a payment provider's hosted/tokenized flow. Define retention, deletion, access and consent for any stored photos/measurements. Publish a privacy policy that matches the final business, hosting, analytics, payment and AI providers and actual processing practices.

This document records implementation boundaries. It is not a completed customer privacy policy, security audit or claim of regulatory compliance.
