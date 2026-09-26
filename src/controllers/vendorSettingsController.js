import Vendor from '../models/Vendor.js';
import User from '../models/User.js';
import { uploadBufferToS3 } from '../services/s3Service.js';

const ALLOWED_LISTING_DEFAULTS = ['fobShipping', 'ddpGlobal', 'net30Payment'];

/**
 * Helper to resolve the vendor record belonging to the authenticated request
 */
const resolveVendor = async (req) => {
  if (req.vendorId) {
    const v = await Vendor.findById(req.vendorId);
    if (v) return v;
  }
  if (req.user?.vendor) {
    const v = await Vendor.findById(req.user.vendor);
    if (v) return v;
  }
  if (req.user?._id) {
    const v = await Vendor.findOne({
      $or: [{ user: req.user._id }, { secureEmail: req.user.email?.toLowerCase() }],
    });
    if (v) return v;
  }
  return null;
};

/**
 * @desc    Get complete vendor settings & user profile
 * @route   GET /api/vendor/settings
 * @access  Private (Vendor role)
 */
export const getVendorSettings = async (req, res, next) => {
  try {
    const vendor = await resolveVendor(req);

    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'No linked vendor facility found for this account.',
      });
    }

    const settings = {
      _id: vendor._id,
      companyName: vendor.companyName || vendor.vendorName || '',
      entityName: vendor.entityName || vendor.companyName || '',
      taxId: vendor.taxId || '',
      headquartersAddress: vendor.headquartersAddress || vendor.hqLocation || '',
      hqLocation: vendor.hqLocation || '',
      licenseNumber: vendor.licenseNumber || '',
      materialType: vendor.materialType || 'Secondary Lead (Battery Scrap)',
      facilityImages: vendor.facilityImages || [],
      certifications: vendor.certifications || [],
      operationalPreferences: vendor.operationalPreferences || {
        materialYieldTargetPercent: 95.8,
        plantCapacityMT: 1200,
        typicalLeadPurity: '99.97%',
      },
      listingDefaults: vendor.listingDefaults || ['fobShipping', 'net30Payment'],
      notificationPreferences: vendor.notificationPreferences || {
        newOrderRequests: true,
        successfulSales: true,
        logisticsUpdates: true,
        priceAlerts: false,
      },
      complianceStatus: vendor.complianceStatus || 'compliant',
      complianceLabel: vendor.complianceLabel || 'ISO 14001',
    };

    const userProfile = {
      id: req.user._id,
      fullName: req.user.fullName || '',
      jobTitle: req.user.jobTitle || '',
      email: req.user.email || '',
      role: req.user.role || 'vendor',
      twoFactorEnabled: Boolean(req.user.twoFactorEnabled),
    };

    return res.status(200).json({
      success: true,
      settings,
      user: userProfile,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update company legal profile & tax information
 * @route   PUT /api/vendor/settings/profile
 * @access  Private (Vendor role)
 */
export const updateVendorProfile = async (req, res, next) => {
  try {
    const { entityName, taxId, headquartersAddress } = req.body;

    if (!entityName?.trim() || !taxId?.trim() || !headquartersAddress?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required: entityName, taxId, and headquartersAddress',
      });
    }

    const vendor = await resolveVendor(req);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor record not found',
      });
    }

    vendor.entityName = entityName.trim();
    vendor.taxId = taxId.trim();
    vendor.headquartersAddress = headquartersAddress.trim();

    await vendor.save();

    return res.status(200).json({
      success: true,
      message: 'Company profile updated successfully',
      data: {
        entityName: vendor.entityName,
        taxId: vendor.taxId,
        headquartersAddress: vendor.headquartersAddress,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Upload facility visual showcase images (Max 3)
 * @route   POST /api/vendor/settings/facility-images
 * @access  Private (Vendor role)
 */
export const uploadFacilityImages = async (req, res, next) => {
  try {
    const files = req.files || [];

    if (!files || files.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please select at least one image to upload',
      });
    }

    const vendor = await resolveVendor(req);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor record not found',
      });
    }

    const currentCount = vendor.facilityImages?.length || 0;
    const attemptedCount = files.length;

    if (currentCount + attemptedCount > 3) {
      return res.status(400).json({
        success: false,
        message: `Cannot exceed maximum of 3 facility images. Current: ${currentCount}, Attempted to add: ${attemptedCount}`,
      });
    }

    const newImageUrls = [];
    for (const file of files) {
      const uploadRes = await uploadBufferToS3({
        buffer: file.buffer,
        fileName: file.originalname,
        fileType: file.mimetype,
        folder: 'facility-images',
      });
      newImageUrls.push(uploadRes.fileUrl);
    }

    if (!vendor.facilityImages) {
      vendor.facilityImages = [];
    }

    vendor.facilityImages.push(...newImageUrls);
    await vendor.save();

    return res.status(200).json({
      success: true,
      message: 'Facility images uploaded successfully',
      facilityImages: vendor.facilityImages,
      uploadedCount: newImageUrls.length,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all vendor certifications
 * @route   GET /api/vendor/certifications
 * @access  Private (Vendor role)
 */
export const getVendorCertifications = async (req, res, next) => {
  try {
    const vendor = await resolveVendor(req);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor record not found',
      });
    }

    return res.status(200).json({
      success: true,
      certifications: vendor.certifications || [],
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Upload a new certification document (PDF/JPG, under 10MB)
 * @route   POST /api/vendor/certifications
 * @access  Private (Vendor role)
 */
export const addVendorCertification = async (req, res, next) => {
  try {
    const { name, expiryDate } = req.body;
    const files = req.files || [];
    const file = req.file || files[0];

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Certification name is required',
      });
    }

    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'Certification document file (PDF or image) is required',
      });
    }

    const vendor = await resolveVendor(req);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor record not found',
      });
    }

    // Upload to S3
    const uploadRes = await uploadBufferToS3({
      buffer: file.buffer,
      fileName: file.originalname,
      fileType: file.mimetype,
      folder: 'certifications',
    });

    const newCert = {
      name: name.trim(),
      expiryDate: expiryDate ? new Date(expiryDate) : null,
      status: 'pending', // Defaults to pending until approved
      documentUrl: uploadRes.fileUrl,
      addedAt: new Date(),
    };

    if (!vendor.certifications) {
      vendor.certifications = [];
    }

    vendor.certifications.push(newCert);

    // Sync legacy document fields if empty
    if (!vendor.certificationPdfUrl) {
      vendor.certificationPdfUrl = uploadRes.fileUrl;
      vendor.hasCertificationDocument = true;
    }

    await vendor.save();

    return res.status(201).json({
      success: true,
      message: 'Certification uploaded successfully for compliance review',
      certification: newCert,
      certifications: vendor.certifications,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update operational preferences & trade defaults
 * @route   PUT /api/vendor/settings/operational-preferences
 * @access  Private (Vendor role)
 */
export const updateOperationalPreferences = async (req, res, next) => {
  try {
    const { materialYieldTargetPercent, plantCapacityMT, typicalLeadPurity, listingDefaults } = req.body;

    const vendor = await resolveVendor(req);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor record not found',
      });
    }

    // Validate listing defaults
    if (listingDefaults !== undefined) {
      if (!Array.isArray(listingDefaults)) {
        return res.status(400).json({
          success: false,
          message: 'listingDefaults must be an array of strings',
        });
      }
      for (const val of listingDefaults) {
        if (!ALLOWED_LISTING_DEFAULTS.includes(val)) {
          return res.status(400).json({
            success: false,
            message: `Invalid listing default "${val}". Allowed options: ${ALLOWED_LISTING_DEFAULTS.join(', ')}`,
          });
        }
      }
      vendor.listingDefaults = listingDefaults;
    }

    // Validate and update operational preferences
    if (!vendor.operationalPreferences) {
      vendor.operationalPreferences = {};
    }

    if (materialYieldTargetPercent !== undefined) {
      const numYield = Number(materialYieldTargetPercent);
      if (isNaN(numYield) || numYield < 0 || numYield > 100) {
        return res.status(400).json({
          success: false,
          message: 'materialYieldTargetPercent must be a number between 0 and 100',
        });
      }
      vendor.operationalPreferences.materialYieldTargetPercent = numYield;
    }

    if (plantCapacityMT !== undefined) {
      const numCapacity = Number(plantCapacityMT);
      if (isNaN(numCapacity) || numCapacity < 0) {
        return res.status(400).json({
          success: false,
          message: 'plantCapacityMT must be a positive number',
        });
      }
      vendor.operationalPreferences.plantCapacityMT = numCapacity;
    }

    if (typicalLeadPurity !== undefined) {
      vendor.operationalPreferences.typicalLeadPurity = String(typicalLeadPurity).trim();
    }

    await vendor.save();

    return res.status(200).json({
      success: true,
      message: 'Operational preferences updated successfully',
      operationalPreferences: vendor.operationalPreferences,
      listingDefaults: vendor.listingDefaults,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update notification alert preferences
 * @route   PUT /api/vendor/settings/notifications
 * @access  Private (Vendor role)
 */
export const updateNotificationPreferences = async (req, res, next) => {
  try {
    const { newOrderRequests, successfulSales, logisticsUpdates, priceAlerts } = req.body;

    const vendor = await resolveVendor(req);
    if (!vendor) {
      return res.status(404).json({
        success: false,
        message: 'Vendor record not found',
      });
    }

    if (!vendor.notificationPreferences) {
      vendor.notificationPreferences = {};
    }

    if (newOrderRequests !== undefined) vendor.notificationPreferences.newOrderRequests = Boolean(newOrderRequests);
    if (successfulSales !== undefined) vendor.notificationPreferences.successfulSales = Boolean(successfulSales);
    if (logisticsUpdates !== undefined) vendor.notificationPreferences.logisticsUpdates = Boolean(logisticsUpdates);
    if (priceAlerts !== undefined) vendor.notificationPreferences.priceAlerts = Boolean(priceAlerts);

    await vendor.save();

    return res.status(200).json({
      success: true,
      message: 'Notification preferences updated successfully',
      notificationPreferences: vendor.notificationPreferences,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update user account information (fullName, jobTitle)
 * @route   PUT /api/vendor/settings/account
 * @access  Private (Vendor role)
 */
export const updateAccountDetails = async (req, res, next) => {
  try {
    const { fullName, jobTitle, email } = req.body;

    // Disallow instant email change
    if (email && email.toLowerCase().trim() !== req.user.email.toLowerCase().trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email changes require secondary verification and cannot be modified directly in account settings.',
      });
    }

    if (!fullName?.trim() || !jobTitle?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Both fullName and jobTitle are required',
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found',
      });
    }

    user.fullName = fullName.trim();
    user.jobTitle = jobTitle.trim();
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Account details updated successfully',
      user: user.toSafeObject(),
    });
  } catch (error) {
    next(error);
  }
};
