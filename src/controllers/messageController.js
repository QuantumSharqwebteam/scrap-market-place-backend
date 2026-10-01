import Message from '../models/Message.js';
import Conversation from '../models/Conversation.js';
import Bid from '../models/Bid.js';
import { emitToConversation, emitToUser } from '../socket.js';

/**
 * @desc    Get message history for a conversation
 * @route   GET /api/conversations/:id/messages
 * @access  Private
 */
export const getMessages = async (req, res, next) => {
  try {
    const userId = (req.user._id || req.user.id).toString();
    const { id: conversationId } = req.params;

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found',
      });
    }

    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const isAuthorized = isVendor
      ? conversation.vendor?.toString() === req.vendorId?.toString()
      : conversation.operator?.toString() === userId;

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to view messages in this conversation',
      });
    }

    const messages = await Message.find({ conversation: conversationId })
      .populate('bid')
      .populate('sender', 'fullName email role jobTitle')
      .sort({ createdAt: 1 });

    return res.status(200).json({
      success: true,
      data: messages,
      count: messages.length,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Send a new message in a conversation
 * @route   POST /api/conversations/:id/messages
 * @access  Private
 */
export const sendMessage = async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const { id: conversationId } = req.params;
    const { content, type = 'text', bidId } = req.body;

    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Message content cannot be empty',
      });
    }

    const conversation = await Conversation.findById(conversationId).populate('vendor');
    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found',
      });
    }

    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const isAuthorized = isVendor
      ? conversation.vendor?._id?.toString() === req.vendorId?.toString() || conversation.vendor?.toString() === req.vendorId?.toString()
      : conversation.operator?.toString() === userId.toString();

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to send messages in this conversation',
      });
    }

    let resolvedBid = null;
    if (type === 'bid_received' || bidId) {
      // Only a deal that belongs to this conversation can be attached to a message
      resolvedBid = bidId ? await Bid.findById(bidId) : null;
      const bidBelongsHere =
        resolvedBid &&
        String(resolvedBid.operator) === String(conversation.operator) &&
        String(resolvedBid.vendor) === String(conversation.vendor?._id || conversation.vendor);
      if (!bidBelongsHere) {
        return res.status(404).json({ success: false, message: 'Deal not found in this conversation' });
      }
    }

    // Create the new message
    const message = await Message.create({
      conversation: conversationId,
      sender: userId,
      senderRole: isVendor ? 'vendor' : 'operator',
      senderName: req.user.fullName || (isVendor ? (conversation.vendor?.vendorName || conversation.vendor?.companyName || 'Vendor') : 'Operator'),
      type: type === 'bid_received' ? 'bid_received' : 'text',
      content: content.trim(),
      bid: resolvedBid ? resolvedBid._id : null,
      readBy: [userId],
    });

    const populatedMessage = await Message.findById(message._id)
      .populate('bid')
      .populate('sender', 'fullName email role jobTitle');

    // Update conversation last message metadata
    conversation.lastMessage = message._id;
    conversation.lastMessageText = message.content;
    conversation.lastMessageType = message.type;
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();

    // Emit real-time Socket.io events
    emitToConversation(conversationId, 'new_message', populatedMessage);
    emitToUser(conversation.operator.toString(), 'conversation_updated', {
      conversationId,
      lastMessage: populatedMessage,
      lastMessageAt: message.createdAt,
    });

    return res.status(201).json({
      success: true,
      data: populatedMessage,
    });
  } catch (error) {
    next(error);
  }
};
