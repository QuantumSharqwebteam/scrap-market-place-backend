import Vendor from '../models/Vendor.js';

const ALLOWED_STATUSES = ['active', 'pending', 'inactive'];
const ALLOWED_COMPLIANCE_STATUSES = ['compliant', 'pending', 'expired'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
 * @desc    Get single vendor by ID (scoped to owner Operator)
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

    return res.status(200).json({
      success: true,
      data: vendor,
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

    const updatedVendor = await Vendor.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    );

    return res.status(200).json({
      success: true,
      message: 'Vendor updated successfully',
      data: updatedVendor,
    });
  } catch (error) {
    next(error);
  }
};
