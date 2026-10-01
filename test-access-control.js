import mongoose from 'mongoose';
import Conversation from './src/models/Conversation.js';
import Bid from './src/models/Bid.js';
import Message from './src/models/Message.js';
import { getMessages, sendMessage } from './src/controllers/messageController.js';
import { isConversationParticipant } from './src/socket.js';
import productRoutes from './src/routes/productRoutes.js';
import { protect } from './src/middleware/authMiddleware.js';

process.env.NODE_ENV = 'test';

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

console.log('\n🧪 Access Control Test Suite\n');

const oid = () => new mongoose.Types.ObjectId();
const operatorId = oid();
const otherOperatorId = oid();
const vendorId = oid();
const otherVendorId = oid();

const conversation = { _id: oid(), operator: operatorId, vendor: vendorId, save: async () => {} };
const foreignBid = { _id: oid(), operator: otherOperatorId, vendor: otherVendorId };
const ownBid = { _id: oid(), operator: operatorId, vendor: vendorId };

// Mongoose query stubs: findById(...).select().lean() / .populate() / awaited directly
const chain = (value) => {
  const q = { select: () => q, lean: () => q, populate: () => q, sort: () => q, then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return q;
};
Conversation.findById = (id) => chain(String(id) === String(conversation._id) ? conversation : null);
Bid.findById = (id) => chain([ownBid, foreignBid].find((b) => String(b._id) === String(id)) || null);
Message.find = () => chain([]);
Message.create = async (doc) => ({ ...doc, _id: oid(), createdAt: new Date() });
Message.findById = () => chain({ content: 'hi' });

const call = async (handler, req) => {
  const res = createMockRes();
  await handler(req, res, (err) => err && console.error(err));
  return res;
};
const params = { id: conversation._id.toString() };

// --- Conversation messages (BOLA) -------------------------------------------
{
  const res = await call(getMessages, { params, user: { _id: otherOperatorId, role: 'operator' } });
  assert(res.statusCode === 403, 'Another operator cannot read a conversation\'s messages (403)');
}
{
  const res = await call(getMessages, { params, user: { _id: oid(), role: 'vendor' }, vendorId: otherVendorId });
  assert(res.statusCode === 403, 'A different vendor cannot read a conversation\'s messages (403)');
}
{
  const res = await call(getMessages, { params, user: { _id: operatorId, role: 'operator' } });
  assert(res.statusCode === 200, 'The conversation operator can read its messages');
}
{
  const res = await call(sendMessage, { params, body: { content: 'hello' }, user: { _id: otherOperatorId, role: 'operator' } });
  assert(res.statusCode === 403, 'Another operator cannot post into a conversation (403)');
}

// --- A message may only reference a deal that belongs to the same conversation -------
{
  const res = await call(sendMessage, {
    params,
    body: { content: 'deal', type: 'bid_received', bidId: foreignBid._id.toString() },
    user: { _id: operatorId, role: 'operator' },
  });
  assert(res.statusCode === 404, 'A deal from another conversation cannot be attached to a message (404)');
}
{
  const res = await call(sendMessage, {
    params,
    body: { content: 'deal', type: 'bid_received' },
    user: { _id: operatorId, role: 'operator' },
  });
  assert(res.statusCode === 404, 'A deal message without a bidId is rejected (404)');
}
{
  const res = await call(sendMessage, {
    params,
    body: { content: 'deal', type: 'bid_received', bidId: ownBid._id.toString() },
    user: { _id: operatorId, role: 'operator' },
  });
  assert(res.statusCode === 201, 'The conversation\'s own deal can still be attached');
}

// --- Socket room membership ------------------------------------------------------
{
  assert(await isConversationParticipant({ _id: operatorId, role: 'operator' }, conversation._id), 'Socket: conversation operator may join the room');
  assert(!(await isConversationParticipant({ _id: otherOperatorId, role: 'operator' }, conversation._id)), 'Socket: another operator may not join the room');
  assert(await isConversationParticipant({ _id: oid(), role: 'vendor', vendor: vendorId }, conversation._id), 'Socket: the conversation vendor may join the room');
  assert(!(await isConversationParticipant({ _id: oid(), role: 'vendor', vendor: otherVendorId }, conversation._id)), 'Socket: a different vendor may not join the room');
  assert(!(await isConversationParticipant({ _id: operatorId, role: 'operator' }, 'not-an-id')), 'Socket: an invalid conversation id is refused');
}

// --- Products require a login ------------------------------------------------------
{
  const layers = productRoutes.stack.map((layer) => layer.handle);
  assert(layers[0] === protect, 'Product routes are behind the authentication middleware');
  const res = createMockRes();
  let reachedNext = false;
  await protect({ headers: {} }, res, () => { reachedNext = true; });
  assert(res.statusCode === 401 && !reachedNext, 'A request without a token is rejected with 401');
}

console.log(`\n📊 Final Results: ${passed} Passed, ${failed} Failed\n`);
process.exit(failed > 0 ? 1 : 0);
