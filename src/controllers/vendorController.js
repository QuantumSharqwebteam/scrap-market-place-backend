import Vendor from '../models/Vendor.js';

const ALLOWED_STATUSES = ['active', 'pending', 'inactive'];
const ALLOWED_COMPLIANCE_STATUSES = ['compliant', 'pending', 'expired'];

/**
 * @desc    Create a new vendor record (scoped to logged-in Operator)
 * @route   POST /api/vendors
 * @access  Private (Operator only)
 */
export const createVendor = async (req, res, next) => {
  try {
    const {
      vendorName,
      status = 'active',
      location,
      lastAudit,
      complianceStatus,
      complianceLabel,
      primaryMaterial,
      volumeTons,
    } = req.body;

    // Validate required fields
    if (
      !vendorName?.trim() ||
      !location?.trim() ||
      !lastAudit ||
      !complianceStatus?.trim() ||
      !complianceLabel?.trim() ||
      !primaryMaterial?.trim() ||
      volumeTons === undefined ||
      volumeTons === null
    ) {
      return res.status(400).json({
        message:
          'All fields are required: vendorName, status, location, lastAudit, complianceStatus, complianceLabel, primaryMaterial, volumeTons',
      });
    }

    const cleanStatus = status.toLowerCase().trim();
    if (!ALLOWED_STATUSES.includes(cleanStatus)) {
      return res.status(400).json({
        message: `Invalid status '${status}'. Allowed values are: ${ALLOWED_STATUSES.join(', ')}`,
      });
    }

    const cleanComplianceStatus = complianceStatus.toLowerCase().trim();
    if (!ALLOWED_COMPLIANCE_STATUSES.includes(cleanComplianceStatus)) {
      return res.status(400).json({
        message: `Invalid complianceStatus '${complianceStatus}'. Allowed values are: ${ALLOWED_COMPLIANCE_STATUSES.join(', ')}`,
      });
    }

    const numVolume = Number(volumeTons);
    if (isNaN(numVolume) || numVolume < 0) {
      return res.status(400).json({
        message: 'volumeTons must be a valid non-negative number',
      });
    }

    const parsedAuditDate = new Date(lastAudit);
    if (isNaN(parsedAuditDate.getTime())) {
      return res.status(400).json({
        message: 'lastAudit must be a valid date',
      });
    }

    // Always set addedBy from authenticated req.user._id (never trust client payload)
    const operatorId = req.user._id || req.user.id;

    const vendor = await Vendor.create({
      vendorName: vendorName.trim(),
      status: cleanStatus,
      location: location.trim(),
      lastAudit: parsedAuditDate,
      complianceStatus: cleanComplianceStatus,
      complianceLabel: complianceLabel.trim(),
      primaryMaterial: primaryMaterial.trim(),
      volumeTons: numVolume,
      addedBy: operatorId,
    });

    return res.status(201).json({
      success: true,
      message: 'Vendor created successfully',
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

    // Optional search term (vendorName, location, primaryMaterial)
    if (req.query.search) {
      const searchRegex = new RegExp(req.query.search.trim(), 'i');
      query.$or = [
        { vendorName: searchRegex },
        { location: searchRegex },
        { primaryMaterial: searchRegex },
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

    // Only delete vendors where _id is in ids AND addedBy belongs to the current operator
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
 * @desc    Update a vendor record (scoped to owner Operator)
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

    if (updates.status) {
      const cleanStatus = updates.status.toLowerCase().trim();
      if (!ALLOWED_STATUSES.includes(cleanStatus)) {
        return res.status(400).json({
          message: `Invalid status '${updates.status}'. Allowed values are: ${ALLOWED_STATUSES.join(', ')}`,
        });
      }
      updates.status = cleanStatus;
    }

    if (updates.complianceStatus) {
      const cleanCompliance = updates.complianceStatus.toLowerCase().trim();
      if (!ALLOWED_COMPLIANCE_STATUSES.includes(cleanCompliance)) {
        return res.status(400).json({
          message: `Invalid complianceStatus '${updates.complianceStatus}'. Allowed values are: ${ALLOWED_COMPLIANCE_STATUSES.join(', ')}`,
        });
      }
      updates.complianceStatus = cleanCompliance;
    }

    if (updates.volumeTons !== undefined) {
      const num = Number(updates.volumeTons);
      if (isNaN(num) || num < 0) {
        return res.status(400).json({
          message: 'volumeTons must be a valid non-negative number',
        });
      }
      updates.volumeTons = num;
    }

    if (updates.lastAudit) {
      const d = new Date(updates.lastAudit);
      if (isNaN(d.getTime())) {
        return res.status(400).json({
          message: 'lastAudit must be a valid date',
        });
      }
      updates.lastAudit = d;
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
