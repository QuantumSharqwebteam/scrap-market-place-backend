import Conversation from '../models/Conversation.js';
import Vendor from '../models/Vendor.js';
import Message from '../models/Message.js';
import { uploadBufferToS3 } from '../services/s3Service.js';

/**
 * @desc    Get all conversations for current user/operator
 * @route   GET /api/conversations
 * @access  Private
 */
export const getConversations = async (req, res, next) => {
  try {
    const userId = req.user._id || req.user.id;
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';
    const query = isVendor ? { vendor: req.vendorId } : { operator: userId };

    const conversations = await Conversation.find(query)
      .populate('vendor', 'companyName vendorName licenseNumber location hqLocation materialType primaryMaterial status complianceStatus complianceLabel leadManagerName secureEmail brandLogoUrl')
      .populate('operator', 'fullName jobTitle email role')
      .populate({
        path: 'lastMessage',
        populate: {
          path: 'bid',
          select: 'lotId batchTitle material quantityMT unitPricePerKg amount currency status',
        },
      })
      .sort({ lastMessageAt: -1 });

    return res.status(200).json({
      success: true,
      data: conversations,
      count: conversations.length,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single conversation by ID
 * @route   GET /api/conversations/:id
 * @access  Private
 */
export const getConversationById = async (req, res, next) => {
  try {
    const userId = (req.user._id || req.user.id).toString();
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';

    const conversation = await Conversation.findById(req.params.id)
      .populate('vendor', 'companyName vendorName licenseNumber location hqLocation materialType primaryMaterial status complianceStatus complianceLabel leadManagerName secureEmail brandLogoUrl')
      .populate('operator', 'fullName jobTitle email role')
      .populate({
        path: 'lastMessage',
        populate: {
          path: 'bid',
          select: 'lotId batchTitle material quantityMT unitPricePerKg amount currency status',
        },
      });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found',
      });
    }

    // Scoping authorization check
    const isAuthorized = isVendor
      ? conversation.vendor?._id?.toString() === req.vendorId?.toString()
      : conversation.operator?._id?.toString() === userId;

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to view this conversation',
      });
    }

    return res.status(200).json({
      success: true,
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get or create conversation for a specific vendor
 * @route   POST /api/conversations/vendor/:vendorId
 * @access  Private
 */
export const getOrCreateConversation = async (req, res, next) => {
  try {
    const operatorId = req.user._id || req.user.id;
    const { vendorId } = req.params;

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor not found',
      });
    }

    // Authorize: Operator can only create conversation with vendors they added/own
    if (vendor.addedBy.toString() !== operatorId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You are not authorized to message this vendor',
      });
    }

    let conversation = await Conversation.findOne({
      operator: operatorId,
      vendor: vendorId,
    })
      .populate('vendor', 'companyName vendorName licenseNumber location hqLocation materialType primaryMaterial status complianceStatus complianceLabel leadManagerName secureEmail')
      .populate({
        path: 'lastMessage',
        populate: {
          path: 'bid',
          select: 'lotId batchTitle material quantityMT unitPricePerKg amount currency status',
        },
      });

    if (!conversation) {
      conversation = await Conversation.create({
        operator: operatorId,
        vendor: vendorId,
        lastMessageText: 'Conversation started',
        lastMessageAt: new Date(),
      });

      conversation = await Conversation.findById(conversation._id)
        .populate('vendor', 'companyName vendorName licenseNumber location hqLocation materialType primaryMaterial status complianceStatus complianceLabel leadManagerName secureEmail');
    }

    return res.status(200).json({
      success: true,
      data: conversation,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Share a document (PDF / JPG / PNG) in a conversation
 * @route   POST /api/conversations/:id/documents
 * @access  Private (participants of the conversation)
 */
export const uploadConversationDocument = async (req, res, next) => {
  try {
    const userId = (req.user._id || req.user.id).toString();
    const isVendor = (req.user.role || '').toLowerCase() === 'vendor';

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please choose a document to upload' });
    }

    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      return res.status(404).json({ success: false, message: 'Conversation not found' });
    }

    const isParticipant = isVendor
      ? conversation.vendor?.toString() === req.vendorId?.toString()
      : conversation.operator?.toString() === userId;
    if (!isParticipant) {
      return res.status(403).json({ success: false, message: 'Forbidden: You are not part of this conversation' });
    }

    const { fileUrl } = await uploadBufferToS3({
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      fileType: req.file.mimetype,
      folder: 'conversation-docs',
    });

    conversation.documents.push({
      name: req.file.originalname,
      url: fileUrl,
      contentType: req.file.mimetype,
      size: req.file.size,
      uploadedBy: req.user._id,
      uploadedByName: req.user.fullName || '',
      uploadedAt: new Date(),
    });
    await conversation.save();

    return res.status(201).json({
      success: true,
      message: 'Document shared successfully',
      data: conversation.documents,
    });
  } catch (error) {
    next(error);
  }
};
