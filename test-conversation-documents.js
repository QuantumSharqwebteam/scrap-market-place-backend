import mongoose from 'mongoose';
import Conversation from './src/models/Conversation.js';
import { uploadConversationDocument } from './src/controllers/conversationController.js';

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

console.log('\n🧪 Conversation Documents Test Suite\n');

const operatorId = new mongoose.Types.ObjectId();
const otherOperatorId = new mongoose.Types.ObjectId();
const vendorId = new mongoose.Types.ObjectId();
const otherVendorId = new mongoose.Types.ObjectId();

const conversation = {
  _id: new mongoose.Types.ObjectId(),
  operator: operatorId,
  vendor: vendorId,
  documents: [],
  save: async function () {
    return this;
  },
};
Conversation.findById = async (id) => (String(id) === String(conversation._id) ? conversation : null);

const pdfFile = { originalname: 'Purity_Cert_8829.pdf', mimetype: 'application/pdf', size: 2400000, buffer: Buffer.from('%PDF-1.4') };
const call = async (req) => {
  const res = createMockRes();
  await uploadConversationDocument(req, res, (err) => err && console.error(err));
  return res;
};
const params = { id: conversation._id.toString() };

// Operator shares a document
{
  const res = await call({ params, user: { _id: operatorId, role: 'operator', fullName: 'Marcus Chen' }, file: pdfFile });
  const doc = conversation.documents[0];
  assert(
    res.statusCode === 201 && doc?.name === 'Purity_Cert_8829.pdf' && doc.size === 2400000 && doc.url.includes('conversation-docs/') &&
      doc.uploadedByName === 'Marcus Chen' && res.body.data.length === 1,
    'Operator can share a document; name, size, URL and uploader are stored'
  );
}

// The seller on the thread can share too
{
  const res = await call({
    params,
    user: { _id: new mongoose.Types.ObjectId(), role: 'vendor', fullName: 'Seller Rep' },
    vendorId,
    file: { ...pdfFile, originalname: 'Liability_Insurance.pdf', size: 1100000 },
  });
  assert(res.statusCode === 201 && conversation.documents.length === 2, 'The seller on the conversation can share a document');
}

// Outsiders are blocked
{
  const operatorRes = await call({ params, user: { _id: otherOperatorId, role: 'operator' }, file: pdfFile });
  const vendorRes = await call({ params, user: { _id: new mongoose.Types.ObjectId(), role: 'vendor' }, vendorId: otherVendorId, file: pdfFile });
  assert(operatorRes.statusCode === 403 && vendorRes.statusCode === 403 && conversation.documents.length === 2, 'Another operator or seller cannot add documents (403)');
}

// Validation
{
  const noFile = await call({ params, user: { _id: operatorId, role: 'operator' } });
  assert(noFile.statusCode === 400, 'Missing file is rejected with 400');
  const missing = await call({ params: { id: new mongoose.Types.ObjectId().toString() }, user: { _id: operatorId, role: 'operator' }, file: pdfFile });
  assert(missing.statusCode === 404, 'Unknown conversation returns 404');
}

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);
