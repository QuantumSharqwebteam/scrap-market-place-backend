import Lot from '../models/Lot.js';
import Vendor from '../models/Vendor.js';
import Order from '../models/Order.js';
import Review from '../models/Review.js';
import Bid from '../models/Bid.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import ListingOption from '../models/ListingOption.js';
import { uploadBufferToS3, deleteObjectFromS3 } from '../services/s3Service.js';
import { LOT_PHOTO_TYPES, MAX_LOT_PHOTO_SIZE } from '../middleware/uploadMiddleware.js';
import User from '../models/User.js';
import { formatINR, formatRate } from '../utils/currency.js';
import { emitToConversation, emitToUser } from '../socket.js';

// Seed Initial Marketplace Lots if Database has none
// Escape user-supplied text so it is matched literally inside a RegExp
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const seedLotsIfEmpty = async (operatorId) => {
  // Sample lots are for local testing only; never create them in a production database
  if (process.env.NODE_ENV === 'production') return;
  try {
    const count = await Lot.countDocuments();
    if (count > 0) return;

    let vendor = await Vendor.findOne();
    if (!vendor && operatorId) {
      vendor = await Vendor.create({
        companyName: 'Apex Recovery Co.',
        vendorName: 'Apex Recovery Co.',
        licenseNumber: 'LIC-IND-9921-DET',
        hqLocation: 'Bhiwandi Facility Yard #3, Maharashtra',
        location: 'Bhiwandi Facility Yard #3, Maharashtra',
        materialType: 'Lead-Acid Batteries',
        primaryMaterial: 'Lead-Acid Batteries',
        monthlyCapacity: 1200,
        volumeTons: 1200,
        leadManagerName: 'Marcus Vance',
        secureEmail: 'm.vance@apexrecovery.com',
        status: 'active',
        complianceStatus: 'compliant',
        complianceLabel: 'ISO 14001',
        complianceCertifications: ['ISO 14001', 'R2v3 Certified', 'EPA Compliant'],
        addedBy: operatorId,
      });
    }

    if (!vendor) return;

    const sampleLots = [
      {
        lotId: '#AX-9044',
        title: 'Batch #8829 - 40 Tons Lead Scrap & VRLA Cells',
        material: 'Mixed VRLA & Industrial Lead Scrap',
        description:
          'High-density drained industrial lead scrap sourced from primary telecom standby power systems and automotive battery cells. Acid neutralised and ready for immediate furnace smelting. Full chain of custody and chemical assay report available in manifest.',
        vendor: vendor._id,
        photos: [
          'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1000&q=80',
          'https://images.unsplash.com/photo-1578575437130-527eed3abbec?auto=format&fit=crop&w=800&q=80',
          'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?auto=format&fit=crop&w=800&q=80',
          'https://images.unsplash.com/photo-1581092335397-9583fe92d232?auto=format&fit=crop&w=800&q=80',
        ],
        pricePerKg: 165,
        priceChangePercentage: 2.4,
        priceHistory: [
          { date: new Date(Date.now() - 14 * 24 * 3600 * 1000), price: 158 },
          { date: new Date(Date.now() - 7 * 24 * 3600 * 1000), price: 162 },
          { date: new Date(), price: 165 },
        ],
        quantity: 40.0,
        unit: 'MT',
        leadPurity: 99.97,
        grade: 'Grade A - Refined Secondary',
        location: 'Bhiwandi Facility Yard #3, Maharashtra',
        region: 'Maharashtra',
        packagingDetails: [
          'Shrink-wrapped Euro pallets (approx. 1.0 MT per pallet)',
          'Acid-drained, triple-rinsed and neutralised according to EPA 40 CFR guidelines',
          'Packed on heavy-duty timber skids with reinforced steel banding',
          'Direct forklift and container loading ramp access on site',
        ],
        shippingTerms: {
          termType: 'Ex-Works (EXW)',
          description: 'Buyer arranges pickup from vendor industrial yard in Bhiwandi, Maharashtra.',
          availablePickupDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        },
        complianceCertifications: ['ISO 14001', 'R2v3 Certified', 'EPA Compliant', 'OSHA 1910'],
        status: 'Available',
        manifestDocUrl: vendor.certificationPdfUrl || 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
      },
      {
        lotId: '#AX-9880',
        title: 'Batch #8810 - 120 Tons Soft Lead Ingots 99.985%',
        material: 'Refined Soft Lead Ingots',
        description:
          'Pure secondary soft lead ingots cast to 25kg standard blocks. Low bismuth and antimony content, ideal for radiation shielding and battery plate manufacturing.',
        vendor: vendor._id,
        photos: [
          'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?auto=format&fit=crop&w=1000&q=80',
          'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
        ],
        pricePerKg: 199,
        priceChangePercentage: 1.8,
        priceHistory: [
          { date: new Date(Date.now() - 7 * 24 * 3600 * 1000), price: 195 },
          { date: new Date(), price: 199 },
        ],
        quantity: 120.0,
        unit: 'MT',
        leadPurity: 99.985,
        grade: 'Pure Soft Lead 99.985%',
        location: 'Sanand GIDC Scrap Terminal, Gujarat',
        region: 'Gujarat',
        packagingDetails: [
          'Strapped bundles of 40 ingots (1 MT per bundle)',
          'Wooden spacers with weatherproof vinyl covering',
        ],
        shippingTerms: {
          termType: 'FOB Sanand',
          description: 'Seller handles dock loading; freight arranged by buyer.',
          availablePickupDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
        },
        complianceCertifications: ['ISO 9001', 'ISO 14001', 'REACH Compliant'],
        status: 'Ready for Pickup',
      },
      {
        lotId: '#AX-8795',
        title: 'Batch #8795 - 22 Tons Lead-Acid Automotive Scrap',
        material: 'Drained Automotive Lead-Acid Batteries',
        description:
          'High recovery yield lead scrap from automotive starting-lighting-ignition (SLI) batteries. Inspected and certified dry-shipped.',
        vendor: vendor._id,
        photos: [
          'https://images.unsplash.com/photo-1578575437130-527eed3abbec?auto=format&fit=crop&w=1000&q=80',
        ],
        pricePerKg: 159,
        priceChangePercentage: -0.5,
        priceHistory: [
          { date: new Date(Date.now() - 7 * 24 * 3600 * 1000), price: 160 },
          { date: new Date(), price: 159 },
        ],
        quantity: 22.0,
        unit: 'MT',
        leadPurity: 97.8,
        grade: 'Standard Secondary Scrap',
        location: 'Manesar Depot #12, Gurugram, Haryana',
        region: 'Delhi NCR',
        packagingDetails: ['Bulk lined Gaylord boxes on heavy pallets'],
        shippingTerms: {
          termType: 'Ex-Works (EXW)',
          description: 'Immediate warehouse loading dock availability.',
          availablePickupDate: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
        },
        complianceCertifications: ['ISO 14001', 'EPA Title 40'],
        status: 'Available',
      },
    ];

    await Lot.insertMany(sampleLots);

    // Also seed a couple of real verified reviews for Apex Recovery Co.
    const reviewCount = await Review.countDocuments({ vendor: vendor._id });
    if (reviewCount === 0 && operatorId) {
      await Review.create([
        {
          vendor: vendor._id,
          reviewer: operatorId,
          reviewerName: 'Marcus Chen',
          reviewerCompany: 'Industrial Lead Ops',
          rating: 5,
          title: 'Consistent assay purity & prompt EXW loading',
          content:
            'We have completed three 40 MT purchase orders with Apex Recovery. The battery scrap was cleanly drained with virtually zero acid residue, and the purity assay was verified at 99.97% on our laboratory spectrometer.',
          isVerifiedPurchase: true,
        },
        {
          vendor: vendor._id,
          reviewer: operatorId,
          reviewerName: 'Elena Rostova',
          reviewerCompany: 'Great Lakes Smelting Corp',
          rating: 5,
          title: 'Outstanding compliance documentation and ISO standards',
          content:
            'Manifests, hazardous waste chain of custody, and weight slips were provided within 2 hours of container pickup. Smooth logistics every time.',
          isVerifiedPurchase: true,
        },
      ]);
    }
  } catch (err) {
    console.error('Error seeding marketplace lots:', err);
  }
};

/**
 * @desc    Get all marketplace lots with search, material filter, and sorting
 * @route   GET /api/lots
 * @access  Private (Authenticated)
 */
export const getLots = async (req, res, next) => {
  try {
    const operatorId = req.user?._id || req.user?.id;
    await seedLotsIfEmpty(operatorId);

    const { search, material, materials, region, purityGrade, minPrice, maxPrice, status, sort } = req.query;

    // Vendor drafts are never shown in the marketplace
    const visibleQuery = { isDraft: { $ne: true }, status: { $ne: 'draft' } };
    const query = { ...visibleQuery };

    if (status && status !== 'all' && status !== 'draft') {
      query.status = status;
    }

    // Material filter: exact values (comma-separated list, or legacy single `material`)
    const materialList = String(materials ?? (material && material !== 'all' ? material : ''))
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
    if (materialList.length) {
      query.material = { $in: materialList.map((m) => new RegExp(`^${escapeRegex(m)}$`, 'i')) };
    }

    if (region && region !== 'all') {
      // Case-insensitive match on the lot's region, or on its location text
      const regionRegex = new RegExp(`^${escapeRegex(String(region).trim())}$`, 'i');
      const locationRegex = new RegExp(escapeRegex(String(region).trim()), 'i');
      query.$and = [...(query.$and || []), { $or: [{ region: regionRegex }, { location: locationRegex }] }];
    }

    // Purity grade buckets are stored in the database (minimum purity %; 0 = any)
    const purityOptions = await ListingOption.find({ category: 'purity_grade', isActive: true }).sort({
      sortOrder: 1,
      label: 1,
    });
    if (purityGrade && purityGrade !== 'all') {
      const grade = purityOptions.find((o) => o.value === purityGrade);
      if (!grade) {
        return res.status(400).json({ success: false, message: 'Unknown purity grade filter' });
      }
      if (Number(grade.defaultPurity) > 0) {
        query.leadPurity = { $gte: Number(grade.defaultPurity) };
      }
    }

    // Price range (USD/kg)
    const parsePrice = (value) => (value === undefined || value === '' ? null : Number(value));
    const min = parsePrice(minPrice);
    const max = parsePrice(maxPrice);
    if ((min !== null && (Number.isNaN(min) || min < 0)) || (max !== null && (Number.isNaN(max) || max < 0))) {
      return res.status(400).json({ success: false, message: 'Price range must be positive numbers' });
    }
    if (min !== null && max !== null && min > max) {
      return res.status(400).json({ success: false, message: 'Minimum price cannot exceed maximum price' });
    }
    if (min !== null || max !== null) {
      query.pricePerKg = {};
      if (min !== null) query.pricePerKg.$gte = min;
      if (max !== null) query.pricePerKg.$lte = max;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [
        { lotId: searchRegex },
        { title: searchRegex },
        { material: searchRegex },
        { location: searchRegex },
        { grade: searchRegex },
      ];
    }

    let sortOptions = { createdAt: -1 };
    if (sort === 'price-asc') sortOptions = { pricePerKg: 1 };
    else if (sort === 'price-desc') sortOptions = { pricePerKg: -1 };
    else if (sort === 'quantity-desc') sortOptions = { quantity: -1 };
    else if (sort === 'purity-desc') sortOptions = { leadPurity: -1 };

    const lots = await Lot.find(query)
      .populate('vendor', 'companyName vendorName location hqLocation complianceLabel complianceCertifications rating brandLogoUrl')
      .sort(sortOptions);

    // This operator's own latest bid per lot (never other buyers' bids)
    const latestBidByLot = {};
    if (operatorId && lots.length) {
      const bids = await Bid.find({ operator: operatorId, lot: { $in: lots.map((l) => l._id) } })
        .sort({ createdAt: -1 })
        .select('lot unitPricePerKg status createdAt');
      for (const bid of bids) {
        const key = String(bid.lot);
        if (!latestBidByLot[key]) {
          latestBidByLot[key] = {
            unitPricePerKg: bid.unitPricePerKg,
            status: bid.status,
            createdAt: bid.createdAt,
          };
        }
      }
    }

    const bookmarked = new Set((req.user?.bookmarkedLots || []).map(String));

    const lotsWithUserData = lots.map((lot) => {
      const data = typeof lot.toJSON === 'function' ? lot.toJSON() : { ...lot };
      return {
        ...data,
        myLatestBid: latestBidByLot[String(lot._id)] || null,
        isBookmarked: bookmarked.has(String(lot._id)),
      };
    });

    // Filter options, all from the database (independent of active filters)
    const categories = (await Lot.distinct('material', visibleQuery))
      .filter((m) => typeof m === 'string' && m.trim())
      .sort((a, b) => a.localeCompare(b));
    const regionOptions = await ListingOption.find({ category: 'region', isActive: true }).sort({
      sortOrder: 1,
      label: 1,
    });

    return res.status(200).json({
      success: true,
      count: lotsWithUserData.length,
      lots: lotsWithUserData,
      categories,
      filters: {
        materials: categories,
        regions: regionOptions.map((o) => ({ value: o.value, label: o.label })),
        purityGrades: purityOptions.map((o) => ({ value: o.value, label: o.label, minPurity: o.defaultPurity })),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Toggle a bookmark on a marketplace lot for the current user
 * @route   POST /api/lots/:id/bookmark
 * @access  Private (lots:read)
 */
export const toggleLotBookmark = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!/^[0-9a-fA-F]{24}$/.test(String(id))) {
      return res.status(400).json({ success: false, message: 'Invalid lot ID' });
    }

    const lot = await Lot.findOne({ _id: id, isDraft: { $ne: true }, status: { $ne: 'draft' } });
    if (!lot) {
      return res.status(404).json({ success: false, message: 'Lot not found' });
    }

    const user = await User.findById(req.user._id).select('bookmarkedLots');
    const current = (user.bookmarkedLots || []).map(String);
    const bookmarked = !current.includes(String(lot._id));
    user.bookmarkedLots = bookmarked
      ? [...user.bookmarkedLots, lot._id]
      : user.bookmarkedLots.filter((l) => String(l) !== String(lot._id));
    await user.save();

    return res.status(200).json({ success: true, bookmarked, lotId: lot._id });
  } catch (error) {
    next(error);
  }
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PHOTOS_PER_LOT = 12;
const LOT_PHOTO_FOLDER = 'lot-photos';

const isObjectId = (value) => /^[0-9a-fA-F]{24}$/.test(String(value));

/**
 * Percentage change of the current price vs the latest recorded price from at least
 * 7 days ago (lot.priceHistory). Returns null when there is no such history.
 */
const computeWeeklyPriceChange = (lot) => {
  const current = Number(lot.pricePerKg);
  if (!current || !Array.isArray(lot.priceHistory)) return null;
  const cutoff = Date.now() - 7 * DAY_MS;
  const baseline = lot.priceHistory
    .filter((p) => p?.date && new Date(p.date).getTime() <= cutoff && Number(p.price) > 0)
    .sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  if (!baseline) return null;
  const percent = ((current - Number(baseline.price)) / Number(baseline.price)) * 100;
  return { percent: Number(percent.toFixed(1)), comparedTo: baseline.date };
};

/**
 * Estimated total value = quantity (converted to kg) x price per kg.
 * Returns null for units that cannot be converted.
 */
const computeEstimatedTotalValue = (lot) => {
  const qty = Number(lot.quantity);
  const price = Number(lot.pricePerKg);
  if (!qty || !price) return null;
  const unit = String(lot.unit || '').trim().toLowerCase();
  const kgPerUnit = unit === 'mt' || unit === 't' || unit === 'tonnes' ? 1000 : unit === 'kg' ? 1 : null;
  return kgPerUnit ? Number((qty * kgPerUnit * price).toFixed(2)) : null;
};

/**
 * Average time (minutes) between an operator message and the vendor's next reply,
 * across this vendor's conversations. Returns null when there are no replies yet.
 */
const computeAvgResponseMinutes = async (vendorId) => {
  const conversations = await Conversation.find({ vendor: vendorId }).select('_id');
  if (!conversations.length) return null;

  const messages = await Message.find({ conversation: { $in: conversations.map((c) => c._id) } })
    .sort({ createdAt: 1 })
    .select('conversation senderRole createdAt');

  const pendingSince = {};
  const gaps = [];
  for (const msg of messages) {
    const key = String(msg.conversation);
    if (msg.senderRole === 'operator') {
      if (!pendingSince[key]) pendingSince[key] = new Date(msg.createdAt);
    } else if (msg.senderRole === 'vendor' && pendingSince[key]) {
      gaps.push(new Date(msg.createdAt) - pendingSince[key]);
      delete pendingSince[key];
    }
  }
  if (!gaps.length) return null;
  return Math.round(gaps.reduce((sum, g) => sum + g, 0) / gaps.length / 60000);
};

/**
 * Attach catalog details (label / description stored in ListingOption, category
 * "certification") to the lot's certification names. Unknown certifications are
 * returned with their name only.
 */
const describeCertifications = async (names = []) => {
  const list = names.filter((n) => typeof n === 'string' && n.trim());
  if (!list.length) return [];
  const catalog = await ListingOption.find({ category: 'certification', isActive: true });
  const normalise = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  return list.map((name) => {
    const match = catalog.find((c) => [c.value, c.label].some((v) => normalise(v) === normalise(name)));
    return {
      name,
      label: match?.label || name,
      description: match?.description || '',
    };
  });
};

export const getLotById = async (req, res, next) => {
  try {
    const operatorId = req.user?._id || req.user?.id;
    await seedLotsIfEmpty(operatorId);

    const { id } = req.params;
    let lot = null;

    if (isObjectId(id)) {
      lot = await Lot.findById(id).populate('vendor');
    }
    if (!lot) {
      // Look up by public lot ID, with or without the leading "#"
      const bare = String(id).trim().replace(/^#/, '');
      if (bare) {
        lot = await Lot.findOne({ lotId: new RegExp(`^#?${escapeRegex(bare)}$`, 'i') }).populate('vendor');
      }
    }

    // Drafts are only visible to the vendor who owns them
    const isOwner = lot && req.vendorId && String(lot.vendor?._id || lot.vendor) === String(req.vendorId);
    if (!lot || ((lot.isDraft || lot.status === 'draft') && !isOwner)) {
      return res.status(404).json({ success: false, message: 'Lot not found' });
    }

    // Increment view count
    lot.viewsCount = (lot.viewsCount || 0) + 1;
    await lot.save();

    const vendor = lot.vendor;
    const vendorId = vendor?._id || vendor?.id;

    // Reviews (real records only)
    const reviews = vendorId ? await Review.find({ vendor: vendorId }).sort({ createdAt: -1 }) : [];
    const reviewCount = reviews.length;
    const averageRating = reviewCount
      ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount).toFixed(2))
      : null;

    // Success rate: share of this vendor's orders that were delivered
    let successRate = null;
    let totalVendorOrders = 0;
    if (vendorId) {
      const orders = await Order.find({ vendor: vendorId }).select('status');
      totalVendorOrders = orders.length;
      if (totalVendorOrders > 0) {
        const delivered = orders.filter((o) => o.status === 'Delivered' || o.status === 'Completed').length;
        successRate = Number(((delivered / totalVendorOrders) * 100).toFixed(1));
      }
    }

    const avgResponseMinutes = vendorId ? await computeAvgResponseMinutes(vendorId) : null;

    // Can the current operator review this vendor? (requires a delivered order)
    let canReview = false;
    if (vendorId && operatorId && (req.user?.role || '').toLowerCase() === 'operator') {
      canReview = Boolean(await Order.findOne({ vendor: vendorId, operator: operatorId, status: 'Delivered' }));
    }

    // Similar lots: same material first, then the same vendor (never drafts)
    const visible = { _id: { $ne: lot._id }, isDraft: { $ne: true }, status: { $ne: 'draft' } };
    const relatedFields = 'lotId title material quantity unit pricePerKg photos status';
    let relatedLots = lot.material
      ? await Lot.find({ ...visible, material: lot.material }).select(relatedFields).limit(3)
      : [];
    if (relatedLots.length < 3 && vendorId) {
      const extra = await Lot.find({
        ...visible,
        _id: { $nin: [lot._id, ...relatedLots.map((l) => l._id)] },
        vendor: vendorId,
      })
        .select(relatedFields)
        .limit(3 - relatedLots.length);
      relatedLots = [...relatedLots, ...extra];
    }

    const lotObj = lot.toObject ? lot.toObject() : lot;
    const location = lot.pickupLocation || lot.location || '';

    return res.status(200).json({
      success: true,
      lot: {
        ...lotObj,
        priceChange: computeWeeklyPriceChange(lot),
        estimatedTotalValue: computeEstimatedTotalValue(lot),
        // Only the vendor who owns the lot may add or remove photos
        canEditPhotos: Boolean(isOwner),
        photoLimits: isOwner
          ? { maxPhotos: MAX_PHOTOS_PER_LOT, maxFileBytes: MAX_LOT_PHOTO_SIZE, acceptedTypes: LOT_PHOTO_TYPES }
          : undefined,
        certifications: await describeCertifications(lot.complianceCertifications || []),
      },
      sellerSummary: {
        vendorId: vendorId || null,
        sellerName: vendor?.companyName || vendor?.vendorName || null,
        isVerified: vendor?.complianceStatus === 'compliant',
        sellerRating: averageRating,
        reviewCount,
        successRate,
        totalOrders: totalVendorOrders,
        avgResponseMinutes,
        memberSince: vendor?.createdAt || null,
        location,
        mapQueryUrl: location
          ? `https://www.google.com/maps?q=${encodeURIComponent(location)}&output=embed`
          : null,
      },
      reviewsSummary: {
        averageRating,
        totalReviews: reviewCount,
        reviews,
        canReview,
      },
      relatedLots,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get related lots for a given lot
 * @route   GET /api/lots/:id/related
 * @access  Private (Authenticated)
 */
export const getRelatedLots = async (req, res, next) => {
  try {
    const { id } = req.params;
    const lot = await Lot.findById(id);

    const filter = {};
    if (lot) {
      filter._id = { $ne: lot._id };
    }

    const related = await Lot.find(filter)
      .populate('vendor', 'companyName vendorName location complianceLabel')
      .limit(4);

    return res.status(200).json({
      success: true,
      relatedLots: related,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Place an order on a lot: creates the order request, opens (or reuses) the conversation
 *          with the seller and posts the opening message plus the "new order" banner
 * @route   POST /api/lots/:id/offers
 * @access  Private (Operator only)
 */
export const placeLotOffer = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { proposedRate, proposedQuantity, notes } = req.body || {};
    const operatorId = req.user._id || req.user.id;

    const lot = await Lot.findById(id).populate('vendor');
    if (!lot) {
      return res.status(404).json({ success: false, message: 'Lot not found' });
    }
    if (!lot.vendor) {
      return res.status(400).json({ success: false, message: 'This lot has no seller to place an order with' });
    }

    const rate = Number(proposedRate ?? lot.pricePerKg);
    const qty = Number(proposedQuantity ?? lot.quantity);
    if (!Number.isFinite(rate) || rate <= 0) {
      return res.status(400).json({ success: false, message: 'Order price must be greater than zero' });
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ success: false, message: 'Order quantity must be greater than zero' });
    }

    const totalVal = Number((qty * 1000 * rate).toFixed(2));
    const totalLabel = formatINR(totalVal);
    const cleanNotes = (notes || '').trim() || `Direct order placed on Lot ${lot.lotId}`;
    const operatorName = req.user.fullName || 'Operator';

    // 1. The order request (waiting on the seller)
    const bid = await Bid.create({
      vendor: lot.vendor._id,
      operator: operatorId,
      lot: lot._id,
      lotId: lot.lotId,
      batchTitle: lot.title,
      material: lot.material,
      quantityMT: qty,
      unitPricePerKg: rate,
      amount: totalVal,
      currency: 'INR',
      status: 'pending',
      currentTurn: 'vendor',
      lastActionBy: 'operator',
      notes: cleanNotes,
      history: [
        { proposedBy: 'operator', unitPricePerKg: rate, quantityMT: qty, amount: totalVal, notes: cleanNotes, createdAt: new Date() },
      ],
    });

    // 2. Conversation with the seller (reused when one already exists)
    let conversation = await Conversation.findOne({ operator: operatorId, vendor: lot.vendor._id });
    if (!conversation) {
      conversation = await Conversation.create({ operator: operatorId, vendor: lot.vendor._id });
    }

    // 3. Opening message + order banner
    const openingMessage = await Message.create({
      conversation: conversation._id,
      sender: operatorId,
      senderRole: 'operator',
      senderName: operatorName,
      type: 'text',
      content: `We've reviewed your listing for ${qty} MT of ${lot.material}. We are placing an order at ${formatRate(rate)} (${totalLabel} INR total).`,
      readBy: [operatorId],
    });
    const bannerMessage = await Message.create({
      conversation: conversation._id,
      sender: operatorId,
      senderRole: 'operator',
      senderName: operatorName,
      type: 'bid_received',
      content: `NEW ORDER RECEIVED: ${totalLabel} INR`,
      bid: bid._id,
      readBy: [operatorId],
    });

    conversation.lastMessage = bannerMessage._id;
    conversation.lastMessageText = bannerMessage.content;
    conversation.lastMessageType = 'bid_received';
    conversation.lastMessageAt = bannerMessage.createdAt || new Date();
    conversation.lotTitle = `${lot.lotId} - ${qty} MT ${lot.material}`;
    conversation.unreadCountVendor = (conversation.unreadCountVendor || 0) + 2;
    await conversation.save();

    // 4. Real-time updates for anyone already viewing the thread
    emitToConversation(conversation._id.toString(), 'new_message', openingMessage);
    emitToConversation(conversation._id.toString(), 'new_message', { ...(bannerMessage.toObject?.() || bannerMessage), bid });
    emitToUser(String(operatorId), 'conversation_updated', {
      conversationId: conversation._id.toString(),
      lastMessage: bannerMessage,
      lastMessageAt: conversation.lastMessageAt,
    });

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully and sent to vendor.',
      bid,
      conversationId: conversation._id,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Start or open a conversation thread with the lot's vendor
 * @route   POST /api/lots/:id/messages
 * @access  Private (Operator only)
 */
export const startLotMessageThread = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { initialMessage } = req.body;
    const operatorId = req.user._id || req.user.id;

    const lot = await Lot.findById(id).populate('vendor');
    if (!lot || !lot.vendor) {
      return res.status(404).json({ success: false, message: 'Lot or vendor not found' });
    }

    let conversation = await Conversation.findOne({
      operator: operatorId,
      vendor: lot.vendor._id,
    });

    if (!conversation) {
      conversation = await Conversation.create({
        operator: operatorId,
        vendor: lot.vendor._id,
      });
    }

    const text =
      (typeof initialMessage === 'string' && initialMessage.trim()) ||
      `Inquiry regarding Lot ${lot.lotId} (${lot.title}) - ${lot.quantity} MT ${lot.material}.`;

    const message = await Message.create({
      conversation: conversation._id,
      sender: operatorId,
      senderRole: 'operator',
      senderName: req.user.fullName || 'Operator',
      type: 'text',
      content: text,
      readBy: [operatorId],
    });

    conversation.lastMessage = message._id;
    conversation.lastMessageText = text;
    conversation.lastMessageType = 'text';
    conversation.lastMessageAt = message.createdAt || new Date();
    conversation.lotTitle = `${lot.lotId} - ${lot.quantity} MT ${lot.material}`;
    conversation.unreadCountVendor = (conversation.unreadCountVendor || 0) + 1;
    await conversation.save();

    emitToConversation(conversation._id.toString(), 'new_message', message);
    emitToUser(String(operatorId), 'conversation_updated', {
      conversationId: conversation._id.toString(),
      lastMessage: message,
      lastMessageAt: conversation.lastMessageAt,
    });

    return res.status(200).json({
      success: true,
      conversationId: conversation._id,
      message,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all lots listed by the logged-in vendor
 * @route   GET /api/lots/my-lots
 * @access  Private (Vendor only)
 */
export const getMyLots = async (req, res, next) => {
  try {
    if (!req.vendorId) {
      return res.status(403).json({
        success: false,
        message: 'No vendor profile associated with this account',
      });
    }

    const { status, search } = req.query;
    const query = { vendor: req.vendorId };

    if (status && status !== 'all') {
      query.status = status;
    }

    if (search) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [
        { lotId: searchRegex },
        { title: searchRegex },
        { material: searchRegex },
        { grade: searchRegex },
      ];
    }

    const lots = await Lot.find(query).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: lots.length,
      lots,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Create a new inventory lot for the logged-in vendor
 * @route   POST /api/lots
 * @access  Private (Vendor only)
 */
export const createLot = async (req, res, next) => {
  try {
    if (!req.vendorId) {
      return res.status(403).json({
        success: false,
        message: 'No vendor profile associated with this account',
      });
    }

    const {
      title,
      material,
      description,
      pricePerKg,
      quantity,
      unit = 'MT',
      leadPurity = 99.5,
      grade = 'Grade A Industrial',
      location,
      packagingDetails,
      shippingTerms,
      complianceCertifications,
      photos,
      status = 'Available',
    } = req.body;

    const vendor = req.vendor || (await Vendor.findById(req.vendorId));
    const loc = location || vendor?.location || vendor?.hqLocation || 'Default Yard';

    // Auto-generate lot ID if not provided
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const generatedLotId = req.body.lotId || `#VN-${randomSuffix}`;

    const numPrice = Number(pricePerKg);
    const numQty = Number(quantity);

    const lot = await Lot.create({
      lotId: generatedLotId,
      title: title || `${quantity} MT ${material}`,
      material,
      description: description || `Certified secondary scrap material lot.`,
      vendor: req.vendorId,
      photos: Array.isArray(photos) && photos.length > 0 ? photos : [
        'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1000&q=80',
      ],
      pricePerKg: numPrice,
      priceHistory: [{ date: new Date(), price: numPrice }],
      quantity: numQty,
      unit,
      leadPurity: Number(leadPurity),
      grade,
      location: loc,
      packagingDetails: Array.isArray(packagingDetails) && packagingDetails.length > 0
        ? packagingDetails
        : ['Shrink-wrapped pallets (approx 1 MT each)', 'Acid-drained and neutralised according to EPA guidelines'],
      shippingTerms: shippingTerms || {
        termType: 'Ex-Works (EXW)',
        description: 'Buyer arranges freight and customs clearance.',
        availablePickupDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      },
      complianceCertifications: Array.isArray(complianceCertifications)
        ? complianceCertifications
        : (vendor?.complianceCertifications || ['ISO 14001']),
      status,
    });

    return res.status(201).json({
      success: true,
      message: 'Lot listed successfully',
      lot,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update lot status or details
 * @route   PATCH /api/lots/:id/status
 * @access  Private (Vendor only)
 */
export const updateLotStatus = async (req, res, next) => {
  try {
    if (!req.vendorId) {
      return res.status(403).json({
        success: false,
        message: 'No vendor profile associated with this account',
      });
    }

    const { id } = req.params;
    const { status, pricePerKg, quantity } = req.body;

    const lot = await Lot.findOne({ _id: id, vendor: req.vendorId });
    if (!lot) {
      return res.status(404).json({
        success: false,
        message: 'Lot not found or you do not have permission to manage this lot',
      });
    }

    if (status) lot.status = status;
    if (pricePerKg !== undefined) {
      const newPrice = Number(pricePerKg);
      lot.priceChangePercentage = lot.pricePerKg ? Number((((newPrice - lot.pricePerKg) / lot.pricePerKg) * 100).toFixed(1)) : 0;
      lot.pricePerKg = newPrice;
      lot.priceHistory.push({ date: new Date(), price: newPrice });
    }
    if (quantity !== undefined) lot.quantity = Number(quantity);

    await lot.save();

    return res.status(200).json({
      success: true,
      message: 'Lot updated successfully',
      lot,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete a lot
 * @route   DELETE /api/lots/:id
 * @access  Private (Vendor only)
 */
export const deleteLot = async (req, res, next) => {
  try {
    if (!req.vendorId) {
      return res.status(403).json({
        success: false,
        message: 'No vendor profile associated with this account',
      });
    }

    const { id } = req.params;
    const lot = await Lot.findOneAndDelete({ _id: id, vendor: req.vendorId });

    if (!lot) {
      return res.status(404).json({
        success: false,
        message: 'Lot not found or unauthorized to delete',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Lot removed successfully',
    });
  } catch (error) {
    next(error);
  }
};


// ---------------------------------------------------------------------------
// Lot photos (owning vendor only)
// ---------------------------------------------------------------------------

const PHOTO_STORAGE_ENV = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_BUCKET_NAME'];

// Uploads fail loudly when storage is not configured (no silent fake URLs)
const isPhotoStorageConfigured = () =>
  process.env.NODE_ENV === 'test' || PHOTO_STORAGE_ENV.every((key) => process.env[key]?.trim());

/**
 * Identify an image by its file signature (the client-declared MIME type is not trusted).
 * Returns { mime, ext } or null.
 */
const detectImageType = (buffer) => {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
};

// The identifier of a photo is the last path segment of its URL (unique: timestamp + random suffix)
const photoIdFromUrl = (url = '') => {
  try {
    return decodeURIComponent(String(url).split('?')[0].split('/').pop() || '');
  } catch {
    return '';
  }
};

// S3 key for photos we stored ourselves (never touches external/seeded image URLs)
const ownedPhotoKey = (url = '') => {
  const bucket = process.env.AWS_BUCKET_NAME?.trim();
  if (!bucket) return null;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.startsWith(`${bucket}.s3.`)) return null;
    const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    return key.startsWith(`${LOT_PHOTO_FOLDER}/`) ? key : null;
  } catch {
    return null;
  }
};

/**
 * Load a lot owned by the requesting vendor, or send the error response and return null.
 */
const findOwnedLot = async (req, res) => {
  if (!req.vendorId) {
    res.status(403).json({ success: false, message: 'Only the seller of a lot can manage its photos.' });
    return null;
  }
  const { id } = req.params;
  if (!isObjectId(id)) {
    res.status(400).json({ success: false, message: 'Invalid lot ID' });
    return null;
  }
  const lot = await Lot.findById(id);
  if (!lot) {
    res.status(404).json({ success: false, message: 'Lot not found' });
    return null;
  }
  if (String(lot.vendor?._id || lot.vendor) !== String(req.vendorId)) {
    res.status(403).json({ success: false, message: 'You can only manage photos on your own lots.' });
    return null;
  }
  return lot;
};

const photoResponse = (lot) => ({
  photos: lot.photos,
  lot: typeof lot.toObject === 'function' ? lot.toObject() : lot,
});

/**
 * @desc    Upload one or more photos to a lot (multipart field "photos")
 * @route   POST /api/lots/:id/photos
 * @access  Private (owning vendor)
 */
export const uploadLotPhotos = async (req, res, next) => {
  try {
    const lot = await findOwnedLot(req, res);
    if (!lot) return;

    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: 'Please select at least one photo to upload.' });
    }

    const current = lot.photos?.length || 0;
    if (current + files.length > MAX_PHOTOS_PER_LOT) {
      return res.status(400).json({
        success: false,
        message: `A lot can have at most ${MAX_PHOTOS_PER_LOT} photos (it has ${current}).`,
      });
    }

    // Validate real file contents before anything is stored
    const detected = files.map((file) => detectImageType(file.buffer));
    const badIndex = detected.findIndex((d) => !d);
    if (badIndex !== -1) {
      return res.status(400).json({
        success: false,
        message: `"${files[badIndex].originalname}" is not a valid JPG, PNG or WEBP image.`,
      });
    }

    if (!isPhotoStorageConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Photo storage is not configured on the server. Please contact an administrator.',
      });
    }

    const uploadedUrls = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const result = await uploadBufferToS3({
          buffer: files[i].buffer,
          fileName: `photo.${detected[i].ext}`,
          fileType: detected[i].mime,
          folder: LOT_PHOTO_FOLDER,
        });
        uploadedUrls.push(result.fileUrl);
      }
    } catch (uploadError) {
      console.error('[lot photos] upload failed:', uploadError.message);
      // Don't leave partial uploads behind
      await Promise.all(
        uploadedUrls.map((url) => {
          const key = ownedPhotoKey(url);
          return key ? deleteObjectFromS3({ key }).catch(() => {}) : null;
        })
      );
      return res.status(502).json({
        success: false,
        message: 'Uploading to photo storage failed. Please try again.',
      });
    }

    lot.photos = [...(lot.photos || []), ...uploadedUrls];
    await lot.save();

    return res.status(200).json({
      success: true,
      message: `${uploadedUrls.length} photo${uploadedUrls.length === 1 ? '' : 's'} uploaded`,
      uploadedCount: uploadedUrls.length,
      ...photoResponse(lot),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Remove a photo from a lot
 * @route   DELETE /api/lots/:id/photos/:photoId   (photoId = file name of the photo URL)
 * @access  Private (owning vendor)
 */
export const deleteLotPhoto = async (req, res, next) => {
  try {
    const lot = await findOwnedLot(req, res);
    if (!lot) return;

    const { photoId } = req.params;
    const index = (lot.photos || []).findIndex((url) => photoIdFromUrl(url) === photoId);
    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Photo not found on this lot' });
    }

    const [removedUrl] = lot.photos.splice(index, 1);
    lot.markModified?.('photos');
    await lot.save();

    // Best-effort removal of the stored file (only for photos we uploaded ourselves)
    const key = ownedPhotoKey(removedUrl);
    if (key && process.env.NODE_ENV !== 'test') {
      deleteObjectFromS3({ key }).catch((err) =>
        console.warn('[lot photos] could not delete stored file:', err.message)
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Photo removed',
      ...photoResponse(lot),
    });
  } catch (error) {
    next(error);
  }
};
