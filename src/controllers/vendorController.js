import Vendor from '../models/Vendor.js';
import Order from '../models/Order.js';

const ALLOWED_STATUSES = ['active', 'pending', 'inactive'];
const ALLOWED_COMPLIANCE_STATUSES = ['compliant', 'pending', 'expired'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Helper to calculate dynamic Seller Performance & Rating from real Order history
 */
export const calculateSellerPerformance = async (vendor, operatorId) => {
  try {
    const vendorId = vendor._id || vendor.id;
    const orders = await Order.find({ vendor: vendorId, operator: operatorId });
    const certifiedOps =
      (vendor.complianceCertifications && vendor.complianceCertifications.length > 0)
        ? vendor.complianceCertifications[0]
        : vendor.complianceLabel || 'ISO 14001';

    if (!orders || orders.length === 0) {
      return {
        sellerRating: null,
        ratingFormatted: 'N/A',
        totalOrders: 0,
        deliveredCount: 0,
        onTimeRate: null,
        fulfillmentRate: null,
        certifiedOps,
        hasOrders: false,
      };
    }

    const totalOrders = orders.length;
    const deliveredOrders = orders.filter((o) => o.status === 'Delivered');
    const deliveredCount = deliveredOrders.length;

    // Fulfillment Rate: delivered vs total
    const fulfillmentRate = deliveredCount / totalOrders;

    // On-Time Delivery Rate for orders with expectedDate
    const ordersWithDeadline = orders.filter((o) => o.expectedDate);
    let onTimeCount = 0;
    if (ordersWithDeadline.length > 0) {
      onTimeCount = ordersWithDeadline.filter((o) => {
        if (o.status !== 'Delivered') return false;
        const deliveredEvent = o.trackingHistory?.find((t) => t.status === 'Delivered');
        const deliveryDate = deliveredEvent ? new Date(deliveredEvent.timestamp) : new Date(o.updatedAt);
        return deliveryDate <= new Date(o.expectedDate);
      }).length;
    }
    const onTimeRate = ordersWithDeadline.length > 0 ? onTimeCount / ordersWithDeadline.length : 1.0;

    // Reliability factor: percentage of orders not blocked in "Awaiting Docs"
    const nonBlockedCount = orders.filter((o) => o.status !== 'Awaiting Docs').length;
    const reliabilityRate = nonBlockedCount / totalOrders;

    // Formula on 5.0 scale
    let score;
    if (deliveredCount === 0) {
      score = 4.5 + 0.42 * reliabilityRate;
    } else {
      score = 5.0 * (0.50 * fulfillmentRate + 0.30 * onTimeRate + 0.20 * reliabilityRate);
    }

    const clampedRating = Math.min(5.0, Math.max(1.0, Number(score.toFixed(2))));

    return {
      sellerRating: clampedRating,
      ratingFormatted: clampedRating.toFixed(2),
      totalOrders,
      deliveredCount,
      onTimeRate: Number((onTimeRate * 100).toFixed(0)),
      fulfillmentRate: Number((fulfillmentRate * 100).toFixed(0)),
      certifiedOps,
      hasOrders: true,
    };
  } catch (err) {
    return {
      sellerRating: null,
      ratingFormatted: 'N/A',
      totalOrders: 0,
      deliveredCount: 0,
      certifiedOps: vendor.complianceLabel || 'ISO 14001',
      hasOrders: false,
    };
  }
};

/**
 * @desc    Register a new vendor record (scoped to logged-in Operator)
 * @route   POST /api/vendors
 * @access  Private (Operator only)
 */
export const createVendor = async (req, res, next) => {
  try {
    const {
      // General Information
      companyName,
      vendorName,
      licenseNumber,
      hqLocation,
      location,

      // Operational Capability
      materialType,
      primaryMaterial,
      monthlyCapacity,
      volumeTons,

      // Compliance Verification
      complianceCertifications = [],
      complianceStatus = 'compliant',
      complianceLabel,
      certificationPdfUrl = '',
      hasCertificationDocument = false,
      lastAudit,

      // Point of Contact
      leadManagerName,
      secureEmail,

      // General Status
      status = 'active',
    } = req.body;

    const resolvedCompanyName = (companyName || vendorName || '').trim();
    const resolvedLicenseNumber = (licenseNumber || '').trim();
    const resolvedHqLocation = (hqLocation || location || '').trim();
    const resolvedMaterialType = (materialType || primaryMaterial || '').trim();
    const rawCapacity = monthlyCapacity !== undefined ? monthlyCapacity : volumeTons;
    const resolvedLeadManager = (leadManagerName || '').trim();
    const resolvedSecureEmail = (secureEmail || '').trim().toLowerCase();

    // Validate Required Section 1: General Information
    if (!resolvedCompanyName) {
      return res.status(400).json({ message: 'Company name is required' });
    }
    if (!resolvedLicenseNumber) {
      return res.status(400).json({ message: 'Industrial license number is required' });
    }
    if (!resolvedHqLocation) {
      return res.status(400).json({ message: 'Headquarters location is required' });
    }

    // Validate Required Section 2: Operational Capability
    if (!resolvedMaterialType) {
      return res.status(400).json({ message: 'Material type specification is required' });
    }
    if (rawCapacity === undefined || rawCapacity === null || rawCapacity === '') {
      return res.status(400).json({ message: 'Monthly extraction capacity is required' });
    }
    const numCapacity = Number(rawCapacity);
    if (isNaN(numCapacity) || numCapacity <= 0) {
      return res.status(400).json({ message: 'Monthly capacity must be a positive number greater than 0' });
    }

    // Validate Required Section 4: Point of Contact
    if (!resolvedLeadManager) {
      return res.status(400).json({ message: 'Lead manager name is required' });
    }
    if (!resolvedSecureEmail) {
      return res.status(400).json({ message: 'Secure email address is required' });
    }
    if (!EMAIL_REGEX.test(resolvedSecureEmail)) {
      return res.status(400).json({ message: 'Please provide a valid secure email address' });
    }

    // Validate Enums
    const cleanStatus = (status || 'active').toLowerCase().trim();
    if (!ALLOWED_STATUSES.includes(cleanStatus)) {
      return res.status(400).json({
        message: `Invalid status '${status}'. Allowed values are: ${ALLOWED_STATUSES.join(', ')}`,
      });
    }

    const cleanComplianceStatus = (complianceStatus || 'compliant').toLowerCase().trim();
    if (!ALLOWED_COMPLIANCE_STATUSES.includes(cleanComplianceStatus)) {
      return res.status(400).json({
        message: `Invalid complianceStatus '${complianceStatus}'. Allowed values are: ${ALLOWED_COMPLIANCE_STATUSES.join(', ')}`,
      });
    }

    // Format certifications array
    const certsArray = Array.isArray(complianceCertifications)
      ? complianceCertifications
      : typeof complianceCertifications === 'string' && complianceCertifications.trim()
      ? complianceCertifications.split(',').map((c) => c.trim())
      : [];

    const resolvedComplianceLabel =
      complianceLabel?.trim() || (certsArray.length > 0 ? certsArray.join(', ') : 'ISO 14001');

    const parsedAuditDate = lastAudit ? new Date(lastAudit) : new Date();

    // Always set addedBy from authenticated req.user._id (never trust client payload)
    const operatorId = req.user._id || req.user.id;

    const vendor = await Vendor.create({
      companyName: resolvedCompanyName,
      vendorName: resolvedCompanyName,
      licenseNumber: resolvedLicenseNumber,
      hqLocation: resolvedHqLocation,
      location: resolvedHqLocation,
      materialType: resolvedMaterialType,
      primaryMaterial: resolvedMaterialType,
      monthlyCapacity: numCapacity,
      volumeTons: numCapacity,
      complianceCertifications: certsArray,
      complianceStatus: cleanComplianceStatus,
      complianceLabel: resolvedComplianceLabel,
      certificationPdfUrl: certificationPdfUrl?.trim() || '',
      hasCertificationDocument: Boolean(certificationPdfUrl?.trim() || hasCertificationDocument),
      lastAudit: parsedAuditDate,
      leadManagerName: resolvedLeadManager,
      secureEmail: resolvedSecureEmail,
      status: cleanStatus,
      addedBy: operatorId,
    });

    return res.status(201).json({
      success: true,
      message: 'Vendor registered successfully',
      data: vendor,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all vendor records scoped to the logged-in Operator
 * @route   GET /api/vendors
 * @access  Private (Operator only)
 */
export const getVendors = async (req, res, next) => {
  try {
    const operatorId = req.user._id || req.user.id;
    const query = { addedBy: operatorId };

    // Optional status filtering (e.g. ?status=active)
    if (req.query.status) {
      const filterStatus = req.query.status.toLowerCase().trim();
      if (ALLOWED_STATUSES.includes(filterStatus)) {
        query.status = filterStatus;
      }
    }

    // Optional complianceStatus filtering (e.g. ?complianceStatus=compliant)
    if (req.query.complianceStatus) {
      const filterCompliance = req.query.complianceStatus.toLowerCase().trim();
      if (ALLOWED_COMPLIANCE_STATUSES.includes(filterCompliance)) {
        query.complianceStatus = filterCompliance;
      }
    }

    // Optional search term across companyName, location, materialType, and manager
    if (req.query.search) {
      const searchRegex = new RegExp(req.query.search.trim(), 'i');
      query.$or = [
        { companyName: searchRegex },
        { vendorName: searchRegex },
        { licenseNumber: searchRegex },
        { hqLocation: searchRegex },
        { location: searchRegex },
        { materialType: searchRegex },
        { primaryMaterial: searchRegex },
        { leadManagerName: searchRegex },
        { complianceLabel: searchRegex },
      ];
    }

    const vendors = await Vendor.find(query).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: vendors.length,
      data: vendors,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get reusable User Group tag suggestions across operator's vendors
 * @route   GET /api/vendors/user-groups/suggestions
 * @access  Private (Operator only)
 */
export const getUserGroupSuggestions = async (req, res, next) => {
  try {
    const operatorId = req.user._id || req.user.id;
    const vendors = await Vendor.find({ addedBy: operatorId }).select('userGroups');

    const defaultTags = ['Premium Whitelist', 'High-Volume', 'Priority Tier', 'Direct Logistics', 'Hazardous Spec'];
    const tagSet = new Set(defaultTags);

    vendors.forEach((v) => {
      if (Array.isArray(v.userGroups)) {
        v.userGroups.forEach((g) => {
          if (g && typeof g === 'string' && g.trim()) {
            tagSet.add(g.trim());
          }
        });
      }
    });

    return res.status(200).json({
      success: true,
      suggestions: Array.from(tagSet),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single vendor by ID (scoped to owner Operator) with live Performance Metrics
 * @route   GET /api/vendors/:id
 * @access  Private (Operator only)
 */
export const getVendorById = async (req, res, next) => {
  try {
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({
        message: 'Vendor not found',
      });
    }

    const operatorId = (req.user._id || req.user.id).toString();
    if (vendor.addedBy.toString() !== operatorId) {
      return res.status(403).json({
        message: 'Forbidden: You are not authorized to view this vendor record',
      });
    }

    const performanceMetrics = await calculateSellerPerformance(vendor, operatorId);

    const vendorObj = vendor.toObject ? vendor.toObject() : vendor;
    return res.status(200).json({
      success: true,
      data: {
        ...vendorObj,
        performanceMetrics,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Delete a single vendor record by ID (scoped to owner Operator)
 * @route   DELETE /api/vendors/:id
 * @access  Private (Operator only)
 */
export const deleteVendor = async (req, res, next) => {
  try {
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({
        message: 'Vendor not found',
      });
    }

    const operatorId = (req.user._id || req.user.id).toString();
    if (vendor.addedBy.toString() !== operatorId) {
      return res.status(403).json({
        message: 'Forbidden: You are not authorized to delete this vendor record',
      });
    }

    await Vendor.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Vendor deleted successfully',
      data: { id: req.params.id },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Bulk delete vendor records (scoped to owner Operator)
 * @route   POST /api/vendors/bulk-delete or DELETE /api/vendors
 * @access  Private (Operator only)
 */
export const bulkDeleteVendors = async (req, res, next) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        message: 'Please provide an array of vendor IDs to delete',
      });
    }

    const operatorId = req.user._id || req.user.id;

    const result = await Vendor.deleteMany({
      _id: { $in: ids },
      addedBy: operatorId,
    });

    return res.status(200).json({
      success: true,
      message: `Successfully deleted ${result.deletedCount} vendor(s)`,
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update a vendor record / attach PDF URL later
 * @route   PUT /api/vendors/:id
 * @access  Private (Operator only)
 */
export const updateVendor = async (req, res, next) => {
  try {
    const vendor = await Vendor.findById(req.params.id);

    if (!vendor) {
      return res.status(404).json({
        message: 'Vendor not found',
      });
    }

    const operatorId = (req.user._id || req.user.id).toString();
    if (vendor.addedBy.toString() !== operatorId) {
      return res.status(403).json({
        message: 'Forbidden: You are not authorized to update this vendor record',
      });
    }

    const updates = { ...req.body };
    delete updates.addedBy; // Prevent altering ownership

    if (updates.certificationPdfUrl) {
      updates.hasCertificationDocument = Boolean(updates.certificationPdfUrl.trim());
    }

    if (updates.userGroups && Array.isArray(updates.userGroups)) {
      updates.userGroups = updates.userGroups.map((g) => String(g).trim()).filter(Boolean);
    }

    const updatedVendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    );

    const performanceMetrics = await calculateSellerPerformance(updatedVendor, operatorId);

    const vendorObj = updatedVendor.toObject ? updatedVendor.toObject() : updatedVendor;
    return res.status(200).json({
      success: true,
      message: 'Vendor updated successfully',
      data: {
        ...vendorObj,
        performanceMetrics,
      },
    });
  } catch (error) {
    next(error);
  }
};
