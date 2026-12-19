(function () {
	'use strict';

	function init() {
		var cfg = typeof aiFitChecker === 'undefined' ? null : aiFitChecker;
		if (!cfg) {
			return;
		}

		var root = document.getElementById('ai-fit-checker-root');
		var ui = document.getElementById('ai-fit-checker-overlay') || root;
		var launchBtn = document.getElementById('ai-fit-checker-launch');
		var dialog = document.getElementById('ai-fit-checker-dialog');
		var dialogClose = document.getElementById('ai-fit-checker-dialog-close');
		var dropzone = document.getElementById('ai-fit-checker-dropzone');
		var input = document.getElementById('ai-fit-checker-file');
		var previewWrap = document.getElementById('ai-fit-checker-preview-wrap');
		var preview = document.getElementById('ai-fit-checker-preview');
		var messageEl = document.getElementById('ai-fit-checker-message');
		var resultWrap = document.getElementById('ai-fit-checker-result-wrap');
		var resultImg = document.getElementById('ai-fit-checker-result');
		var beforeImg = document.getElementById('ai-fit-checker-before');
		var compareStage = document.getElementById('ai-fit-checker-compare-stage');
		var compareRange = document.getElementById('ai-fit-checker-compare-range');
		var saveBtn = document.getElementById('ai-fit-checker-save');
		var submitBtn = document.getElementById('ai-fit-checker-submit');
		var modal = document.getElementById('ai-fit-checker-modal');
		var modalStep = document.getElementById('ai-fit-checker-modal-step');
		var modalTitle = document.getElementById('ai-fit-checker-modal-title');
		var modalHint = document.getElementById('ai-fit-checker-modal-hint');
		var modalPreview = document.getElementById('ai-fit-checker-modal-preview');

		// Guard: if core elements are missing, stop silently.
		if (!root || !dropzone || !input || !submitBtn || !messageEl) {
			return;
		}

		var i18n = cfg.i18n || {};
		var processSteps = Array.isArray(i18n.processSteps) ? i18n.processSteps : [];
		var stepTimer = null;
		var stepIndex = 0;

		// ── i18n text injection ──────────────────────────────────────────────
		function setText(sel, key) {
			var el = ui.querySelector(sel);
			if (el && i18n[key]) {
				el.textContent = i18n[key];
			}
		}

		var hintEl = ui.querySelector('.ai-fit-checker__dropzone-text');
		if (hintEl) {
			hintEl.innerHTML = i18n.uploadHintHtml || 'Drop your photo here or <strong>browse</strong>';
		}
		setText('.ai-fit-checker__dropzone-sub', 'uploadSub');
		setText('.ai-fit-checker__submit-text', 'button');
		setText('.ai-fit-checker__result-label', 'resultTitle');

		if (modalTitle) { modalTitle.textContent = i18n.modalTitle || ''; }
		if (modalHint) { modalHint.textContent = i18n.modalHint || ''; }
		if (modalPreview && i18n.modalImageAlt) { modalPreview.setAttribute('alt', i18n.modalImageAlt); }

		var watermarkUrl = cfg.watermarkUrl ? String(cfg.watermarkUrl) : '';
		var watermarkOpacity = typeof cfg.watermarkOpacity === 'number' ? cfg.watermarkOpacity : parseFloat(cfg.watermarkOpacity || '0.18');
		if (!isFinite(watermarkOpacity)) { watermarkOpacity = 0.18; }
		watermarkOpacity = Math.max(0.02, Math.min(0.95, watermarkOpacity));

		if (watermarkUrl) {
			ui.classList.add('has-watermark');
			ui.style.setProperty('--ai-fit-watermark-opacity', String(watermarkOpacity));

			function cssUrlFromString(url) {
				return 'url("' + String(url).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '")';
			}

			function applyDirectWatermark(url) {
				ui.style.setProperty('--ai-fit-watermark-image', cssUrlFromString(url));
				ui.style.setProperty('--ai-fit-watermark-size', '180px');
			}

			function buildSpacedWatermarkTile(img) {
				var styles = window.getComputedStyle(ui);
				var gap = parseFloat(styles.getPropertyValue('--ai-fit-watermark-gap')) || 40;
				var maxLogo = parseFloat(styles.getPropertyValue('--ai-fit-watermark-max-logo')) || 96;
				var w = img.naturalWidth || 1;
				var h = img.naturalHeight || 1;
				var scale = Math.min(maxLogo / w, maxLogo / h, 1);
				var drawW = Math.max(1, Math.round(w * scale));
				var drawH = Math.max(1, Math.round(h * scale));
				var tileW = drawW + gap;
				var tileH = drawH + gap;
				var canvas = document.createElement('canvas');
				canvas.width = tileW;
				canvas.height = tileH;
				var ctx = canvas.getContext('2d');
				if (!ctx) {
					return null;
				}
				ctx.drawImage(img, 0, 0, drawW, drawH);
				try {
					return {
						dataUrl: canvas.toDataURL('image/png'),
						tileW: tileW,
						tileH: tileH
					};
				} catch (e) {
					return null;
				}
			}

			try {
				var pre = new Image();
				pre.decoding = 'async';
				pre.crossOrigin = 'anonymous';
				pre.onload = function () {
					var tiled = buildSpacedWatermarkTile(pre);
					if (tiled) {
						ui.style.setProperty('--ai-fit-watermark-image', cssUrlFromString(tiled.dataUrl));
						ui.style.setProperty('--ai-fit-watermark-size', tiled.tileW + 'px ' + tiled.tileH + 'px');
					} else {
						applyDirectWatermark(watermarkUrl);
					}
				};
				pre.onerror = function () {
					applyDirectWatermark(watermarkUrl);
				};
				pre.src = watermarkUrl;
			} catch (e) {
				applyDirectWatermark(watermarkUrl);
			}
		} else {
			ui.classList.remove('has-watermark');
		}

		// ── State helpers ────────────────────────────────────────────────────
		var selectedFile = null;

		function setMessage(msg, isError) {
			messageEl.textContent = msg || '';
			messageEl.classList.toggle('ai-fit-checker__message--error', !!isError);
		}

		function setLoading(on) {
			submitBtn.disabled = on || !selectedFile || !cfg.hasGarment;
			submitBtn.classList.toggle('is-loading', !!on);
			ui.classList.toggle('is-busy', !!on);
		}

		function withCacheBuster(url) {
			if (!url) { return ''; }
			var sep = url.indexOf('?') === -1 ? '?' : '&';
			return url + sep + 'cb=' + String(Date.now());
		}

		function setCompare(value) {
			var v = Math.max(0, Math.min(100, Number(value) || 0));
			if (compareStage) {
				compareStage.style.setProperty('--compare', v + '%');
				compareStage.classList.toggle('is-full', v <= 1 || v >= 99);
			}
			if (compareRange && Number(compareRange.value) !== v) {
				compareRange.value = String(v);
			}
			var mode = v >= 99 ? 'before' : (v <= 1 ? 'after' : 'split');
			var buttons = ui.querySelectorAll('[data-compare]');
			for (var i = 0; i < buttons.length; i++) {
				buttons[i].classList.toggle('is-on', buttons[i].getAttribute('data-compare') === mode);
			}
		}

		function showResult(url) {
			if (!resultWrap || !resultImg) { return; }
			if (!url) {
				resultWrap.hidden = true;
				ui.classList.remove('has-result');
				if (beforeImg) { beforeImg.removeAttribute('src'); }
				return;
			}
			resultImg.onload = function () {
				var w = resultImg.naturalWidth;
				var h = resultImg.naturalHeight;
				if (w && h) {
					resultImg.style.aspectRatio = String(w) + ' / ' + String(h);
					resultImg.style.width = '100%';
					resultImg.style.height = 'auto';
					resultImg.style.objectFit = 'contain';
				}
			};
			if (beforeImg && preview && preview.src) {
				beforeImg.src = preview.src;
			}
			resultImg.src = withCacheBuster(url);
			resultWrap.hidden = false;
			ui.classList.add('has-result');
			setCompare(beforeImg && beforeImg.getAttribute('src') ? 50 : 0);
			storeRecentFit(url);
			if (resultWrap.scrollIntoView) {
				resultWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
			}
		}

		function rememberSaved() {
			if (!saveBtn) { return; }
			var label = saveBtn.querySelector('.ai-fit-checker__save-text');
			saveBtn.classList.add('is-saved');
			if (label) { label.textContent = 'Saved'; }
			window.setTimeout(function () {
				saveBtn.classList.remove('is-saved');
				if (label) { label.textContent = 'Save Your Fiton'; }
			}, 1600);
		}

		function saveFiton() {
			if (!resultImg || !resultImg.src || !saveBtn || saveBtn.classList.contains('is-saving')) { return; }
			var src = resultImg.currentSrc || resultImg.src;
			saveBtn.classList.add('is-saving');
			fetch(src, { credentials: 'same-origin', cache: 'no-store' })
				.then(function (res) {
					if (!res.ok) { throw new Error('save failed'); }
					return res.blob();
				})
				.then(function (blob) {
					var type = blob.type && blob.type.indexOf('image/') === 0 ? blob.type : 'image/jpeg';
					var ext = type.indexOf('png') !== -1 ? 'png' : 'jpg';
					var file;
					try {
						file = new File([blob], 'dressora-fiton.' + ext, { type: type });
					} catch (err) {
						file = null;
					}
					if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
						return navigator.share({ files: [file], title: 'Your Dressora fit' }).then(function () {
							rememberSaved();
						}, function (shareErr) {
							if (shareErr && shareErr.name === 'AbortError') { return; }
							throw shareErr;
						});
					}
					var objectUrl = URL.createObjectURL(blob);
					var link = document.createElement('a');
					link.href = objectUrl;
					link.download = 'dressora-fiton.' + ext;
					document.body.appendChild(link);
					link.click();
					link.remove();
					window.setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 1500);
					rememberSaved();
				})
				.catch(function () {
					var link = document.createElement('a');
					link.href = src;
					link.target = '_blank';
					link.rel = 'noopener';
					link.download = 'dressora-fiton.jpg';
					document.body.appendChild(link);
					link.click();
					link.remove();
				})
				.then(function () {
					if (saveBtn) { saveBtn.classList.remove('is-saving'); }
				});
		}

		if (saveBtn) {
			saveBtn.addEventListener('click', saveFiton);
		}

		var recentFitsEnabled = !!cfg.recentFits;
		var RECENT_MS = 60 * 60 * 1000;
		var RECENT_LIMIT = 12;
		var recentUrls = [];
		var recentById = {};
		var recentsBox = document.getElementById('ai-fit-checker-recents');
		var recentsRow = document.getElementById('ai-fit-checker-recents-row');

		function recentProductName() {
			var subtitle = ui.querySelector('.ai-fit-checker__subtitle');
			return subtitle ? String(subtitle.textContent || '').trim() : '';
		}

		function openRecentDb() {
			return new Promise(function (resolve, reject) {
				if (!window.indexedDB) {
					reject(new Error('indexedDB unavailable'));
					return;
				}
				var request = window.indexedDB.open('dressora-fiton', 1);
				request.onupgradeneeded = function () {
					var db = request.result;
					if (!db.objectStoreNames.contains('recents')) {
						db.createObjectStore('recents', { keyPath: 'id' });
					}
				};
				request.onsuccess = function () { resolve(request.result); };
				request.onerror = function () { reject(request.error); };
			});
		}

		function revokeRecentUrls() {
			recentUrls.forEach(function (url) {
				try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
			});
			recentUrls = [];
		}

		function clearRecentSelection() {
			if (!recentsRow) { return; }
			var chosen = recentsRow.querySelectorAll('.is-on');
			for (var i = 0; i < chosen.length; i++) {
				chosen[i].classList.remove('is-on');
			}
		}

		function fileFromRecent(record) {
			var type = record.type && record.type.indexOf('image/') === 0 ? record.type : 'image/jpeg';
			var ext = type.indexOf('png') !== -1 ? 'png' : 'jpg';
			try {
				return new File([record.blob], 'dressora-recent.' + ext, { type: type });
			} catch (e) {
				record.blob.name = 'dressora-recent.' + ext;
				record.blob.type = type;
				return record.blob;
			}
		}

		function renderRecents(records) {
			if (!recentsBox || !recentsRow) { return; }
			revokeRecentUrls();
			recentById = {};
			recentsRow.textContent = '';
			if (!records.length) {
				recentsBox.hidden = true;
				return;
			}
			records.forEach(function (record) {
				if (!record || !record.blob) { return; }
				recentById[record.id] = record;
				var url = URL.createObjectURL(record.blob);
				recentUrls.push(url);
				var button = document.createElement('button');
				button.type = 'button';
				button.className = 'ai-fit-checker__recent';
				button.setAttribute('data-recent-id', record.id);
				var label = record.productName ? String(record.productName) : 'Recent fit';
				button.setAttribute('aria-label', 'Use recent fit' + (record.productName ? ': ' + label : ''));
				var img = document.createElement('img');
				img.src = url;
				img.alt = '';
				var caption = document.createElement('span');
				caption.textContent = label;
				button.appendChild(img);
				button.appendChild(caption);
				recentsRow.appendChild(button);
			});
			recentsBox.hidden = recentsRow.children.length === 0;
		}

		function refreshRecents() {
			if (!recentFitsEnabled) {
				if (recentsBox) { recentsBox.hidden = true; }
				return Promise.resolve();
			}
			return openRecentDb().then(function (db) {
				return new Promise(function (resolve, reject) {
					var tx = db.transaction('recents', 'readwrite');
					var store = tx.objectStore('recents');
					var request = store.getAll();
					request.onerror = function () { reject(request.error); };
					request.onsuccess = function () {
						var now = Date.now();
						var keep = [];
						(request.result || []).forEach(function (row) {
							if (!row || !row.createdAt || !row.blob || (now - row.createdAt) > RECENT_MS) {
								if (row && row.id) { store.delete(row.id); }
								return;
							}
							keep.push(row);
						});
						keep.sort(function (a, b) { return b.createdAt - a.createdAt; });
						keep.slice(RECENT_LIMIT).forEach(function (row) {
							store.delete(row.id);
						});
						resolve(keep.slice(0, RECENT_LIMIT));
					};
				});
			}).then(renderRecents).catch(function () {
				if (recentsBox) { recentsBox.hidden = true; }
			});
		}

		function storeRecentFit(url) {
			if (!recentFitsEnabled || !url || !resultImg) { return; }
			var source = resultImg.currentSrc || resultImg.src;
			if (!source) { return; }
			var id = String(url).split('#')[0].replace(/([?&])cb=\d+&?/, '$1').replace(/[?&]$/, '');
			fetch(source, { credentials: 'same-origin', cache: 'no-store' })
				.then(function (res) {
					if (!res.ok) { throw new Error('recent store failed'); }
					return res.blob();
				})
				.then(function (blob) {
					var type = blob.type && blob.type.indexOf('image/') === 0 ? blob.type : 'image/jpeg';
					return openRecentDb().then(function (db) {
						return new Promise(function (resolve, reject) {
							var tx = db.transaction('recents', 'readwrite');
							tx.oncomplete = function () { resolve(); };
							tx.onerror = function () { reject(tx.error); };
							tx.objectStore('recents').put({
								id: id,
								createdAt: Date.now(),
								productName: recentProductName(),
								type: type,
								blob: blob
							});
						});
					});
				})
				.then(refreshRecents)
				.catch(function () { /* The try-on still shows if local save is unavailable. */ });
		}

		if (recentFitsEnabled && recentsRow) {
			recentsRow.addEventListener('click', function (event) {
				var button = event.target && event.target.closest ? event.target.closest('[data-recent-id]') : null;
				if (!button) { return; }
				var record = recentById[button.getAttribute('data-recent-id')];
				if (!record) { return; }
				pickingRecent = true;
				onFile(fileFromRecent(record));
				pickingRecent = false;
				clearRecentSelection();
				button.classList.add('is-on');
			});
		}

		refreshRecents();

		if (compareRange) {
			compareRange.addEventListener('input', function () {
				setCompare(compareRange.value);
			});
		}
		var compareButtons = ui.querySelectorAll('[data-compare]');
		for (var compareIndex = 0; compareIndex < compareButtons.length; compareIndex++) {
			compareButtons[compareIndex].addEventListener('click', function () {
				var mode = this.getAttribute('data-compare');
				if (mode === 'before') { setCompare(100); }
				else if (mode === 'after') { setCompare(0); }
				else { setCompare(50); }
			});
		}

		// ── Modal helpers ────────────────────────────────────────────────────
		function clearStepTimer() {
			if (stepTimer) { clearInterval(stepTimer); stepTimer = null; }
		}

		function setModalStepText() {
			if (!modalStep) { return; }
			var lines = processSteps.length ? processSteps : [i18n.working || ''];
			modalStep.textContent = lines[stepIndex % lines.length];
		}

		function syncPageScroll() {
			var dialogOpen = dialog && !dialog.hidden;
			var modalOpen = modal && !modal.hidden;
			document.body.classList.toggle('ai-fit-checker-modal-open', !!(dialogOpen || modalOpen));
		}

		function showLayer(el, displayValue) {
			if (!el) { return; }
			el.hidden = false;
			el.setAttribute('aria-hidden', 'false');
			el.style.setProperty('display', displayValue, 'important');
		}

		function hideLayer(el) {
			if (!el) { return; }
			el.hidden = true;
			el.setAttribute('aria-hidden', 'true');
			el.style.setProperty('display', 'none', 'important');
		}

		function openDialog() {
			if (!dialog) { return; }
			showLayer(dialog, 'flex');
			if (launchBtn) { launchBtn.setAttribute('aria-expanded', 'true'); }
			syncPageScroll();
			refreshRecents();
			if (dialogClose && dialogClose.focus) { dialogClose.focus(); }
		}

		function closeDialog() {
			if (!dialog || dialog.hidden) { return; }
			if (ui.classList.contains('is-busy')) { return; }
			hideLayer(dialog);
			if (launchBtn) { launchBtn.setAttribute('aria-expanded', 'false'); }
			syncPageScroll();
			if (launchBtn && launchBtn.focus) { launchBtn.focus(); }
		}

		function showProcessingModal() {
			if (!modal) { return; }
			if (modalPreview && preview && preview.src) {
				modalPreview.src = preview.src;
			}
			stepIndex = 0;
			setModalStepText();
			showLayer(modal, 'flex');
			syncPageScroll();
			if (processSteps.length > 1) {
				stepTimer = setInterval(function () {
					stepIndex += 1;
					setModalStepText();
				}, 2800);
			}
			if (modalTitle && modalTitle.focus) { modalTitle.focus(); }
		}

		function hideProcessingModal() {
			clearStepTimer();
			if (!modal) { return; }
			if (modalPreview) { modalPreview.src = ''; }
			hideLayer(modal);
			syncPageScroll();
		}

		if (launchBtn && dialog) {
			launchBtn.addEventListener('click', openDialog);
			dialog.addEventListener('click', function (event) {
				var target = event.target;
				if (target && target.closest && target.closest('[data-dressora-close]')) {
					closeDialog();
				}
			});
			document.addEventListener('keydown', function (event) {
				if (event.key === 'Escape' && dialog && !dialog.hidden) {
					closeDialog();
				}
			});
		}

		// ── Initial state ────────────────────────────────────────────────────
		if (!cfg.hasGarment) {
			setMessage(i18n.noGarment || '', true);
			submitBtn.disabled = true;
		}

		// ── File validation & preview ────────────────────────────────────────
		function getExt(f) {
			var name = (f && f.name ? String(f.name) : '').toLowerCase();
			var idx = name.lastIndexOf('.');
			return idx >= 0 ? name.slice(idx + 1) : '';
		}

		function isAllowedByExt(ext) {
			return ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].indexOf(ext) !== -1;
		}

		function isAllowedByMime(mime) {
			if (!mime) { return false; }
			var m = String(mime).toLowerCase();
			if (m === 'image/jpeg' || m === 'image/png' || m === 'image/webp') { return true; }
			// Some platforms report "image/heic-sequence" etc.
			if (m.indexOf('image/heic') === 0 || m.indexOf('image/heif') === 0) { return true; }
			return false;
		}

		function isHeicLike(file) {
			if (!file) { return false; }
			var ext = getExt(file);
			if (ext === 'heic' || ext === 'heif') { return true; }
			var m = String(file.type || '').toLowerCase();
			return (m.indexOf('image/heic') === 0 || m.indexOf('image/heif') === 0);
		}

		function makeJpegFileFromBlob(blob, originalName) {
			var name = originalName ? String(originalName) : 'photo.heic';
			name = name.replace(/\.(heic|heif)$/i, '.jpg');
			try {
				return new File([blob], name, { type: 'image/jpeg' });
			} catch (e) {
				// Safari fallback (older): File constructor may not exist.
				blob.name = name;
				blob.type = 'image/jpeg';
				return blob;
			}
		}

		var pickingRecent = false;

		function onFile(file) {
			if (!file) { return; }
			if (!pickingRecent) { clearRecentSelection(); }

			var ext = getExt(file);
			var typeOk = isAllowedByMime(file.type) || isAllowedByExt(ext);

			if (!typeOk) {
				setMessage(i18n.needPhoto || 'Please upload a valid photo (JPG, PNG, WebP, HEIC).', true);
				return;
			}

			// If it's HEIC/HEIF and the browser can't preview it, convert client-side to JPEG
			// so both preview and upload work reliably.
			if (isHeicLike(file) && typeof window.heic2any === 'function') {
				setMessage('Converting HEIC photo…', false);
				try {
					Promise.resolve(window.heic2any({
						blob: file,
						toType: 'image/jpeg',
						quality: 0.9
					})).then(function (outBlob) {
						var b = Array.isArray(outBlob) ? outBlob[0] : outBlob;
						if (!b) { throw new Error('convert failed'); }
						onFile(makeJpegFileFromBlob(b, file.name));
					}).catch(function () {
						selectedFile = file;
						ui.classList.add('has-photo');
						ui.classList.remove('has-result');
						if (previewWrap) { previewWrap.hidden = true; }
						setMessage('Preview not available for HEIC on this browser — you can still click "Check My Fit".', false);
						submitBtn.disabled = !cfg.hasGarment;
						showResult('');
					});
				} catch (e) {
					// Ignore and proceed with original file.
				}
				return;
			}

			selectedFile = file;
			ui.classList.add('has-photo');
			ui.classList.remove('has-result');

			// Preview — HEIC may not render in <img> on some browsers, so handle errors gracefully.
			var blobUrl = '';
			try { blobUrl = URL.createObjectURL(file); } catch (e) { blobUrl = ''; }

			if (blobUrl && previewWrap && preview) {
				preview.onerror = function () {
					preview.onerror = null;
					previewWrap.hidden = true;
					setMessage(
						'Preview not available for this image type — you can still click "Check My Fit".',
						false
					);
				};
				preview.src = blobUrl;
				previewWrap.hidden = false;
			} else if (previewWrap) {
				previewWrap.hidden = true;
				setMessage(
					'Preview not available for this image type — you can still click "Check My Fit".',
					false
				);
			}

			submitBtn.disabled = !cfg.hasGarment;
			showResult('');
		}

		// ── Event listeners ──────────────────────────────────────────────────
		input.addEventListener('change', function () {
			onFile(input.files && input.files[0]);
		});

		['dragenter', 'dragover'].forEach(function (ev) {
			dropzone.addEventListener(ev, function (e) {
				e.preventDefault();
				e.stopPropagation();
				dropzone.classList.add('is-dragover');
			});
		});

		['dragleave', 'drop'].forEach(function (ev) {
			dropzone.addEventListener(ev, function (e) {
				e.preventDefault();
				e.stopPropagation();
				dropzone.classList.remove('is-dragover');
			});
		});

		dropzone.addEventListener('drop', function (e) {
			onFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
		});

		submitBtn.addEventListener('click', function () {
			if (!selectedFile || !cfg.hasGarment) { return; }

			var localRequestId = String(Date.now()) + '-' + Math.random().toString(16).slice(2);
			var fd = new FormData();
			fd.append('product_id', String(cfg.productId));
			fd.append('person_image', selectedFile, selectedFile.name);
			fd.append('request_id', localRequestId);
			// Tuutoo size buttons. WordPress leaves this off the form, so the server used M.
			// The same server field is sent when the shopper has picked XS–XXL.
			var chosenSize = cfg.size ? String(cfg.size).toUpperCase() : '';
			if (chosenSize) {
				fd.append('size', chosenSize);
			}
			// Tuutoo: the chosen colour, so the server sends that colour's photo as the garment.
			var chosenColor = cfg.color ? String(cfg.color) : '';
			if (chosenColor) {
				fd.append('color', chosenColor);
			}

			setLoading(true);
			setMessage('');
			showResult('');
			showProcessingModal();

			function parseResponse(res) {
				return res.text().then(function (text) {
					var data = null;
					try {
						data = text ? JSON.parse(text) : {};
					} catch (e) {
						throw new Error(i18n.errorTimeout || i18n.errorGeneric);
					}
					return { ok: res.ok, status: res.status, data: data };
				});
			}

			function restError(data) {
				var err = data && (data.message || data.code);
				return new Error(typeof err === 'string' && err ? err : i18n.errorGeneric);
			}

			var shown = false;

			function reveal(url) {
				if (shown || !url) { return; }
				shown = true;
				setMessage('');
				showResult(url);
				hideProcessingModal();
				setLoading(false);
			}

			function pollForResult(requestId) {
				var intervalMs = 1000;
				var maxAttempts = 90;

				return new Promise(function (resolve, reject) {
					var attempts = 0;

					function check() {
						if (shown) {
							resolve(null);
							return;
						}
						attempts += 1;
						var headers = {
							'Content-Type': 'application/json',
							'Cache-Control': 'no-cache'
						};
						if (cfg.nonce) {
							headers['X-WP-Nonce'] = cfg.nonce;
						}

						fetch(cfg.statusUrl, {
							method: 'POST',
							headers: headers,
							credentials: 'same-origin',
							cache: 'no-store',
							body: JSON.stringify({ request_id: requestId })
						})
							.then(parseResponse)
							.then(function (res) {
								if (shown) {
									resolve(null);
									return;
								}
								if (res.data && res.data.resultImageUrl) {
									resolve(res.data.resultImageUrl);
									return;
								}
								if (!res.ok && (res.status === 400 || res.status === 502)) {
									var fatal = restError(res.data);
									fatal.fatal = true;
									throw fatal;
								}
								if (attempts >= maxAttempts) {
									throw new Error(i18n.errorTimeout || i18n.errorGeneric);
								}
								setTimeout(check, intervalMs);
							})
							.catch(function (err) {
								if (shown) {
									resolve(null);
									return;
								}
								if ((err && err.fatal) || attempts >= maxAttempts) {
									reject(err);
									return;
								}
								setTimeout(check, intervalMs);
							});
					}

					setTimeout(check, 400);
				});
			}

			function doRequest() {
				var headers = {};
				if (cfg.nonce) {
					headers['X-WP-Nonce'] = cfg.nonce;
				}
				return fetch(cfg.restUrl, {
					method: 'POST',
					headers: headers,
					body: fd,
					credentials: 'same-origin'
				}).then(parseResponse);
			}

			var pollTask = cfg.statusUrl ? pollForResult(localRequestId) : Promise.resolve(null);
			pollTask.then(function (readyUrl) {
				if (readyUrl) { reveal(readyUrl); }
			}).catch(function () {});

			doRequest()
				.then(function (out) {
					if (shown) { return null; }
					if (!out.ok) {
						var httpErr = restError(out.data);
						httpErr.http = true;
						throw httpErr;
					}
					var url = out.data && out.data.resultImageUrl;
					if (url) {
						reveal(url);
						return null;
					}
					return pollTask.then(function (readyUrl) {
						if (readyUrl) { reveal(readyUrl); }
						else if (!shown) { setMessage(i18n.errorTimeout || i18n.errorGeneric, true); }
					}).catch(function (pollErr) {
						if (!shown) { setMessage((pollErr && pollErr.message) || i18n.errorTimeout || i18n.errorGeneric, true); }
					});
				})
				.catch(function (err) {
					if (shown) { return null; }
					if (err && err.http) {
						setMessage(err.message || i18n.errorGeneric, true);
						return null;
					}
					return pollTask.then(function (readyUrl) {
						if (readyUrl) {
							reveal(readyUrl);
							return;
						}
						if (!shown) { setMessage(err.message || i18n.errorGeneric, true); }
					}).catch(function () {
						if (!shown) { setMessage(err.message || i18n.errorGeneric, true); }
					});
				})
				.finally(function () {
					if (!shown) {
						hideProcessingModal();
						setLoading(false);
					}
				});
		});
	}

	// Run after DOM is ready — works whether the script is in <head> or <footer>.
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();
