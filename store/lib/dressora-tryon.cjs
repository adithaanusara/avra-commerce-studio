'use strict';

/**
 * Same try-on flow as the WordPress plugin's product page.
 *
 * Shopper photo  ->  public URL on this site
 * Product photo  ->  the URL already stored on the product (tryOnImage, else the first gallery photo)
 * Both URLs      ->  the existing n8n webhook
 * n8n            ->  POST resultImageUrl back to /try-on-complete
 * The popup      ->  polls /try-on-status until that URL is stored
 *
 * Mount on the same Node server that already serves https://tuutoo-preview.onrender.com :
 *
 *   const { createDressoraHandler } = require('./dressora-tryon');
 *   app.use('/api/dressora', createDressoraHandler({ ... }));
 *
 * Requires: npm install busboy
 *
 * Tuutoo changes to the Dressora file:
 * - findProduct(slug, fields) also gets the form fields, so the chosen colour's photo is the garment.
 * - The shopper photo is re-saved without its metadata (GPS, camera) before it is shared.
 * - The finished try-on is copied to this site, so the page never loads images from other hosts.
 * - Temp photos are swept every 10 minutes; upload names are long random ids.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BYTES = 8 * 1024 * 1024;
const JOB_TTL_MS = 30 * 60 * 1000;
const PERSON_TTL_MS = 15 * 60 * 1000;
const SIZE_SCALE = { XS: 0.92, S: 0.96, M: 1, L: 1.04, XL: 1.08, XXL: 1.12 };
const DEFAULT_SIZE = { width: 640, height: 1024 };
const RESULT_MAX_BYTES = 15 * 1024 * 1024;

function createDressoraHandler(options) {
	const opts = options || {};
	if (!opts.uploadsDir) {
		throw new Error('dressora: uploadsDir is required (the folder already published at /uploads).');
	}
	if (typeof opts.findProduct !== 'function') {
		throw new Error('dressora: findProduct(slug) is required.');
	}

	const uploadsDir = path.resolve(opts.uploadsDir);
	const tempDir = path.join(uploadsDir, 'dressora-temp');
	const jobsDir = path.resolve(opts.jobsDir || path.join(os.tmpdir(), 'tuutoo-dressora-jobs'));
	const uploadsPublicPath = opts.uploadsPublicPath || '/uploads/dressora-temp';
	fs.mkdirSync(tempDir, { recursive: true });
	fs.mkdirSync(jobsDir, { recursive: true });
	const sweep = () => {
		sweepOld(tempDir, PERSON_TTL_MS, 'person-');
		sweepOld(tempDir, JOB_TTL_MS, 'result-');
		sweepOld(jobsDir, JOB_TTL_MS);
	};
	sweep();
	const sweeper = setInterval(sweep, 10 * 60 * 1000);
	if (typeof sweeper.unref === 'function') sweeper.unref();

	const hits = new Map();

	return function dressora(req, res, next) {
		const route = which(req);
		if (!route) {
			if (typeof next === 'function') next();
			else reply(res, 404, { code: 'not_found', message: 'Not found.', data: { status: 404 } });
			return;
		}
		Promise.resolve(handle(route, req, res)).catch((err) => {
			console.error('dressora', err);
			if (!res.headersSent) {
				reply(res, 500, { code: 'error', message: 'Something went wrong. Please try again.', data: { status: 500 } });
			}
		});

		async function handle(routeName, request, response) {
			if (routeName === 'try') return startTryOn(request, response);
			if (routeName === 'status') return readStatus(request, response);
			return complete(request, response);
		}
	};

	async function startTryOn(req, res) {
		if (req.method !== 'POST') {
			return reply(res, 405, { code: 'method', message: 'Use POST.', data: { status: 405 } });
		}
		if (!allow(hits, clientIp(req))) {
			return reply(res, 429, { code: 'rate_limited', message: 'Too many try-ons from this connection. Please wait a few minutes.', data: { status: 429 } });
		}

		const webhook = String(opts.webhookUrl || process.env.DRESSORA_WEBHOOK_URL || '').trim();
		const secret = String(opts.callbackSecret || process.env.DRESSORA_CALLBACK_SECRET || '').trim();
		if (!webhook || !isHttpUrl(webhook)) {
			console.error('dressora: set DRESSORA_WEBHOOK_URL to the Dressora relay address. Do not put that address in HTML or JS.');
			return reply(res, 503, {
				code: 'not_configured',
				message: 'AI Fit Checker webhook URL is not configured in Settings.',
				data: { status: 503 },
			});
		}
		if (!secret) {
			console.error('dressora: set DRESSORA_CALLBACK_SECRET to a long random string.');
			return reply(res, 503, {
				code: 'not_configured',
				message: 'AI Fit Checker webhook URL is not configured in Settings.',
				data: { status: 503 },
			});
		}

		let parsed;
		try {
			parsed = await readMultipart(req);
		} catch (err) {
			const status = err.status || 400;
			return reply(res, status, { code: err.code || 'upload', message: err.message || 'Invalid upload.', data: { status } });
		}

		const productKey = cleanKey(parsed.fields.product_id);
		if (!productKey) {
			return reply(res, 400, { code: 'bad_product', message: 'Invalid product.', data: { status: 400 } });
		}

		let product = await opts.findProduct(productKey, parsed.fields);
		if (product && product.product && !product.tryOnImage && !product.images) product = product.product;
		const garmentRaw = garmentOf(product);
		if (!product || !garmentRaw) {
			return reply(res, 400, {
				code: product ? 'no_image' : 'bad_product',
				message: product ? 'Product has no featured image.' : 'Invalid product.',
				data: { status: 400 },
			});
		}

		const file = parsed.file;
		if (!file || !file.buffer || !file.buffer.length) {
			return reply(res, 400, { code: 'no_file', message: 'Missing person image.', data: { status: 400 } });
		}
		if (file.buffer.length > MAX_BYTES) {
			return reply(res, 400, { code: 'too_large', message: 'Image is too large.', data: { status: 400 } });
		}

		let sniffed = sniff(file.buffer);
		if (!sniffed) {
			return reply(res, 400, { code: 'type', message: 'Only JPEG, PNG, WebP, and HEIC images are allowed.', data: { status: 400 } });
		}
		let stored = file.buffer;
		const clean = await cleanPhoto(file.buffer);
		if (clean) {
			stored = clean;
			sniffed = { ext: 'jpg', mime: 'image/jpeg' };
		} else if (sniffed.mime === 'image/heic') {
			stored = await convertHeic(file.buffer);
			if (!stored) {
				return reply(res, 400, {
					code: 'heic_not_supported',
					message: 'HEIC is not supported on this server. Please upload JPG/PNG/WebP instead.',
					data: { status: 400 },
				});
			}
			sniffed = { ext: 'jpg', mime: 'image/jpeg' };
		}

		const size = normalizeSize(parsed.fields.size);
		if (!size) {
			return reply(res, 400, { code: 'bad_size', message: 'Invalid size selection.', data: { status: 400 } });
		}

		let requestId = cleanRequestId(parsed.fields.request_id);
		if (!requestId) requestId = Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');

		const filename = 'person-' + Date.now().toString(36) + '-' + crypto.randomBytes(16).toString('hex') + '.' + sniffed.ext;
		const filePath = path.join(tempDir, filename);
		fs.writeFileSync(filePath, stored);
		const timer = setTimeout(() => fs.rmSync(filePath, { force: true }), PERSON_TTL_MS);
		if (typeof timer.unref === 'function') timer.unref();

		const base = publicBase(req, opts.publicBaseUrl || process.env.PUBLIC_BASE_URL || '');
		const personUrl = shopUploadUrl(base, uploadsPublicPath.replace(/\/$/, '') + '/' + filename);
		const garmentUrl = shopUploadUrl(base, garmentRaw);
		const dims = imageSize(stored);
		const resolution = normalizeResolution(opts.outputResolution || process.env.DRESSORA_OUTPUT_RESOLUTION);

		const payload = {
			personImage: personUrl,
			garmentImage: garmentUrl,
			size: size,
			sizeScale: SIZE_SCALE[size],
			requestId: requestId,
			outputResolution: resolution,
			imageWidth: dims.width,
			imageHeight: dims.height,
			callbackUrl: base + '/api/dressora/try-on-complete',
			callbackToken: jobToken(requestId, secret),
		};

		saveJob(jobsDir, requestId, { person: personUrl, payload: payload, submitted: false });

		res.on('finish', () => {
			processJob(jobsDir, requestId, webhook, tempDir, uploadsPublicPath, base).catch((err) => console.error('dressora n8n', err));
		});

		return reply(res, 200, { status: 'pending', request_id: requestId });
	}

	async function readStatus(req, res) {
		if (req.method !== 'POST' && req.method !== 'GET') {
			return reply(res, 405, { code: 'method', message: 'Use POST.', data: { status: 405 } });
		}
		const body = req.method === 'GET' ? {} : await jsonBody(req);
		const query = new URL(req.originalUrl || req.url, 'http://localhost').searchParams;
		const requestId = cleanRequestId(body.request_id || query.get('request_id'));
		if (!requestId) {
			return reply(res, 400, { code: 'bad_request', message: 'Missing request id.', data: { status: 400 } });
		}
		const job = loadJob(jobsDir, requestId);
		if (!job) {
			return reply(res, 404, { code: 'unknown_job', message: 'This try-on request has expired. Please try again.', data: { status: 404 } });
		}
		if (job.error) {
			return reply(res, 400, { code: 'relay', message: String(job.error), data: { status: 400 } });
		}
		const ready = finished(job);
		if (ready) return readyResponse(res, jobsDir, requestId, job, ready);

		const statusWebhook = String(opts.statusWebhookUrl || process.env.DRESSORA_STATUS_WEBHOOK_URL || '').trim();
		if (!job.status_url || !isHttpUrl(statusWebhook)) {
			return reply(res, 200, { status: 'pending', request_id: requestId });
		}

		const secret = String(opts.callbackSecret || process.env.DRESSORA_CALLBACK_SECRET || '').trim();
		let upstream;
		try {
			upstream = await fetch(statusWebhook, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					request_id: job.fal_request_id || requestId,
					status_url: job.status_url,
					response_url: job.response_url || '',
					wpRequestId: requestId,
					callbackUrl: job.payload && job.payload.callbackUrl || '',
					callbackToken: job.payload && job.payload.callbackToken || (secret ? jobToken(requestId, secret) : ''),
				}),
				signal: AbortSignal.timeout(8000),
			});
		} catch (err) {
			return reply(res, 200, { status: 'pending', request_id: requestId });
		}

		const fresh = loadJob(jobsDir, requestId);
		if (fresh) {
			const became = finished(fresh);
			if (became) return readyResponse(res, jobsDir, requestId, fresh, became);
		}

		let data = null;
		try { data = await upstream.json(); } catch (err) { data = null; }
		if (!upstream.ok || !data || typeof data !== 'object') {
			return reply(res, 200, { status: 'pending', request_id: requestId });
		}
		const resultUrl = typeof data.resultImageUrl === 'string' ? data.resultImageUrl : '';
		if (resultUrl) {
			if (resultUrl === job.person) {
				fs.rmSync(jobPath(jobsDir, requestId), { force: true });
				return reply(res, 502, {
					code: 'tryon_no_change',
					message: 'Try-on could not be generated for this image. Please try a different photo, or try again in a moment.',
					data: { status: 502 },
				});
			}
			job.resultImageUrl = resultUrl;
			saveJob(jobsDir, requestId, job);
			return reply(res, 200, { status: 'completed', resultImageUrl: resultUrl, request_id: requestId });
		}
		const providerStatus = String(data.status || '').toUpperCase();
		if (providerStatus === 'FAILED' || providerStatus === 'ERROR' || providerStatus === 'CANCELED') {
			fs.rmSync(jobPath(jobsDir, requestId), { force: true });
			return reply(res, 502, {
				code: 'tryon_failed',
				message: 'Try-on could not be generated for this image. Please try a different photo.',
				data: { status: 502 },
			});
		}
		return reply(res, 200, { status: 'pending', request_id: requestId });
	}

	async function complete(req, res) {
		if (req.method !== 'POST') {
			return reply(res, 405, { code: 'method', message: 'Use POST.', data: { status: 405 } });
		}
		const secret = String(opts.callbackSecret || process.env.DRESSORA_CALLBACK_SECRET || '').trim();
		const params = await jsonBody(req);
		let requestId = cleanRequestId(params.requestId || params.request_id);
		if (!requestId) {
			return reply(res, 400, { code: 'bad_request', message: 'Missing request id.', data: { status: 400 } });
		}
		const headerToken = req.headers['x-ai-fit-token'];
		const token = typeof headerToken === 'string' && headerToken ? headerToken : String(params.callbackToken || '');
		if (!secret || !tokensEqual(jobToken(requestId, secret), token)) {
			return reply(res, 403, { code: 'forbidden', message: 'Invalid callback token.', data: { status: 403 } });
		}
		if (!params.status_url && !params.resultImageUrl && !params.result_image_url) {
			return reply(res, 400, { code: 'missing_result', message: 'Callback contained no resultImageUrl.', data: { status: 400 } });
		}
		const job = mergeProvider(loadJob(jobsDir, requestId) || {}, params);
		const base = publicBase(req, opts.publicBaseUrl || process.env.PUBLIC_BASE_URL || '');
		await localizeResult(job, tempDir, uploadsPublicPath, base);
		saveJob(jobsDir, requestId, job);
		return reply(res, 200, {
			ok: true,
			status: job.resultImageUrl ? 'completed' : 'pending',
			resultImageUrl: job.resultImageUrl || '',
		});
	}
}

function which(req) {
	const raw = String(req.originalUrl || req.url || '/').split('?')[0];
	if (raw.endsWith('/try-on-complete')) return 'complete';
	if (raw.endsWith('/try-on-status')) return 'status';
	if (raw.endsWith('/try-on')) return 'try';
	return '';
}

function garmentOf(product) {
	if (!product || typeof product !== 'object') return '';
	// tryOnImage is this shop's garment photo (the jpg of the main product picture).
	// WordPress sends the featured image. The 3D cutout is not the garment n8n uses.
	if (typeof product.tryOnImage === 'string' && product.tryOnImage) return product.tryOnImage;
	const first = product.images && product.images[0];
	if (first && typeof first.src === 'string') return first.src;
	return '';
}

function normalizeSize(value) {
	const size = String(value || 'M').trim().toUpperCase();
	if (!size) return 'M';
	return Object.prototype.hasOwnProperty.call(SIZE_SCALE, size) ? size : '';
}

function normalizeResolution(value) {
	const n = Number(value || 512);
	return n === 768 || n === 1024 ? n : 512;
}

function publicBase(req, configured) {
	if (configured) return String(configured).replace(/\/$/, '');
	const host = String((req.headers && req.headers.host) || 'localhost');
	const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
	const forwarded = String((req.headers && req.headers['x-forwarded-proto']) || '').split(',')[0].trim();
	const proto = local ? 'http' : (forwarded === 'http' ? 'https' : (forwarded || 'https'));
	return proto + '://' + host;
}

function absoluteUrl(base, value) {
	let url = String(value || '').trim();
	if (!url) return '';
	if (url.startsWith('//')) url = 'https:' + url;
	if (!/^https?:\/\//i.test(url)) {
		url = base.replace(/\/$/, '') + (url.startsWith('/') ? url : '/' + url);
	}
	if (!/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url)) {
		url = url.replace(/^http:\/\//i, 'https://');
	}
	return url;
}

function shopUploadUrl(base, value) {
	const url = absoluteUrl(base, value).split('#')[0].split('?')[0];
	try {
		const parsed = new URL(url);
		const expected = new URL(base);
		if (parsed.pathname.startsWith('/uploads/')) {
			parsed.protocol = 'https:';
			parsed.hostname = expected.hostname;
			parsed.port = '';
			parsed.search = '';
			parsed.hash = '';
			return parsed.toString();
		}
	} catch (err) { /* keep the original */ }
	return url;
}

function isHttpUrl(value) {
	return /^https?:\/\/[^ ]+$/i.test(String(value || ''));
}

function cleanKey(value) {
	const key = String(value || '').trim();
	return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,160}$/.test(key) ? key : '';
}

function cleanRequestId(value) {
	const id = String(value || '').trim();
	return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(id) ? id : '';
}

function jobToken(requestId, secret) {
	return crypto.createHmac('sha256', secret).update(String(requestId)).digest('hex');
}

function tokensEqual(expected, received) {
	const left = Buffer.from(String(expected));
	const right = Buffer.from(String(received));
	if (left.length !== right.length || left.length === 0) return false;
	return crypto.timingSafeEqual(left, right);
}

function clientIp(req) {
	// Express works out the visitor's address from the trusted proxy (trust proxy); a forged header is not used.
	if (req.ip) return req.ip;
	const forwarded = req.headers && req.headers['x-forwarded-for'];
	if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0].trim();
	return (req.socket && req.socket.remoteAddress) || 'local';
}

function allow(hits, ip) {
	const now = Date.now();
	const windowMs = 10 * 60 * 1000;
	if (hits.size > 5000) {
		for (const [key, times] of hits) if (!times.some((t) => now - t < windowMs)) hits.delete(key);
	}
	const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
	if (recent.length >= 20) {
		hits.set(ip, recent);
		return false;
	}
	recent.push(now);
	hits.set(ip, recent);
	return true;
}

function reply(res, status, body) {
	res.statusCode = status;
	res.setHeader('Content-Type', 'application/json; charset=utf-8');
	res.setHeader('Cache-Control', 'no-store');
	res.end(JSON.stringify(body));
}

function readMultipart(req) {
	let Busboy;
	try {
		Busboy = require('busboy');
	} catch (err) {
		const missing = new Error('Install busboy on the server: npm install busboy');
		missing.status = 500;
		missing.code = 'not_configured';
		throw missing;
	}
	return new Promise((resolve, reject) => {
		if (!req.headers || !String(req.headers['content-type'] || '').includes('multipart/form-data')) {
			const err = new Error('Invalid upload.');
			err.status = 400;
			err.code = 'upload';
			reject(err);
			return;
		}
		const bb = Busboy({
			headers: req.headers,
			limits: { files: 1, fileSize: MAX_BYTES, fields: 8, fieldSize: 200 },
		});
		const fields = {};
		let file = null;
		let tooLarge = false;
		const filesDone = [];
		bb.on('field', (name, val) => { fields[name] = val; });
		bb.on('file', (name, stream, info) => {
			if (name !== 'person_image') {
				stream.resume();
				return;
			}
			const meta = info || {};
			filesDone.push(new Promise((done) => {
				const chunks = [];
				stream.on('data', (chunk) => chunks.push(chunk));
				stream.on('limit', () => { tooLarge = true; });
				stream.on('end', () => {
					file = {
						buffer: Buffer.concat(chunks),
						filename: meta.filename || 'photo.jpg',
						mime: meta.mimeType || meta.mime || '',
					};
					done();
				});
			}));
		});
		bb.on('error', (err) => {
			err.status = 400;
			err.code = 'upload';
			reject(err);
		});
		bb.on('finish', () => {
			Promise.all(filesDone).then(() => {
				if (tooLarge) {
					const err = new Error('Image is too large.');
					err.status = 400;
					err.code = 'too_large';
					reject(err);
					return;
				}
				resolve({ fields, file });
			});
		});
		req.pipe(bb);
	});
}

async function jsonBody(req) {
	if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > 1024 * 1024) return {};
		chunks.push(chunk);
	}
	const text = Buffer.concat(chunks).toString('utf8').trim();
	if (!text) return {};
	try { return JSON.parse(text); } catch (err) { return {}; }
}

function sniff(buf) {
	if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
	if (buf.length >= 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return { ext: 'png', mime: 'image/png' };
	if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
	if (buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
		const brand = buf.toString('ascii', 8, 12).toLowerCase();
		if (brand === 'heic' || brand === 'heix' || brand === 'heif' || brand === 'mif1' || brand === 'msf1') {
			return { ext: 'heic', mime: 'image/heic' };
		}
	}
	return null;
}

// Re-save the shopper photo as a plain JPEG: turned upright, at most 2048 px, with no metadata (GPS, camera).
async function cleanPhoto(buffer) {
	try {
		const sharp = require('sharp');
		return await sharp(buffer, { failOn: 'none' })
			.rotate()
			.resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
			.jpeg({ quality: 90 })
			.toBuffer();
	} catch (err) {
		return null;
	}
}

// Copy the finished try-on to this site (the shop only shows its own images).
// If it cannot be copied the shopper sees an error and can try again.
async function localizeResult(job, tempDir, publicPath, base) {
	const url = finished(job);
	if (!url || url === job.person || job.localResult === url) return;
	const own = base.replace(/\/$/, '') + publicPath.replace(/\/$/, '') + '/';
	if (url.startsWith(own) || url.startsWith(publicPath.replace(/\/$/, '') + '/')) { job.localResult = url; return; }
	try {
		// https only (plain http just for a local test server).
		if (!/^https:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/i.test(url)) throw new Error('not https');
		const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
		if (!res.ok) throw new Error('HTTP ' + res.status);
		const declared = Number(res.headers.get('content-length') || 0);
		if (declared > RESULT_MAX_BYTES) throw new Error('too large');
		const buf = Buffer.from(await res.arrayBuffer());
		if (buf.length > RESULT_MAX_BYTES) throw new Error('too large');
		const kind = sniff(buf);
		if (!kind || kind.mime === 'image/heic') throw new Error('not an image');
		const name = 'result-' + Date.now().toString(36) + '-' + crypto.randomBytes(16).toString('hex') + '.' + kind.ext;
		fs.writeFileSync(path.join(tempDir, name), buf);
		const local = own + name;
		job.resultImageUrl = local;
		job.localResult = local;
	} catch (err) {
		console.error('dressora result copy', err.message || err);
		delete job.resultImageUrl;
		job.error = 'Your try-on was made but could not be loaded. Please try again.';
	}
}

async function convertHeic(buffer) {
	try {
		const sharp = require('sharp');
		return await sharp(buffer).jpeg({ quality: 90 }).toBuffer();
	} catch (err) {
		return null;
	}
}

function imageSize(buf) {
	return jpegSize(buf) || pngSize(buf) || webpSize(buf) || DEFAULT_SIZE;
}

function jpegSize(buf) {
	if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
	let offset = 2;
	let orientation = 1;
	let width = 0;
	let height = 0;
	while (offset + 8 < buf.length) {
		if (buf[offset] !== 0xff) break;
		const marker = buf[offset + 1];
		if (marker === 0xd8) { offset += 2; continue; }
		if (marker === 0xd9 || marker === 0xda) break;
		const size = buf.readUInt16BE(offset + 2);
		if (size < 2 || offset + 2 + size > buf.length) break;
		if (marker === 0xe1) orientation = exifOrientation(buf.subarray(offset + 4, offset + 2 + size)) || orientation;
		if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
			height = buf.readUInt16BE(offset + 5);
			width = buf.readUInt16BE(offset + 7);
		}
		offset += 2 + size;
	}
	if (!width || !height) return null;
	if (orientation >= 5 && orientation <= 8) return { width: height, height: width };
	return { width, height };
}

function exifOrientation(segment) {
	const marker = Buffer.from('Exif\0\0');
	const start = segment.indexOf(marker);
	if (start < 0) return 1;
	const tiff = start + marker.length;
	if (tiff + 8 > segment.length) return 1;
	const little = segment.toString('ascii', tiff, tiff + 2) === 'II';
	const u16 = (o) => little ? segment.readUInt16LE(o) : segment.readUInt16BE(o);
	const u32 = (o) => little ? segment.readUInt32LE(o) : segment.readUInt32BE(o);
	if (tiff + 8 > segment.length || u16(tiff + 2) !== 42) return 1;
	let ifd = tiff + u32(tiff + 4);
	if (ifd + 2 > segment.length) return 1;
	const count = u16(ifd);
	ifd += 2;
	for (let i = 0; i < count; i++) {
		const entry = ifd + i * 12;
		if (entry + 8 > segment.length) break;
		if (u16(entry) === 0x0112) return u16(entry + 8);
	}
	return 1;
}

function pngSize(buf) {
	if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
	return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function webpSize(buf) {
	if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
	const chunk = buf.toString('ascii', 12, 16);
	if (chunk === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
	if (chunk === 'VP8 ' && buf.length >= 30) return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
	if (chunk === 'VP8L' && buf.length >= 25) {
		const bits = buf.readUInt32LE(21);
		return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
	}
	return null;
}

function jobPath(jobsDir, requestId) {
	return path.join(jobsDir, crypto.createHash('md5').update(String(requestId)).digest('hex') + '.json');
}

function saveJob(jobsDir, requestId, job) {
	fs.mkdirSync(jobsDir, { recursive: true });
	const file = jobPath(jobsDir, requestId);
	const tmp = file + '.tmp';
	fs.writeFileSync(tmp, JSON.stringify(job));
	fs.renameSync(tmp, file);
}

function loadJob(jobsDir, requestId) {
	const file = jobPath(jobsDir, requestId);
	try {
		const stat = fs.statSync(file);
		if (Date.now() - stat.mtimeMs > JOB_TTL_MS) {
			fs.rmSync(file, { force: true });
			return null;
		}
		const data = JSON.parse(fs.readFileSync(file, 'utf8'));
		return data && typeof data === 'object' ? data : null;
	} catch (err) {
		return null;
	}
}

function mergeProvider(job, data) {
	const next = job && typeof job === 'object' ? job : {};
	let result = '';
	if (typeof data.resultImageUrl === 'string' && data.resultImageUrl) result = data.resultImageUrl;
	else if (typeof data.result_image_url === 'string' && data.result_image_url) result = data.result_image_url;
	if (result && isHttpUrl(result)) next.resultImageUrl = result;
	if (data.status_url && isHttpUrl(data.status_url)) next.status_url = String(data.status_url);
	if (data.response_url && isHttpUrl(data.response_url)) next.response_url = String(data.response_url);
	if (data.fal_request_id) next.fal_request_id = String(data.fal_request_id).slice(0, 120);
	else if (data.request_id && String(data.request_id) !== String(data.requestId || '')) {
		next.fal_request_id = String(data.request_id).slice(0, 120);
	}
	return next;
}

function finished(job) {
	return job && typeof job.resultImageUrl === 'string' && job.resultImageUrl ? job.resultImageUrl : '';
}

function readyResponse(res, jobsDir, requestId, job, resultUrl) {
	if (resultUrl === job.person) {
		fs.rmSync(jobPath(jobsDir, requestId), { force: true });
		return reply(res, 502, {
			code: 'tryon_no_change',
			message: 'Try-on could not be generated for this image. Please try a different photo, or try again in a moment.',
			data: { status: 502 },
		});
	}
	return reply(res, 200, { status: 'completed', resultImageUrl: resultUrl, request_id: requestId });
}

async function processJob(jobsDir, requestId, webhook, tempDir, publicPath, base) {
	const lock = jobPath(jobsDir, requestId) + '.lock';
	try {
		const fd = fs.openSync(lock, 'wx');
		fs.closeSync(fd);
	} catch (err) {
		return;
	}
	try {
		const job = loadJob(jobsDir, requestId);
		if (!job || job.resultImageUrl || job.submitted || !job.payload) return;
		job.attempts = (job.attempts || 0) + 1;
		saveJob(jobsDir, requestId, job);
		let response;
		try {
			response = await fetch(webhook, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(job.payload),
				signal: AbortSignal.timeout(90000),
			});
		} catch (err) {
			console.error('dressora webhook', err.message || err);
			return;
		}
		let data = null;
		try { data = await response.json(); } catch (err) { data = null; }
		const current = loadJob(jobsDir, requestId) || job;
		if (!response.ok) {
			current.error = data && typeof data.message === 'string' && data.message
				? data.message
				: 'The relay refused this try-on.';
			saveJob(jobsDir, requestId, current);
			return;
		}
		if (data && typeof data === 'object') {
			const merged = mergeProvider(current, data);
			if (merged.resultImageUrl || merged.status_url) merged.submitted = true;
			await localizeResult(merged, tempDir, publicPath, base);
			saveJob(jobsDir, requestId, merged);
		}
	} finally {
		fs.rmSync(lock, { force: true });
	}
}

function sweepOld(dir, maxAge, prefix) {
	let names = [];
	try { names = fs.readdirSync(dir); } catch (err) { return; }
	const now = Date.now();
	names.forEach((name) => {
		if (prefix && !name.startsWith(prefix)) return;
		const file = path.join(dir, name);
		try {
			const stat = fs.statSync(file);
			if (stat.isFile() && now - stat.mtimeMs > maxAge) fs.rmSync(file, { force: true });
		} catch (err) { /* ignore */ }
	});
}

module.exports = { createDressoraHandler };
