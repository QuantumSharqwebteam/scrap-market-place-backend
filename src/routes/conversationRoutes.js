import express from 'express';
import {
  getConversations,
  getConversationById,
  getOrCreateConversation,
} from '../controllers/conversationController.js';
import {
  getMessages,
  sendMessage,
} from '../controllers/messageController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// All conversation & message routes require authentication
router.use(protect);

router.route('/')
  .get(getConversations);

router.route('/vendor/:vendorId')
  .post(getOrCreateConversation);

router.route('/:id')
  .get(getConversationById);

router.route('/:id/messages')
  .get(getMessages)
  .post(sendMessage);

export default router;
