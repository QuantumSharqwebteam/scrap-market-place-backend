import { createRequire } from 'module';
import mongoose from 'mongoose';
import OperatorSettings from '../models/OperatorSettings.js';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import {
  encrypt,
  decrypt,
  generateApiKey,
  maskApiKey,
  hashValue,
} from '../utils/cryptoUtils.js';

const require = createRequire(import.meta.url);
const { generateSecret, generateURI, verifySync } = require('otplib');
const QRCode = require('qrcode');

/**
 * Enforce server-side password strength rules
 */
const validatePasswordStrength = (password) => {
  if (typeof password !== 'string') return false;
  const hasMinLength = password.length >= 8;
  const hasUpperCase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);

  return hasMinLength && hasUpperCase && hasNumber && hasSymbol;
};

/**
 * Helper to auto-seed initial default settings for an operator
 */
const seedDefaultSettings = async (operatorId) => {
  // Find real registered users to attach as initial approvers
  const realUsers = await User.find({ role: 'operator' }).limit(3);
  const approversList = realUsers.map((u, idx) => ({
    user: u._id,
    orderIndex: idx,
  }));

  // Find real registered vendors to attach as initial whitelist
  const realVendors = await Vendor.find({ addedBy: operatorId }).limit(4);
  const whitelistList = realVendors.map((v, idx) => ({
    vendor: v._id,
    status: idx % 2 === 0 ? 'Preferred' : 'Preferred',
    addedAt: new Date(),
  }));

  const initialKey = generateApiKey('lt_live_');

  return await OperatorSettings.create({
    operator: operatorId,
    procurementProfile: {
      facilityName: 'Apex Recycling Plant - West Coast',
      procurementLimit: 250000.0,
      defaultPaymentTerms: 'Net 30',
      billingCurrency: 'USD',
    },
    approvalWorkflows: {
      managerSignoffThreshold: 50000.0,
      approvers: approversList,
    },
    materialPreferences: {
      minimumPurity: 99.97,
      targetVolume: 1200,
      lowStockAlertEnabled: true,
      lowStockThreshold: 200,
    },
    logisticsPartners: [
      { carrierName: 'Global Freight Pro', apiStatus: 'Connected' },
      { carrierName: 'IronRoad Logistics', apiStatus: 'Inactive' },
    ],
    erpIntegration: {
      integrationName: 'SAP S/4HANA v2.1.8',
      apiKeyMasked: maskApiKey(initialKey),
      apiKeyHash: hashValue(initialKey),
      apiKeyEncrypted: encrypt(initialKey),
      lastGeneratedAt: new Date(),
    },
    priceFixing: {
      baseMaterialRate: 500.0,
      marketAdjustment: 15.0,
      manualPriceOverride: true,
    },
    vendorWhitelisting: whitelistList,
  });
};

/**
 * Format Whitelisted Vendor items with dynamic compliance score
 */
const formatWhitelistedVendors = (items = []) => {
  return items.map((item) => {
    const v = item.vendor;
    if (!v) return item;
    
    // Derive compliance score based on audit and certs
    let score = 95;
    if (v.complianceLabel && v.complianceLabel.includes('14001')) score = 98;
    else if (v.complianceLabel && v.complianceLabel.includes('R2')) score = 96;
    else if (v.complianceLabel && v.complianceLabel.includes('9001')) score = 92;

    return {
      _id: item._id,
      vendorId: v._id,
      companyName: v.companyName || v.vendorName || 'Verified Supplier',
      licenseNumber: v.licenseNumber || 'LIC-VERIFIED',
      complianceLabel: v.complianceLabel || 'ISO 14001',
      complianceScore: `${score}%`,
      status: item.status || 'Preferred',
      addedAt: item.addedAt,
    };
  });
};

/**
 * @desc    Get operator settings & associated metadata
 * @route   GET /api/settings
 * @access  Private (Operator)
 */
export const getSettings = async (req, res, next) => {
  try {
    const operatorId = req.user._id;

    let settings = await OperatorSettings.findOne({ operator: operatorId })
      .populate('approvalWorkflows.approvers.user', 'fullName jobTitle email role')
      .populate('vendorWhitelisting.vendor', 'companyName vendorName licenseNumber complianceStatus complianceLabel monthlyCapacity hqLocation');

    if (!settings) {
      settings = await seedDefaultSettings(operatorId);
      settings = await OperatorSettings.findById(settings._id)
        .populate('approvalWorkflows.approvers.user', 'fullName jobTitle email role')
        .populate('vendorWhitelisting.vendor', 'companyName vendorName licenseNumber complianceStatus complianceLabel monthlyCapacity hqLocation');
    }

    // Fetch list of available real users for approvers dropdown
    const allUsers = await User.find().select('fullName jobTitle email role');

    // Fetch list of all registered vendors for whitelist selection
    const allVendors = await Vendor.find({ addedBy: operatorId }).select(
      'companyName vendorName licenseNumber complianceLabel complianceStatus'
    );

    // Get fresh user security details
    const currentUser = await User.findById(operatorId).select('+twoFactorEnabled securityQuestions');

    return res.status(200).json({
      success: true,
      settings: {
        _id: settings._id,
        procurementProfile: settings.procurementProfile,
        approvalWorkflows: {
          managerSignoffThreshold: settings.approvalWorkflows?.managerSignoffThreshold || 50000,
          approvers: (settings.approvalWorkflows?.approvers || []).map((app) => ({
            _id: app._id,
            orderIndex: app.orderIndex,
            user: app.user
              ? {
                  _id: app.user._id,
                  fullName: app.user.fullName,
                  jobTitle: app.user.jobTitle,
                  email: app.user.email,
                  role: app.user.role,
                }
              : null,
          })),
        },
        materialPreferences: settings.materialPreferences,
        logisticsPartners: settings.logisticsPartners || [],
        erpIntegration: {
          integrationName: settings.erpIntegration?.integrationName || 'SAP S/4HANA v2.1.8',
          apiKeyMasked: settings.erpIntegration?.apiKeyMasked || '••••••••••••••••39A2',
          lastGeneratedAt: settings.erpIntegration?.lastGeneratedAt,
        },
        priceFixing: settings.priceFixing,
        vendorWhitelisting: formatWhitelistedVendors(settings.vendorWhitelisting || []),
      },
      accountDetails: {
        fullName: req.user.fullName,
        role: req.user.jobTitle || 'Senior Procurement Manager',
        email: req.user.email,
        twoFactorEnabled: !!currentUser?.twoFactorEnabled,
        hasSecurityQuestions: !!(currentUser?.securityQuestions && currentUser.securityQuestions.length > 0),
      },
      availableUsers: allUsers.map((u) => ({
        _id: u._id,
        fullName: u.fullName,
        jobTitle: u.jobTitle,
        email: u.email,
        role: u.role,
      })),
      availableVendors: allVendors.map((v) => ({
        _id: v._id,
        companyName: v.companyName || v.vendorName,
        licenseNumber: v.licenseNumber,
        complianceLabel: v.complianceLabel || 'ISO 14001',
      })),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update operator settings
 * @route   PUT /api/settings
 * @access  Private (Operator)
 */
export const updateSettings = async (req, res, next) => {
  try {
    const operatorId = req.user._id;
    const {
      procurementProfile,
      approvalWorkflows,
      materialPreferences,
      logisticsPartners,
      priceFixing,
      vendorWhitelisting,
    } = req.body;

    let settings = await OperatorSettings.findOne({ operator: operatorId });
    if (!settings) {
      settings = await seedDefaultSettings(operatorId);
    }

    // 1. Validate & Update Procurement Profile
    if (procurementProfile) {
      if (procurementProfile.facilityName !== undefined) {
        if (!procurementProfile.facilityName.trim()) {
          return res.status(400).json({ message: 'Facility Name cannot be empty' });
        }
        settings.procurementProfile.facilityName = procurementProfile.facilityName.trim();
      }

      if (procurementProfile.procurementLimit !== undefined) {
        const limit = Number(procurementProfile.procurementLimit);
        if (isNaN(limit) || limit < 0) {
          return res.status(400).json({ message: 'Procurement limit must be a positive number' });
        }
        settings.procurementProfile.procurementLimit = limit;
      }

      if (procurementProfile.defaultPaymentTerms !== undefined) {
        const validTerms = ['Net 15', 'Net 30', 'Net 45', 'Net 60'];
        if (!validTerms.includes(procurementProfile.defaultPaymentTerms)) {
          return res.status(400).json({ message: 'Invalid payment terms option' });
        }
        settings.procurementProfile.defaultPaymentTerms = procurementProfile.defaultPaymentTerms;
      }

      if (procurementProfile.billingCurrency !== undefined) {
        const validCurrencies = ['USD', 'EUR', 'GBP', 'CAD'];
        if (!validCurrencies.includes(procurementProfile.billingCurrency)) {
          return res.status(400).json({ message: 'Invalid billing currency' });
        }
        settings.procurementProfile.billingCurrency = procurementProfile.billingCurrency;
      }
    }

    // 2. Validate & Update Approval Workflows
    if (approvalWorkflows) {
      if (approvalWorkflows.managerSignoffThreshold !== undefined) {
        const threshold = Number(approvalWorkflows.managerSignoffThreshold);
        if (isNaN(threshold) || threshold < 0) {
          return res.status(400).json({ message: 'Manager sign-off threshold must be a positive number' });
        }
        settings.approvalWorkflows.managerSignoffThreshold = threshold;
      }

      if (Array.isArray(approvalWorkflows.approvers)) {
        const validatedApprovers = [];
        for (let i = 0; i < approvalWorkflows.approvers.length; i++) {
          const app = approvalWorkflows.approvers[i];
          const userId = app.userId || app.user?._id || app.user;
          if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: `Invalid approver user reference at position ${i + 1}` });
          }

          const existingUser = await User.findById(userId);
          if (!existingUser) {
            return res.status(400).json({ message: `Referenced approver user not found: ${userId}` });
          }

          validatedApprovers.push({
            user: existingUser._id,
            orderIndex: i,
          });
        }
        settings.approvalWorkflows.approvers = validatedApprovers;
      }
    }

    // 3. Validate & Update Material Preferences
    if (materialPreferences) {
      if (materialPreferences.minimumPurity !== undefined) {
        const purity = Number(materialPreferences.minimumPurity);
        if (isNaN(purity) || purity < 0 || purity > 100) {
          return res.status(400).json({ message: 'Minimum purity must be a percentage between 0 and 100' });
        }
        settings.materialPreferences.minimumPurity = purity;
      }

      if (materialPreferences.targetVolume !== undefined) {
        const volume = Number(materialPreferences.targetVolume);
        if (isNaN(volume) || volume < 0) {
          return res.status(400).json({ message: 'Target volume must be a positive number' });
        }
        settings.materialPreferences.targetVolume = volume;
      }

      if (materialPreferences.lowStockAlertEnabled !== undefined) {
        settings.materialPreferences.lowStockAlertEnabled = Boolean(materialPreferences.lowStockAlertEnabled);
      }

      if (materialPreferences.lowStockThreshold !== undefined) {
        const lowStock = Number(materialPreferences.lowStockThreshold);
        if (isNaN(lowStock) || lowStock < 0) {
          return res.status(400).json({ message: 'Low stock threshold must be a positive number' });
        }
        settings.materialPreferences.lowStockThreshold = lowStock;
      }
    }

    // 4. Validate & Update Logistics Partners
    if (Array.isArray(logisticsPartners)) {
      settings.logisticsPartners = logisticsPartners.map((lp) => ({
        carrierName: String(lp.carrierName || 'Carrier').trim(),
        apiStatus: lp.apiStatus === 'Connected' ? 'Connected' : 'Inactive',
      }));
    }

    // 5. Validate & Update Price Fixing
    if (priceFixing) {
      if (priceFixing.baseMaterialRate !== undefined) {
        const rate = Number(priceFixing.baseMaterialRate);
        if (isNaN(rate) || rate < 0) {
          return res.status(400).json({ message: 'Base material rate must be a positive number' });
        }
        settings.priceFixing.baseMaterialRate = rate;
      }

      if (priceFixing.marketAdjustment !== undefined) {
        const adj = Number(priceFixing.marketAdjustment);
        if (isNaN(adj) || adj < -100 || adj > 500) {
          return res.status(400).json({ message: 'Market adjustment must be between -100% and +500%' });
        }
        settings.priceFixing.marketAdjustment = adj;
      }

      if (priceFixing.manualPriceOverride !== undefined) {
        settings.priceFixing.manualPriceOverride = Boolean(priceFixing.manualPriceOverride);
      }
    }

    // 6. Validate & Update Whitelist
    if (Array.isArray(vendorWhitelisting)) {
      const validatedWhitelist = [];
      for (const item of vendorWhitelisting) {
        const vendorId = item.vendorId || item.vendor?._id || item.vendor;
        if (!mongoose.Types.ObjectId.isValid(vendorId)) {
          return res.status(400).json({ message: `Invalid vendor ID in whitelist: ${vendorId}` });
        }

        const vendorDoc = await Vendor.findOne({ _id: vendorId, addedBy: operatorId });
        if (!vendorDoc) {
          return res.status(400).json({ message: `Whitelisted vendor not found in your organization: ${vendorId}` });
        }

        validatedWhitelist.push({
          vendor: vendorDoc._id,
          status: item.status === 'Restricted' ? 'Restricted' : 'Preferred',
          addedAt: item.addedAt || new Date(),
        });
      }
      settings.vendorWhitelisting = validatedWhitelist;
    }

    await settings.save();

    // Reload with population
    const updated = await OperatorSettings.findById(settings._id)
      .populate('approvalWorkflows.approvers.user', 'fullName jobTitle email role')
      .populate('vendorWhitelisting.vendor', 'companyName vendorName licenseNumber complianceStatus complianceLabel monthlyCapacity hqLocation');

    return res.status(200).json({
      success: true,
      message: 'Operator settings saved successfully',
      settings: {
        _id: updated._id,
        procurementProfile: updated.procurementProfile,
        approvalWorkflows: {
          managerSignoffThreshold: updated.approvalWorkflows.managerSignoffThreshold,
          approvers: updated.approvalWorkflows.approvers.map((app) => ({
            _id: app._id,
            orderIndex: app.orderIndex,
            user: app.user
              ? {
                  _id: app.user._id,
                  fullName: app.user.fullName,
                  jobTitle: app.user.jobTitle,
                  email: app.user.email,
                  role: app.user.role,
                }
              : null,
          })),
        },
        materialPreferences: updated.materialPreferences,
        logisticsPartners: updated.logisticsPartners,
        erpIntegration: {
          integrationName: updated.erpIntegration?.integrationName || 'SAP S/4HANA v2.1.8',
          apiKeyMasked: updated.erpIntegration?.apiKeyMasked || '••••••••••••••••39A2',
          lastGeneratedAt: updated.erpIntegration?.lastGeneratedAt,
        },
        priceFixing: updated.priceFixing,
        vendorWhitelisting: formatWhitelistedVendors(updated.vendorWhitelisting),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Regenerate ERP API Key (Full key returned ONCE only)
 * @route   POST /api/settings/erp-key/regenerate
 * @access  Private (Operator)
 */
export const regenerateErpKey = async (req, res, next) => {
  try {
    const operatorId = req.user._id;

    let settings = await OperatorSettings.findOne({ operator: operatorId });
    if (!settings) {
      settings = await seedDefaultSettings(operatorId);
    }

    const newKey = generateApiKey('lt_live_');
    const masked = maskApiKey(newKey);
    const encrypted = encrypt(newKey);
    const hash = hashValue(newKey);

    settings.erpIntegration = {
      integrationName: settings.erpIntegration?.integrationName || 'SAP S/4HANA v2.1.8',
      apiKeyMasked: masked,
      apiKeyEncrypted: encrypted,
      apiKeyHash: hash,
      lastGeneratedAt: new Date(),
    };

    await settings.save();

    return res.status(200).json({
      success: true,
      message: 'New ERP API key generated successfully. Copy it now, as it will not be shown in full again.',
      apiKey: newKey, // Plain text returned only on generation
      apiKeyMasked: masked,
      lastGeneratedAt: settings.erpIntegration.lastGeneratedAt,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Initialize TOTP 2FA Setup
 * @route   POST /api/settings/2fa/setup
 * @access  Private (Operator)
 */
export const setup2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+twoFactorSecret +twoFactorTempSecret');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const secret = generateSecret();
    const encryptedSecret = encrypt(secret);

    user.twoFactorTempSecret = encryptedSecret;
    await user.save();

    const otpauthUrl = generateURI({
      secret,
      label: user.email,
      issuer: 'LeadTrack Marketplace',
    });

    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

    return res.status(200).json({
      success: true,
      manualSecret: secret,
      qrCodeDataUrl,
      otpauthUrl,
      issuer: 'LeadTrack Marketplace',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify and Enable TOTP 2FA with 6-digit verification code
 * @route   POST /api/settings/2fa/verify
 * @access  Private (Operator)
 */
export const verify2FA = async (req, res, next) => {
  try {
    const { code } = req.body;

    if (!code || !String(code).trim()) {
      return res.status(400).json({ message: '6-digit verification code is required' });
    }

    const cleanCode = String(code).replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ message: 'Verification code must be 6 digits' });
    }

    const user = await User.findById(req.user._id).select('+twoFactorSecret +twoFactorTempSecret');
    if (!user || !user.twoFactorTempSecret) {
      return res.status(400).json({ message: '2FA setup was not initiated. Please start setup again.' });
    }

    const secret = decrypt(user.twoFactorTempSecret);
    if (!secret) {
      return res.status(500).json({ message: 'Failed to decrypt pending 2FA secret' });
    }

    const verificationResult = verifySync({ token: cleanCode, secret });
    if (!verificationResult || !verificationResult.valid) {
      return res.status(400).json({ message: 'Invalid 6-digit code. Please check your authenticator app and try again.' });
    }

    // Promote temp secret to permanent secret
    user.twoFactorSecret = user.twoFactorTempSecret;
    user.twoFactorTempSecret = '';
    user.twoFactorEnabled = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Two-Factor Authentication (2FA) is now successfully activated on your account.',
      twoFactorEnabled: true,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Disable TOTP 2FA (requires valid TOTP code to confirm)
 * @route   POST /api/settings/2fa/disable
 * @access  Private (Operator)
 */
export const disable2FA = async (req, res, next) => {
  try {
    const { code } = req.body;

    if (!code || !String(code).trim()) {
      return res.status(400).json({ message: 'Current 6-digit 2FA code is required to disable 2FA' });
    }

    const cleanCode = String(code).replace(/\s+/g, '');
    const user = await User.findById(req.user._id).select('+twoFactorSecret +twoFactorEnabled');

    if (!user || !user.twoFactorEnabled) {
      return res.status(400).json({ message: '2FA is not currently enabled on this account' });
    }

    const secret = decrypt(user.twoFactorSecret);
    if (!secret) {
      return res.status(500).json({ message: 'Unable to verify 2FA secret' });
    }

    const verificationResult = verifySync({ token: cleanCode, secret });
    if (!verificationResult || !verificationResult.valid) {
      return res.status(400).json({ message: 'Invalid 2FA code. Please enter the current code from your authenticator app.' });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = '';
    user.twoFactorTempSecret = '';
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Two-Factor Authentication (2FA) has been disabled.',
      twoFactorEnabled: false,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Change User Password
 * @route   PUT /api/settings/password
 * @access  Private
 */
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ message: 'All password fields are required' });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'New password and confirmation do not match' });
    }

    if (!validatePasswordStrength(newPassword)) {
      return res.status(400).json({
        message: 'New password must be at least 8 characters long and contain at least one uppercase letter, one number, and one symbol',
      });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    user.password = newPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update Security Questions
 * @route   PUT /api/settings/security-questions
 * @access  Private
 */
export const updateSecurityQuestions = async (req, res, next) => {
  try {
    const { questions } = req.body;

    if (!Array.isArray(questions) || questions.length < 2) {
      return res.status(400).json({ message: 'Please provide at least 2 security questions' });
    }

    for (const item of questions) {
      if (!item.question?.trim() || !item.answer?.trim()) {
        return res.status(400).json({ message: 'Each security question and answer must be filled' });
      }
    }

    const user = await User.findById(req.user._id);
    user.securityQuestions = questions.map((q) => ({
      question: q.question.trim(),
      answerHash: hashValue(q.answer.toLowerCase().trim()),
    }));

    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Security questions updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Add / Update Whitelisted Vendor status
 * @route   POST /api/settings/whitelist/vendor
 * @access  Private (Operator)
 */
export const addWhitelistVendor = async (req, res, next) => {
  try {
    const operatorId = req.user._id;
    const { vendorId, status = 'Preferred' } = req.body;

    if (!vendorId || !mongoose.Types.ObjectId.isValid(vendorId)) {
      return res.status(400).json({ message: 'Valid Vendor ID is required' });
    }

    const vendorDoc = await Vendor.findOne({ _id: vendorId, addedBy: operatorId });
    if (!vendorDoc) {
      return res.status(404).json({ message: 'Vendor not found in your organization' });
    }

    let settings = await OperatorSettings.findOne({ operator: operatorId });
    if (!settings) {
      settings = await seedDefaultSettings(operatorId);
    }

    const existingIdx = settings.vendorWhitelisting.findIndex(
      (item) => (item.vendor?._id || item.vendor).toString() === vendorId.toString()
    );

    const validStatus = status === 'Restricted' ? 'Restricted' : 'Preferred';

    if (existingIdx >= 0) {
      settings.vendorWhitelisting[existingIdx].status = validStatus;
    } else {
      settings.vendorWhitelisting.push({
        vendor: vendorDoc._id,
        status: validStatus,
        addedAt: new Date(),
      });
    }

    await settings.save();

    const updated = await OperatorSettings.findById(settings._id).populate(
      'vendorWhitelisting.vendor',
      'companyName vendorName licenseNumber complianceStatus complianceLabel monthlyCapacity hqLocation'
    );

    return res.status(200).json({
      success: true,
      message: `Vendor added to ${validStatus} list`,
      vendorWhitelisting: formatWhitelistedVendors(updated.vendorWhitelisting),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Remove vendor from whitelist
 * @route   DELETE /api/settings/whitelist/vendor/:vendorId
 * @access  Private (Operator)
 */
export const removeWhitelistVendor = async (req, res, next) => {
  try {
    const operatorId = req.user._id;
    const { vendorId } = req.params;

    let settings = await OperatorSettings.findOne({ operator: operatorId });
    if (!settings) {
      return res.status(404).json({ message: 'Settings not found' });
    }

    settings.vendorWhitelisting = settings.vendorWhitelisting.filter(
      (item) =>
        (item.vendor?._id || item.vendor)?.toString() !== vendorId.toString() &&
        (item._id ? item._id.toString() !== vendorId.toString() : true)
    );

    await settings.save();

    const updated = await OperatorSettings.findById(settings._id).populate(
      'vendorWhitelisting.vendor',
      'companyName vendorName licenseNumber complianceStatus complianceLabel monthlyCapacity hqLocation'
    );

    return res.status(200).json({
      success: true,
      message: 'Vendor removed from whitelist',
      vendorWhitelisting: formatWhitelistedVendors(updated.vendorWhitelisting),
    });
  } catch (error) {
    next(error);
  }
};
