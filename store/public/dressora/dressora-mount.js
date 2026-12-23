/**
 * Puts the WordPress "Try Fiton With Dressora" button on a Tuutoo product page.
 * Call this once, after product.js has written the #info column.
 *
 *   import { mountDressora } from '/dressora/dressora-mount.js';
 *   mountDressora({ product: p, getSize: () => state.size, getColor: () => state.color });
 */

function esc(value) {
	return String(value || '').replace(/[&<>"']/g, (ch) => ({
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;',
	}[ch]));
}

function popupHtml(name, garmentSrc, logo, wordmark) {
	const garment = garmentSrc ? `
					<div class="ai-fit-checker__garment">
						<img src="${esc(garmentSrc)}" alt="" class="ai-fit-checker__garment-img" width="72" height="96" />
						<div class="ai-fit-checker__garment-copy">
							<span class="ai-fit-checker__garment-kicker">This piece</span>
							<strong>${esc(name)}</strong>
						</div>
					</div>` : '';
	const mark = logo
		? `<span class="ai-fit-checker__launch-mark"><img src="${esc(logo)}" alt="" class="ai-fit-checker__launch-logo" width="72" height="72" /></span>`
		: `<span class="ai-fit-checker__launch-word">Dressora</span>`;
	const word = wordmark
		? `<img src="${esc(wordmark)}" alt="" class="ai-fit-checker__wordmark" width="441" height="94" />`
		: (logo ? `<span class="ai-fit-checker__brand-mark"><img src="${esc(logo)}" alt="" class="ai-fit-checker__brand-logo" width="84" height="84" /></span>` : '');

	return `
		<div class="ai-fit-checker ai-fit-checker--popup" id="ai-fit-checker-overlay">
			<div class="ai-fit-checker__dialog" id="ai-fit-checker-dialog" hidden role="dialog" aria-modal="true" aria-labelledby="ai-fit-checker-dialog-title">
				<div class="ai-fit-checker__dialog-backdrop" data-dressora-close tabindex="-1" aria-hidden="true"></div>
				<div class="ai-fit-checker__dialog-panel">
					<button type="button" class="ai-fit-checker__dialog-close" id="ai-fit-checker-dialog-close" data-dressora-close aria-label="Close"><span aria-hidden="true">&times;</span></button>
					<div class="ai-fit-checker__header">
						<p class="ai-fit-checker__eyebrow">Virtual try-on</p>
						${word}
						<h3 class="ai-fit-checker__title ai-fit-checker__sr" id="ai-fit-checker-dialog-title">Dressora</h3>
						<p class="ai-fit-checker__subtitle">${esc(name)}</p>
					</div>
					${garment}
					<div class="ai-fit-checker__body">
						<ol class="ai-fit-checker__steps" aria-label="Try-on steps">
							<li>Photo</li>
							<li>Fit</li>
							<li>Look</li>
						</ol>
						<div class="ai-fit-checker__recents" id="ai-fit-checker-recents" hidden>
							<p class="ai-fit-checker__recents-label">Use a recent fit</p>
							<p class="ai-fit-checker__recents-note">Saved only on this device. Removed after one hour.</p>
							<div class="ai-fit-checker__recents-row" id="ai-fit-checker-recents-row"></div>
						</div>
						<label class="ai-fit-checker__dropzone" id="ai-fit-checker-dropzone">
							<input type="file" id="ai-fit-checker-file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" class="ai-fit-checker__file-input" />
							<span class="ai-fit-checker__dropzone-inner">
								<span class="ai-fit-checker__upload-icon" aria-hidden="true">
									<svg width="40" height="40" viewBox="0 0 24 24" fill="none">
										<path d="M12 16V4M12 4L8 8M12 4l4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
										<path d="M4 14v4a2 2 0 002 2h12a2 2 0 002-2v-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
									</svg>
								</span>
								<span class="ai-fit-checker__dropzone-text">Drop your photo here or <strong>browse</strong></span>
								<span class="ai-fit-checker__dropzone-change">Change photo</span>
								<span class="ai-fit-checker__dropzone-sub">Full-body photo gives the best results.</span>
							</span>
						</label>
						<p class="ai-fit-checker__privacy">Your photo is sent to Dressora only to make this try-on, and is deleted from our server within about 15 minutes. <a href="/privacy.html" target="_blank" rel="noopener">Privacy policy</a></p>
						<p class="ai-fit-checker__preview-wrap" id="ai-fit-checker-preview-wrap" hidden>
							<img src="" alt="" class="ai-fit-checker__preview" id="ai-fit-checker-preview" />
						</p>
						<p class="ai-fit-checker__message" id="ai-fit-checker-message" role="status" aria-live="polite"></p>
						<div class="ai-fit-checker__result-wrap" id="ai-fit-checker-result-wrap" hidden>
							<strong class="ai-fit-checker__result-label ai-fit-checker__sr"></strong>
							<div class="ai-fit-checker__compare" id="ai-fit-checker-compare">
								<div class="ai-fit-checker__compare-stage" id="ai-fit-checker-compare-stage">
									<div class="ai-fit-checker__result-stage">
										<img src="" alt="" class="ai-fit-checker__result" id="ai-fit-checker-result" />
										<span class="ai-fit-checker__compare-tag ai-fit-checker__compare-tag--after">After</span>
									</div>
									<div class="ai-fit-checker__compare-before">
										<img src="" alt="" class="ai-fit-checker__compare-before-img" id="ai-fit-checker-before" />
										<span class="ai-fit-checker__compare-tag ai-fit-checker__compare-tag--before">Before</span>
									</div>
									<span class="ai-fit-checker__compare-bar" aria-hidden="true"></span>
									<input type="range" id="ai-fit-checker-compare-range" class="ai-fit-checker__compare-range" min="0" max="100" value="50" aria-label="Drag to compare before and after" />
								</div>
								<div class="ai-fit-checker__compare-modes" role="group" aria-label="Before and after">
									<button type="button" class="ai-fit-checker__compare-btn" data-compare="before">Before</button>
									<button type="button" class="ai-fit-checker__compare-btn is-on" data-compare="split">Compare</button>
									<button type="button" class="ai-fit-checker__compare-btn" data-compare="after">After</button>
								</div>
								<button type="button" class="ai-fit-checker__save" id="ai-fit-checker-save">
									<svg class="ai-fit-checker__save-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
										<path d="M12 4v10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
										<path d="M8 11l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
										<path d="M5 19h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
									</svg>
									<span class="ai-fit-checker__save-text">Save Your Fiton</span>
								</button>
							</div>
						</div>
						<button type="button" class="ai-fit-checker__submit" id="ai-fit-checker-submit" disabled>
							<span class="ai-fit-checker__submit-icon" aria-hidden="true">✦</span>
							<span class="ai-fit-checker__submit-text">Check My Fit</span>
						</button>
					</div>
				</div>
			</div>
			<div class="ai-fit-checker__modal" id="ai-fit-checker-modal" hidden role="dialog" aria-modal="true" aria-labelledby="ai-fit-checker-modal-title">
				<div class="ai-fit-checker__modal-backdrop" aria-hidden="true"></div>
				<div class="ai-fit-checker__modal-card">
					${wordmark ? `<img src="${esc(wordmark)}" alt="" class="ai-fit-checker__modal-wordmark" width="441" height="94" />` : ''}
					<h4 class="ai-fit-checker__modal-title" id="ai-fit-checker-modal-title" tabindex="-1"></h4>
					<div class="ai-fit-checker__modal-scan">
						<div class="ai-fit-checker__modal-scan-frame">
							<img src="" alt="" class="ai-fit-checker__modal-scan-img" id="ai-fit-checker-modal-preview" width="400" height="500" />
							<div class="ai-fit-checker__modal-scan-vignette"></div>
							<div class="ai-fit-checker__modal-scan-grid"></div>
							<div class="ai-fit-checker__modal-scan-lines"></div>
							<div class="ai-fit-checker__modal-scan-track">
								<div class="ai-fit-checker__modal-scan-sweep"></div>
								<div class="ai-fit-checker__modal-scan-beam"></div>
							</div>
							<div class="ai-fit-checker__modal-scan-hud">
								<span class="ai-fit-checker__modal-scan-hud-tl"></span>
								<span class="ai-fit-checker__modal-scan-hud-tr"></span>
								<span class="ai-fit-checker__modal-scan-hud-bl"></span>
								<span class="ai-fit-checker__modal-scan-hud-br"></span>
							</div>
						</div>
					</div>
					<p class="ai-fit-checker__modal-step" id="ai-fit-checker-modal-step" aria-live="polite"></p>
					<div class="ai-fit-checker__modal-progress" aria-hidden="true">
						<div class="ai-fit-checker__modal-progress-bar"></div>
					</div>
					<p class="ai-fit-checker__modal-hint" id="ai-fit-checker-modal-hint"></p>
				</div>
			</div>
		</div>`;
}

export function mountDressora({ product, getSize, getColor }) {
	if (!product || document.getElementById('ai-fit-checker-root')) return;

	const garment = product.tryOnImage || (product.images && product.images[0] && product.images[0].src) || '';
	const logo = '/dressora/Dressora_logo.png';
	const wordmark = '/dressora/Dressora_logo_full.png';

	if (!document.getElementById('dressora-css')) {
		const link = document.createElement('link');
		link.id = 'dressora-css';
		link.rel = 'stylesheet';
		link.href = '/dressora/dressora.css';
		document.head.appendChild(link);
	}

	const button = document.createElement('div');
	button.className = 'ai-fit-checker';
	button.id = 'ai-fit-checker-root';
	button.dataset.productId = product.slug || String(product.id || '');
	button.innerHTML = `
		<button type="button" class="ai-fit-checker__launch" id="ai-fit-checker-launch" aria-haspopup="dialog" aria-controls="ai-fit-checker-dialog" aria-expanded="false" aria-label="Try Fiton With Dressora">
			<span class="ai-fit-checker__launch-label">Try Fiton With</span>
			${logo ? `<span class="ai-fit-checker__launch-mark"><img src="${esc(logo)}" alt="" class="ai-fit-checker__launch-logo" width="72" height="72" /></span>` : '<span class="ai-fit-checker__launch-word">Dressora</span>'}
		</button>`;

	// Above the "please choose a size" message, so that message stays right on top of Add to bag.
	const buy = document.querySelector('#info #pdp-error') || document.querySelector('#info .buy-row');
	if (buy) buy.insertAdjacentElement('beforebegin', button);
	else document.getElementById('info')?.appendChild(button);

	document.body.insertAdjacentHTML('beforeend', popupHtml(product.name || '', garment, logo, wordmark));

	const cfg = {
		restUrl: '/api/dressora/try-on',
		statusUrl: '/api/dressora/try-on-status',
		productId: product.slug || String(product.id || ''),
		hasGarment: Boolean(garment),
		recentFits: true,
		watermarkUrl: '',
		watermarkOpacity: 0,
		i18n: {
			uploadHintHtml: 'Drop your photo here or <strong>browse</strong>',
			uploadSub: 'Full-body photo gives the best results.',
			button: 'Check My Fit',
			noGarment: 'This product has no main image yet. Add a featured image to use AI Fit Checker.',
			needPhoto: 'Please upload a photo of yourself.',
			working: 'Generating your try-on…',
			errorGeneric: 'Something went wrong. Please try again.',
			errorTimeout: 'The try-on is taking too long for this server. Please wait a moment and try again.',
			resultTitle: 'Your try-on',
			modalTitle: 'AI is working on your fit',
			modalImageAlt: 'Your photo being analyzed',
			modalHint: 'This usually takes about 10–20 seconds. Please keep this tab open.',
			processSteps: [
				'Analyzing your photo…',
				'Reading posture and proportions…',
				'Estimating body measurements…',
				'Matching the garment to your frame…',
				'Rendering your try-on…',
			],
		},
	};
	Object.defineProperty(cfg, 'size', {
		enumerable: true,
		get() {
			const picked = typeof getSize === 'function' ? getSize() : '';
			const size = String(picked || 'M').toUpperCase();
			return ['XS', 'S', 'M', 'L', 'XL', 'XXL'].includes(size) ? size : 'M';
		},
	});
	Object.defineProperty(cfg, 'color', {
		enumerable: true,
		get() { return typeof getColor === 'function' ? String(getColor() || '') : ''; },
	});
	window.aiFitChecker = cfg;

	const script = document.createElement('script');
	script.src = '/dressora/dressora.js';
	script.defer = true;
	document.body.appendChild(script);
}
