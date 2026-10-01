import http from 'http';
import express from 'express';
import Lot from './src/models/Lot.js';
import { uploadLotPhotos, deleteLotPhoto } from './src/controllers/lotController.js';
import {
  uploadLotPhotosMiddleware,
  MAX_LOT_PHOTO_SIZE,
  MAX_LOT_PHOTOS_PER_UPLOAD,
} from './src/middleware/uploadMiddleware.js';

process.env.NODE_ENV = 'test';
process.env.AWS_BUCKET_NAME = process.env.AWS_BUCKET_NAME || 'test-bucket';

let passed = 0;
let failed = 0;
const assert = (condition, name) => {
  if (condition) {
    console.log(`✅ [PASS] ${name}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${name}`);
    failed++;
  }
};

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(data) {
    this.body = data;
    return this;
  },
});

// Minimal valid file headers (signature bytes are what the server checks)
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(16)]);
const TEXT = Buffer.from('this is definitely not an image');

const file = (name, mimetype, buffer) => ({ originalname: name, mimetype, buffer });

// ---------------------------------------------------------------------------
// In-memory lots
// ---------------------------------------------------------------------------
const LOT_ID = '67bcb0010000000000000a01';
const OWNER_VENDOR = 'vnd_owner';
const OTHER_VENDOR = 'vnd_other';

let lot;
const resetLot = (photos = []) => {
  lot = {
    _id: LOT_ID,
    lotId: '#PH-0001',
    vendor: OWNER_VENDOR,
    photos: [...photos],
    save: async function () {
      return this;
    },
  };
};
Lot.findById = async (id) => (String(id) === LOT_ID ? lot : null);

const ownerReq = (extra = {}) => ({ vendorId: OWNER_VENDOR, params: { id: LOT_ID }, files: [], ...extra });

async function run() {
  console.log('\n====================================================');
  console.log('🧪 Starting Lot Photo Upload Test Suite');
  console.log('====================================================\n');

  // -------------------------------------------------------------------------
  // Controller: ownership & validation
  // -------------------------------------------------------------------------
  resetLot();

  let res = createMockRes();
  await uploadLotPhotos({ params: { id: LOT_ID }, files: [file('a.png', 'image/png', PNG)] }, res, () => {});
  assert(res.statusCode === 403, 'Upload: Operators / users without a vendor profile are rejected (403)');

  res = createMockRes();
  await uploadLotPhotos(ownerReq({ vendorId: OTHER_VENDOR, files: [file('a.png', 'image/png', PNG)] }), res, () => {});
  assert(res.statusCode === 403 && lot.photos.length === 0, "Upload: A different vendor cannot add photos to someone else's lot (403)");

  res = createMockRes();
  await uploadLotPhotos(ownerReq({ params: { id: 'not-an-id' } }), res, () => {});
  assert(res.statusCode === 400, 'Upload: Invalid lot ID rejected (400)');

  res = createMockRes();
  await uploadLotPhotos(ownerReq({ params: { id: '67bcb0010000000000000bbb' } }), res, () => {});
  assert(res.statusCode === 404, 'Upload: Unknown lot returns 404');

  res = createMockRes();
  await uploadLotPhotos(ownerReq(), res, () => {});
  assert(res.statusCode === 400, 'Upload: No files selected rejected (400)');

  res = createMockRes();
  await uploadLotPhotos(ownerReq({ files: [file('fake.png', 'image/png', TEXT)] }), res, () => {});
  assert(
    res.statusCode === 400 && lot.photos.length === 0,
    'Upload: File whose contents are not an image is rejected even if it claims image/png'
  );

  // -------------------------------------------------------------------------
  // Controller: successful uploads
  // -------------------------------------------------------------------------
  res = createMockRes();
  await uploadLotPhotos(
    ownerReq({
      files: [file('one.png', 'image/png', PNG), file('two.jpg', 'image/jpeg', JPEG), file('three.webp', 'image/webp', WEBP)],
    }),
    res,
    (err) => err && console.error(err)
  );
  assert(res.statusCode === 200 && res.body.uploadedCount === 3, 'Upload: PNG, JPEG and WEBP accepted (200)');
  assert(
    lot.photos.length === 3 && lot.photos.every((u) => u.includes('/lot-photos/')),
    "Upload: Photo URLs saved on the lot's photos array under lot-photos/"
  );
  assert(
    /\/lot-photos\/\d+-[a-z0-9]+-photo\.png$/.test(lot.photos[0]) &&
      /-photo\.jpg$/.test(lot.photos[1]) &&
      /-photo\.webp$/.test(lot.photos[2]) &&
      !lot.photos.some((u) => /one|two|three/.test(u.split('/').pop())),
    'Upload: Stored file extension comes from the detected image type, not the client file name'
  );
  assert(Array.isArray(res.body.photos) && res.body.photos.length === 3, 'Upload: Response returns the updated photos list');

  // -------------------------------------------------------------------------
  // Controller: photo cap
  // -------------------------------------------------------------------------
  resetLot(Array.from({ length: 11 }, (_, i) => `https://example.test/lot-photos/${i}-x-photo.jpg`));
  res = createMockRes();
  await uploadLotPhotos(ownerReq({ files: [file('a.png', 'image/png', PNG), file('b.png', 'image/png', PNG)] }), res, () => {});
  assert(res.statusCode === 400 && lot.photos.length === 11, 'Upload: Exceeding the per-lot photo limit is rejected (400)');

  // -------------------------------------------------------------------------
  // Controller: storage not configured -> fails loudly, stores nothing
  // -------------------------------------------------------------------------
  resetLot();
  const savedEnv = { NODE_ENV: process.env.NODE_ENV };
  const awsKeys = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_BUCKET_NAME'];
  awsKeys.forEach((k) => {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  });
  process.env.NODE_ENV = 'production';
  res = createMockRes();
  await uploadLotPhotos(ownerReq({ files: [file('a.png', 'image/png', PNG)] }), res, () => {});
  Object.entries(savedEnv).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  });
  assert(
    res.statusCode === 503 && lot.photos.length === 0,
    'Upload: Missing storage configuration returns 503 and no fake URL is saved'
  );

  // -------------------------------------------------------------------------
  // Controller: delete
  // -------------------------------------------------------------------------
  resetLot([
    'https://bucket.s3.amazonaws.com/lot-photos/1700000000-abc123-photo.jpg',
    'https://images.example.test/stock/seeded-image.jpg?w=800',
  ]);

  res = createMockRes();
  await deleteLotPhoto(
    { vendorId: OTHER_VENDOR, params: { id: LOT_ID, photoId: '1700000000-abc123-photo.jpg' } },
    res,
    () => {}
  );
  assert(res.statusCode === 403 && lot.photos.length === 2, "Delete: Another vendor cannot remove a lot's photos (403)");

  res = createMockRes();
  await deleteLotPhoto({ vendorId: OWNER_VENDOR, params: { id: LOT_ID, photoId: 'missing.jpg' } }, res, () => {});
  assert(res.statusCode === 404, 'Delete: Unknown photo returns 404');

  res = createMockRes();
  await deleteLotPhoto(
    { vendorId: OWNER_VENDOR, params: { id: LOT_ID, photoId: '1700000000-abc123-photo.jpg' } },
    res,
    (err) => err && console.error(err)
  );
  assert(
    res.statusCode === 200 && lot.photos.length === 1 && lot.photos[0].includes('seeded-image'),
    'Delete: Owner can remove a photo by its file name'
  );

  res = createMockRes();
  await deleteLotPhoto({ vendorId: OWNER_VENDOR, params: { id: LOT_ID, photoId: 'seeded-image.jpg' } }, res, () => {});
  assert(res.statusCode === 200 && lot.photos.length === 0, 'Delete: Photos with external URLs / query strings can also be removed');

  // -------------------------------------------------------------------------
  // Middleware: real multipart requests
  // -------------------------------------------------------------------------
  const app = express();
  app.post('/photos', uploadLotPhotosMiddleware, (req, res) =>
    res.json({ success: true, count: req.files.length, names: req.files.map((f) => f.originalname) })
  );
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  const send = async (parts, field = 'photos') => {
    const form = new FormData();
    parts.forEach(({ name, type, data }) => form.append(field, new Blob([data], { type }), name));
    const r = await fetch(`http://127.0.0.1:${port}/photos`, { method: 'POST', body: form });
    return { status: r.status, body: await r.json() };
  };

  let out = await send([
    { name: 'a.png', type: 'image/png', data: PNG },
    { name: 'b.jpg', type: 'image/jpeg', data: JPEG },
  ]);
  assert(out.status === 200 && out.body.count === 2, 'Middleware: Multiple valid images accepted via multipart "photos" field');

  out = await send([{ name: 'vector.svg', type: 'image/svg+xml', data: Buffer.from('<svg/>') }]);
  assert(out.status === 400 && /Unsupported file format/.test(out.body.message), 'Middleware: SVG is rejected (can carry scripts)');

  out = await send([{ name: 'doc.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.4') }]);
  assert(out.status === 400 && /Unsupported file format/.test(out.body.message), 'Middleware: Non-image files rejected with a clear message');

  out = await send([{ name: 'big.jpg', type: 'image/jpeg', data: Buffer.alloc(MAX_LOT_PHOTO_SIZE + 1024) }]);
  assert(out.status === 400 && /File size too large/.test(out.body.message), 'Middleware: Oversized photo rejected ("File size too large")');

  out = await send(
    Array.from({ length: MAX_LOT_PHOTOS_PER_UPLOAD + 1 }, (_, i) => ({ name: `p${i}.png`, type: 'image/png', data: PNG }))
  );
  assert(out.status === 400 && /up to/.test(out.body.message), 'Middleware: Too many files in one request rejected');

  out = await send([{ name: 'a.png', type: 'image/png', data: PNG }], 'wrongfield');
  assert(out.status === 400, 'Middleware: Unexpected form field name rejected');

  await new Promise((resolve) => server.close(resolve));

  console.log('\n====================================================');
  console.log(`📊 Final Results: ${passed} Passed, ${failed} Failed`);
  console.log('====================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
