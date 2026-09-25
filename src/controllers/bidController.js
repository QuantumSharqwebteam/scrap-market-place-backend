import Bid from '../models/Bid.js';
import Vendor from '../models/Vendor.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import { emitToConversation, emitToUser } from '../socket.js';

/**
 * @desc    Create a new Bid / Offer and automatically post a "bid_received" message in the conversation
 * @route   POST /api/bids
 * @access  Private (Operator or authenticated user)
 */
export const createBid = async (req, res, next) => {
  try {
    const operatorId = req.user._id || req.user.id;
    const {
      vendorId,
      lotId,
      batchTitle,
      material,
      quantityMT,
      unitPricePerKg,
      amount,
      currency = 'USD',
      notes = '',
    } = req.body;

    // Validate required fields
    if (!vendorId) {
      return res.status(400).json({ success: false, message: 'Vendor ID is required' });
    }
    if (!lotId || !lotId.trim()) {
      return res.status(400).json({ success: false, message: 'Lot / Batch ID is required' });
    }
    if (!material || !material.trim()) {
      return res.status(400).json({ success: false, message: 'Material specification is required' });
    }
    if (!quantityMT || Number(quantityMT) <= 0) {
      return res.status(400).json({ success: false, message: 'Quantity in MT must be greater than 0' });
    }
    if (!unitPricePerKg || Number(unitPricePerKg) <= 0) {
      return res.status(400).json({ success: false, message: 'Unit price ($/kg) must be greater than 0' });
    }

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    const numQty = Number(quantityMT);
    const numPrice = Number(unitPricePerKg);
    const calculatedAmount = amount ? Number(amount) : Number((numQty * 1000 * numPrice).toFixed(2));

    // 1. Create the Bid record in database
    const bid = await Bid.create({
      vendor: vendorId,
      operator: operatorId,
      lotId: lotId.trim(),
      batchTitle: batchTitle?.trim() || `${lotId.trim()} - ${numQty} MT ${material.trim()}`,
      material: material.trim(),
      quantityMT: numQty,
      unitPricePerKg: numPrice,
      amount: calculatedAmount,
      currency: currency || 'USD',
      status: 'pending',
      notes: notes?.trim() || '',
    });

    // 2. Find or create the conversation with this vendor
    let conversation = await Conversation.findOne({
      operator: operatorId,
      vendor: vendorId,
    });

    if (!conversation) {
      conversation = await Conversation.create({
        operator: operatorId,
        vendor: vendorId,
        lastMessageText: '',
        lastMessageAt: new Date(),
      });
    }

    // 3. Automatically create a "bid_received" type message linking the real Bid record
    const messageContent = `Bid Received: $${calculatedAmount.toLocaleString()} for ${numQty} MT of ${material.trim()} (Rate: $${numPrice.toFixed(2)}/kg)`;

    const message = await Message.create({
      conversation: conversation._id,
      sender: operatorId,
      senderRole: 'vendor', // Vendor is sending the bid to the marketplace operator
      senderName: vendor.companyName || vendor.vendorName || 'Vendor Partner',
      type: 'bid_received',
      content: messageContent,
      bid: bid._id,
      readBy: [operatorId],
    });

    const populatedMessage = await Message.findById(message._id)
      .populate('bid')
      .populate('sender', 'fullName email role jobTitle');

    // 4. Update conversation metadata
    conversation.lastMessage = message._id;
    conversation.lastMessageText = messageContent;
    conversation.lastMessageType = 'bid_received';
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();

    // 5. Emit real-time socket events
    emitToConversation(conversation._id.toString(), 'new_message', populatedMessage);
    emitToUser(operatorId.toString(), 'conversation_updated', {
      conversationId: conversation._id.toString(),
      lastMessage: populatedMessage,
      lastMessageAt: message.createdAt,
    });

    return res.status(201).json({
      success: true,
      message: 'Bid created successfully and notification sent to conversation thread',
      data: {
        bid,
        message: populatedMessage,
        conversationId: conversation._id,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all bids for authenticated operator
 * @route   GET /api/bids
 * @access  Private
 */
export const getBids = async (req, res, next) => {
  try {
    const operatorId = req.user._id || req.user.id;
    const { status, vendorId } = req.query;

    const query = { operator: operatorId };
    if (status && status !== 'all') query.status = status;
    if (vendorId) query.vendor = vendorId;

    const bids = await Bid.find(query)
      .populate('vendor', 'companyName vendorName location primaryMaterial status complianceLabel')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      data: bids,
      count: bids.length,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Accept a bid/offer
 * @route   POST /api/bids/:id/accept
 * @access  Private
 */
export const acceptBid = async (req, res, next) => {
  try {
    const operatorId = (req.user._id || req.user.id).toString();
    const bid = await Bid.findById(req.params.id);

    if (!bid) {
      return res.status(404).json({ success: false, message: 'Bid not found' });
    }

    if (bid.operator.toString() !== operatorId) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not own this bid' });
    }

    bid.status = 'accepted';
    await bid.save();

    // Post an accept message to the conversation
    const conversation = await Conversation.findOne({
      operator: bid.operator,
      vendor: bid.vendor,
    });

    if (conversation) {
      const message = await Message.create({
        conversation: conversation._id,
        sender: req.user._id,
        senderRole: 'operator',
        senderName: req.user.fullName || 'Operator',
        type: 'text',
        content: `✅ Bid Accepted: Offer of $${bid.amount.toLocaleString()} for ${bid.quantityMT} MT (${bid.lotId}) was accepted. Order will now proceed to fulfillment.`,
        bid: bid._id,
        readBy: [req.user._id],
      });

      conversation.lastMessage = message._id;
      conversation.lastMessageText = message.content;
      conversation.lastMessageAt = message.createdAt;
      await conversation.save();

      const populatedMessage = await Message.findById(message._id).populate('bid');
      emitToConversation(conversation._id.toString(), 'new_message', populatedMessage);
      emitToConversation(conversation._id.toString(), 'bid_updated', bid);
    }

    return res.status(200).json({
      success: true,
      message: 'Bid accepted successfully',
      data: bid,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Decline a bid/offer
 * @route   POST /api/bids/:id/decline
 * @access  Private
 */
export const declineBid = async (req, res, next) => {
  try {
    const operatorId = (req.user._id || req.user.id).toString();
    const bid = await Bid.findById(req.params.id);

    if (!bid) {
      return res.status(404).json({ success: false, message: 'Bid not found' });
    }

    if (bid.operator.toString() !== operatorId) {
      return res.status(403).json({ success: false, message: 'Forbidden: You do not own this bid' });
    }

    bid.status = 'declined';
    await bid.save();

    const conversation = await Conversation.findOne({
      operator: bid.operator,
      vendor: bid.vendor,
    });

    if (conversation) {
      const message = await Message.create({
        conversation: conversation._id,
        sender: req.user._id,
        senderRole: 'operator',
        senderName: req.user.fullName || 'Operator',
        type: 'text',
        content: `❌ Bid Declined: Offer of $${bid.amount.toLocaleString()} for ${bid.quantityMT} MT (${bid.lotId}) was declined.`,
        bid: bid._id,
        readBy: [req.user._id],
      });

      conversation.lastMessage = message._id;
      conversation.lastMessageText = message.content;
      conversation.lastMessageAt = message.createdAt;
      await conversation.save();

      const populatedMessage = await Message.findById(message._id).populate('bid');
      emitToConversation(conversation._id.toString(), 'new_message', populatedMessage);
      emitToConversation(conversation._id.toString(), 'bid_updated', bid);
    }

    return res.status(200).json({
      success: true,
      message: 'Bid declined',
      data: bid,
    });
  } catch (error) {
    next(error);
  }
};
