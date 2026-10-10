import crypto from 'crypto';
import { createRequire } from 'module';
import mongoose from 'mongoose';
import OperatorSettings from '../models/OperatorSettings.js';
import User from '../models/User.js';
import ListingOption from '../models/ListingOption.js';
import Vendor from '../models/Vendor.js';
import { isValidName, isValidEmail, NAME_ERROR, EMAIL_ERROR } from '../utils/validators.js';
import { VENDOR_DESIGNATION_ROLE } from '../config/modules.js';
import { getIO } from '../socket.js';
import {
  encrypt,
  decrypt,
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

const USER_PUBLIC_FIELDS = 'fullName jobTitle email role';
const SETTINGS_OPTION_CATEGORIES = ['payment_terms', 'billing_currency'];

/**
 * Users belonging to an operator's organization (the owner plus team members)
 */
const orgUsersFilter = (operatorId) => ({
  $or: [{ _id: operatorId }, { organizationOwner: operatorId }],
});

/**
 * Find the operator's settings record, creating an empty one if needed.
 * No starting values are written here — those come from the seed script.
 */
const findOrCreateSettings = async (operatorId) => {
  const existing = await OperatorSettings.findOne({ operator: operatorId });
  if (existing) return existing;
  return await OperatorSettings.create({ operator: operatorId });
};

const loadPopulatedSettings = (settingsId) =>
  OperatorSettings.findById(settingsId)
    .populate('approvalWorkflows.approvers.user', USER_PUBLIC_FIELDS);

/**
 * Load active dropdown options (payment terms, billing currencies) from the database
 */
const loadSettingsOptions = async () => {
  const options = await ListingOption.find({
    category: { $in: SETTINGS_OPTION_CATEGORIES },
    isActive: true,
  }).sort({ sortOrder: 1, label: 1 });

  const byCategory = (category) =>
    options
      .filter((o) => o.category === category)
      .map((o) => ({ value: o.value, label: o.label }));

  return {
    paymentTerms: byCategory('payment_terms'),
    billingCurrencies: byCategory('billing_currency'),
  };
};

// Retired RBAC modules and the module that replaces each one (null = retired with no replacement, dropped)
const LEGACY_MODULE_KEYS = {
  weighbridge_ops: null,
  listing: null,
  audit_trail: 'settings',
  financial_approval: 'order_tracking',
  inventory: 'dashboard',
  inventory_management: 'dashboard',
};

const remapModuleKey = (key) => (Object.prototype.hasOwnProperty.call(LEGACY_MODULE_KEYS, key) ? LEGACY_MODULE_KEYS[key] : key);

/**
 * One-time migration of saved data that still uses retired module keys:
 * the operator's saved permission table and the organization's member permissions.
 * Does nothing (and writes nothing) when no legacy key is present.
 */
const migrateLegacyModules = async (operatorId, settings) => {
  const hasLegacy = (key) => Object.prototype.hasOwnProperty.call(LEGACY_MODULE_KEYS, key);

  // 1. Operator's saved permission table (rbac.modules)
  const savedModules = settings?.rbac?.modules || [];
  if (savedModules.some((m) => hasLegacy(m.key))) {
    const newKeys = [...new Set(savedModules.map((m) => remapModuleKey(m.key)).filter(Boolean))];
    const options = await ListingOption.find({ category: 'rbac_module', value: { $in: newKeys } });
    const labelFor = (key) => options.find((o) => o.value === key)?.label;

    const seen = new Set();
    settings.rbac.modules = savedModules.reduce((acc, m) => {
      const key = remapModuleKey(m.key);
      if (!key || seen.has(key)) return acc;
      seen.add(key);
      acc.push({
        key,
        label: hasLegacy(m.key) ? labelFor(key) || m.label : m.label,
        grants: [...(m.grants || [])],
      });
      return acc;
    }, []);
    await settings.save();
  }

  // 2. Members of this organization
  const members = await User.find(orgUsersFilter(operatorId)).select(MEMBER_PROFILE_FIELDS);
  for (const member of members) {
    const perms = member.modulePermissions || [];
    const access = member.moduleAccess || [];
    if (!perms.some((p) => hasLegacy(p.module)) && !access.some(hasLegacy)) continue;

    const merged = new Map();
    perms.forEach((p) => {
      const key = remapModuleKey(p.module);
      if (!key) return;
      if (!merged.has(key) || p.level === 'full') merged.set(key, p.level);
    });
    member.modulePermissions = [...merged].map(([module, level]) => ({ module, level }));
    member.moduleAccess = [...new Set(access.map(remapModuleKey).filter(Boolean))];
    await member.save();
  }
};

/**
 * The operator's RBAC roles/modules. When the operator has not saved their own,
 * the default roles/modules stored in ListingOption (rbac_role / rbac_module) are used.
 */
const resolveRbac = async (settings) => {
  const savedRoles = settings?.rbac?.roles || [];
  const savedModules = settings?.rbac?.modules || [];

  const defaults = await ListingOption.find({
    category: { $in: ['rbac_role', 'rbac_module'] },
    isActive: true,
  }).sort({ sortOrder: 1, label: 1 });
  const defaultModules = defaults
    .filter((o) => o.category === 'rbac_module' && !Object.prototype.hasOwnProperty.call(LEGACY_MODULE_KEYS, o.value))
    .map((o) => ({ key: o.value, label: o.label, grants: [] }));

  // Modules added to the platform after an operator saved their table are appended (no grants yet)
  const savedKeys = new Set(savedModules.map((m) => m.key));
  const modules = savedModules.length
    ? [...savedModules, ...defaultModules.filter((m) => !savedKeys.has(m.key))]
    : defaultModules;

  return {
    roles: savedRoles.length
      ? savedRoles
      : defaults.filter((o) => o.category === 'rbac_role').map((o) => ({ key: o.value, label: o.label })),
    modules,
  };
};

/**
 * Vendor portal modules (rbac_vendor_module options) that can be granted to a vendor company's members
 */
const loadVendorModules = async () => {
  const options = await ListingOption.find({ category: 'rbac_vendor_module', isActive: true }).sort({
    sortOrder: 1,
    label: 1,
  });
  return options.map((o) => ({ key: o.value, label: o.label }));
};

const MEMBER_PROFILE_FIELDS =
  'designationRole moduleAccess modulePermissions employeeId phoneNumber avatarUrl organizationOwner accessRevoked accessRevokedAt createdAt';
const PERMISSION_LEVELS = ['full', 'view'];

/**
 * A member's module permissions. Members created before per-module levels existed
 * only have `moduleAccess` (a list of module keys), which is treated as full control.
 */
const getMemberPermissions = (u) => {
  if (u.modulePermissions?.length) {
    return u.modulePermissions.map((p) => ({ module: p.module, level: p.level }));
  }
  return (u.moduleAccess || []).map((module) => ({ module, level: 'full' }));
};

const formatMemberProfile = (u) => ({
  employeeId: u.employeeId || '',
  phoneNumber: u.phoneNumber || '',
  avatarUrl: u.avatarUrl || '',
  designationRole: u.designationRole || '',
  modulePermissions: getMemberPermissions(u),
  isOwner: !u.organizationOwner,
  accessRevoked: Boolean(u.accessRevoked),
  accessRevokedAt: u.accessRevokedAt || null,
});

/**
 * Accounts in the operator's organization, with live presence from Socket.io
 */
const loadOrgAccounts = async (operatorId) => {
  const users = await User.find(orgUsersFilter(operatorId)).select(
    `${USER_PUBLIC_FIELDS} ${MEMBER_PROFILE_FIELDS}`
  );
  const rooms = getIO()?.sockets?.adapter?.rooms;

  // The signed-in user stays first, everyone else newest first
  const me = operatorId.toString();
  users.sort((a, b) => {
    if (a._id.toString() === me) return -1;
    if (b._id.toString() === me) return 1;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  return users.map((u) => ({
    _id: u._id,
    fullName: u.fullName,
    jobTitle: u.jobTitle,
    email: u.email,
    role: u.role,
    ...formatMemberProfile(u),
    isCurrentUser: u._id.toString() === operatorId.toString(),
    status: u.accessRevoked ? 'revoked' : rooms?.get(`user_${u._id}`)?.size > 0 ? 'active' : 'offline',
  }));
};

/**
 * Shape a (possibly missing) settings document for API responses.
 */
const formatSettings = async (operatorId, settings) => {
  const s = settings || {};
  const rbac = await resolveRbac(settings);
  const vendorModules = await loadVendorModules();
  return {
    _id: s._id || null,
    procurementProfile: {
      facilityName: s.procurementProfile?.facilityName ?? '',
      procurementLimit: s.procurementProfile?.procurementLimit ?? null,
      defaultPaymentTerms: s.procurementProfile?.defaultPaymentTerms ?? '',
      billingCurrency: s.procurementProfile?.billingCurrency ?? '',
    },
    approvalWorkflows: {
      managerSignoffThreshold: s.approvalWorkflows?.managerSignoffThreshold ?? null,
      approvers: (s.approvalWorkflows?.approvers || []).map((app) => ({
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
    materialPreferences: {
      minimumPurity: s.materialPreferences?.minimumPurity ?? null,
      targetVolume: s.materialPreferences?.targetVolume ?? null,
      lowStockAlertEnabled: Boolean(s.materialPreferences?.lowStockAlertEnabled),
      lowStockThreshold: s.materialPreferences?.lowStockThreshold ?? null,
    },
    logisticsPartners: s.logisticsPartners || [],
    securityAccess: {
      twoFactorThreshold: s.securityAccess?.twoFactorThreshold ?? null,
    },
    priceFixing: {
      baseMaterialRate: s.priceFixing?.baseMaterialRate ?? null,
      marketAdjustment: s.priceFixing?.marketAdjustment ?? null,
      manualPriceOverride: Boolean(s.priceFixing?.manualPriceOverride),
    },
    rbac: {
      roles: rbac.roles.map((r) => ({ key: r.key, label: r.label })),
      modules: rbac.modules.map((m) => ({
        key: m.key,
        label: m.label,
        grants: [...(m.grants || [])],
      })),
      // Designation role whose members are vendor-company logins, and the modules they can be granted
      vendorRoleKey: VENDOR_DESIGNATION_ROLE,
      vendorModules,
    },
  };
};

/**
 * Parse an optional number from request input, bounded by min/max.
 * Accepts formatted strings like "$ 250,000.00". Returns { value } or { error }.
 */
const parseAmount = (raw, { min = 0, max = Infinity } = {}) => {
  if (raw === null || raw === '') return { value: null };
  const cleaned = typeof raw === 'string' ? raw.replace(/[$,%\s]/g, '') : raw;
  const num = Number(cleaned);
  if (cleaned === '' || Number.isNaN(num) || num < min || num > max) return { error: true };
  return { value: num };
};

const slugifyRoleKey = (label) =>
  String(label)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/**
 * @desc    Get operator settings & associated metadata
 * @route   GET /api/settings
 * @access  Private (Operator)
 */
export const getSettings = async (req, res, next) => {
  try {
    const operatorId = req.user._id;

    const existing = await OperatorSettings.findOne({ operator: operatorId });
    if (existing) await migrateLegacyModules(operatorId, existing);
    const settings = existing ? await loadPopulatedSettings(existing._id) : null;

    // Approver candidates: only accounts inside this operator's organization
    const orgUsers = await User.find(orgUsersFilter(operatorId)).select(USER_PUBLIC_FIELDS);

    // Fresh user security details
    const currentUser = await User.findById(operatorId).select('+twoFactorEnabled securityQuestions');

    return res.status(200).json({
      success: true,
      configured: Boolean(existing),
      settings: await formatSettings(operatorId, settings),
      options: await loadSettingsOptions(),
      accounts: await loadOrgAccounts(operatorId),
      accountDetails: {
        fullName: req.user.fullName,
        role: req.user.jobTitle,
        email: req.user.email,
        twoFactorEnabled: !!currentUser?.twoFactorEnabled,
        hasSecurityQuestions: !!(currentUser?.securityQuestions && currentUser.securityQuestions.length > 0),
      },
      availableUsers: orgUsers.map((u) => ({
        _id: u._id,
        fullName: u.fullName,
        jobTitle: u.jobTitle,
        email: u.email,
        role: u.role,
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
      securityAccess,
      priceFixing,
      rbac,
    } = req.body;

    const settings = await findOrCreateSettings(operatorId);

    // 1. Validate & Update Procurement Profile
    if (procurementProfile) {
      if (procurementProfile.facilityName !== undefined) {
        const name = String(procurementProfile.facilityName ?? '').trim();
        if (!name) {
          return res.status(400).json({ message: 'Facility Name cannot be empty' });
        }
        settings.procurementProfile.facilityName = name;
      }

      if (procurementProfile.procurementLimit !== undefined) {
        const { value, error } = parseAmount(procurementProfile.procurementLimit);
        if (error) {
          return res.status(400).json({ message: 'Procurement limit must be a positive number' });
        }
        settings.procurementProfile.procurementLimit = value;
      }

      if (procurementProfile.defaultPaymentTerms !== undefined || procurementProfile.billingCurrency !== undefined) {
        const options = await loadSettingsOptions();

        if (procurementProfile.defaultPaymentTerms !== undefined) {
          const term = procurementProfile.defaultPaymentTerms;
          if (term && !options.paymentTerms.some((o) => o.value === term)) {
            return res.status(400).json({ message: 'Invalid payment terms option' });
          }
          settings.procurementProfile.defaultPaymentTerms = term || '';
        }

        if (procurementProfile.billingCurrency !== undefined) {
          const currency = procurementProfile.billingCurrency;
          if (currency && !options.billingCurrencies.some((o) => o.value === currency)) {
            return res.status(400).json({ message: 'Invalid billing currency' });
          }
          settings.procurementProfile.billingCurrency = currency || '';
        }
      }
    }

    // 2. Validate & Update Approval Workflows
    if (approvalWorkflows) {
      if (approvalWorkflows.managerSignoffThreshold !== undefined) {
        const { value, error } = parseAmount(approvalWorkflows.managerSignoffThreshold);
        if (error) {
          return res.status(400).json({ message: 'Manager sign-off threshold must be a positive number' });
        }
        settings.approvalWorkflows.managerSignoffThreshold = value;
      }

      if (Array.isArray(approvalWorkflows.approvers)) {
        const validatedApprovers = [];
        for (let i = 0; i < approvalWorkflows.approvers.length; i++) {
          const app = approvalWorkflows.approvers[i];
          const userId = app.userId || app.user?._id || app.user;
          if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: `Invalid approver user reference at position ${i + 1}` });
          }

          const existingUser = await User.findOne({ _id: userId, ...orgUsersFilter(operatorId) });
          if (!existingUser) {
            return res.status(400).json({ message: `Approver not found in your organization: ${userId}` });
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
        const { value, error } = parseAmount(materialPreferences.minimumPurity, { max: 100 });
        if (error) {
          return res.status(400).json({ message: 'Minimum purity must be a percentage between 0 and 100' });
        }
        settings.materialPreferences.minimumPurity = value;
      }

      if (materialPreferences.targetVolume !== undefined) {
        const { value, error } = parseAmount(materialPreferences.targetVolume);
        if (error) {
          return res.status(400).json({ message: 'Target volume must be a positive number' });
        }
        settings.materialPreferences.targetVolume = value;
      }

      if (materialPreferences.lowStockAlertEnabled !== undefined) {
        settings.materialPreferences.lowStockAlertEnabled = Boolean(materialPreferences.lowStockAlertEnabled);
      }

      if (materialPreferences.lowStockThreshold !== undefined) {
        const { value, error } = parseAmount(materialPreferences.lowStockThreshold);
        if (error) {
          return res.status(400).json({ message: 'Low stock threshold must be a positive number' });
        }
        settings.materialPreferences.lowStockThreshold = value;
      }
    }

    // 4. Validate & Update Logistics Partners
    if (Array.isArray(logisticsPartners)) {
      const validatedPartners = [];
      for (const lp of logisticsPartners) {
        const carrierName = String(lp.carrierName ?? '').trim();
        if (!carrierName) {
          return res.status(400).json({ message: 'Carrier name is required for every logistics partner' });
        }
        validatedPartners.push({
          carrierName,
          apiStatus: lp.apiStatus === 'Connected' ? 'Connected' : 'Inactive',
        });
      }
      settings.logisticsPartners = validatedPartners;
    }

    // 5. Validate & Update Security & Access
    if (securityAccess && securityAccess.twoFactorThreshold !== undefined) {
      const { value, error } = parseAmount(securityAccess.twoFactorThreshold);
      if (error) {
        return res.status(400).json({ message: '2FA threshold must be a positive number' });
      }
      settings.securityAccess = { twoFactorThreshold: value };
    }

    // 6. Validate & Update Price Fixing
    if (priceFixing) {
      if (priceFixing.baseMaterialRate !== undefined) {
        const { value, error } = parseAmount(priceFixing.baseMaterialRate);
        if (error) {
          return res.status(400).json({ message: 'Base material rate must be a positive number' });
        }
        settings.priceFixing.baseMaterialRate = value;
      }

      if (priceFixing.marketAdjustment !== undefined) {
        const { value, error } = parseAmount(priceFixing.marketAdjustment, { min: -100, max: 500 });
        if (error) {
          return res.status(400).json({ message: 'Market adjustment must be between -100% and +500%' });
        }
        settings.priceFixing.marketAdjustment = value;
      }

      if (priceFixing.manualPriceOverride !== undefined) {
        settings.priceFixing.manualPriceOverride = Boolean(priceFixing.manualPriceOverride);
      }
    }

    // 7. Validate & Update RBAC Permission Matrix
    if (rbac) {
      const currentRbac = await resolveRbac(settings);
      const currentModules = currentRbac.modules;
      let roles = currentRbac.roles.map((r) => ({ key: r.key, label: r.label }));

      if (Array.isArray(rbac.roles)) {
        roles = [];
        for (const role of rbac.roles) {
          const label = String(role.label ?? '').trim();
          if (!label) {
            return res.status(400).json({ message: 'Every role needs a name' });
          }
          const key = slugifyRoleKey(role.key || label);
          if (!key) {
            return res.status(400).json({ message: `Invalid role name: ${label}` });
          }
          if (roles.some((r) => r.key === key)) {
            return res.status(400).json({ message: `Duplicate role: ${label}` });
          }
          roles.push({ key, label });
        }
      }

      const roleKeys = new Set(roles.map((r) => r.key));
      const incomingGrants = new Map(
        (Array.isArray(rbac.modules) ? rbac.modules : []).map((m) => [m.key, m.grants])
      );

      // Modules come from the database; only their role grants are editable here
      const modules = currentModules.map((m) => {
        const grants = incomingGrants.has(m.key) ? incomingGrants.get(m.key) : m.grants;
        return {
          key: m.key,
          label: m.label,
          grants: [...new Set((Array.isArray(grants) ? grants : []).map(String))].filter((g) => roleKeys.has(g)),
        };
      });

      settings.rbac = { roles, modules };
    }

    await settings.save();

    // Reload with population
    const updated = await loadPopulatedSettings(settings._id);

    return res.status(200).json({
      success: true,
      message: 'Operator settings saved successfully',
      settings: await formatSettings(operatorId, updated),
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
 * Generate a unique employee ID (EMP-#####) for a new member
 */
const generateEmployeeId = async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `EMP-${crypto.randomInt(10000, 100000)}`;
    if (!(await User.findOne({ employeeId: candidate }))) return candidate;
  }
  throw new Error('Could not generate a unique employee ID');
};
// Member phone numbers are exactly 10 digits, nothing else
const PHONE_REGEX = /^\d{10}$/;

/**
 * Normalise module access input: accepts an array of module keys
 * or an object of { moduleKey: boolean }.
 */
const normaliseModuleAccess = (input) => {
  if (Array.isArray(input)) return input.map(String);
  if (input && typeof input === 'object') {
    return Object.entries(input)
      .filter(([, enabled]) => enabled === true)
      .map(([key]) => key);
  }
  return null;
};

/**
 * @desc    Add a team member to the operator's organization
 * @route   POST /api/settings/members
 * @access  Private (Operator - organization owner)
 */
export const addMember = async (req, res, next) => {
  try {
    const operatorId = req.user._id;

    if (req.user.organizationOwner) {
      return res.status(403).json({ message: 'Only the organization owner can add members' });
    }

    const { fullName, temporaryPassword, email, phoneNumber, role, moduleAccess, vendorId } = req.body || {};
    const errors = {};

    const name = typeof fullName === 'string' ? fullName.trim() : '';
    if (!isValidName(name)) {
      errors.fullName = NAME_ERROR;
    }

    if (typeof temporaryPassword !== 'string' || !temporaryPassword) {
      errors.temporaryPassword = 'Temporary password is required';
    } else if (!validatePasswordStrength(temporaryPassword)) {
      errors.temporaryPassword =
        'Temporary password must be at least 8 characters with 1 uppercase letter, 1 number, and 1 symbol';
    }

    const normalisedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalisedEmail) {
      errors.email = 'Email is required';
    } else if (!isValidEmail(normalisedEmail)) {
      errors.email = EMAIL_ERROR;
    }

    const phone = typeof phoneNumber === 'string' ? phoneNumber.trim() : '';
    if (!phone) {
      errors.phoneNumber = 'Phone number is required';
    } else if (!PHONE_REGEX.test(phone)) {
      errors.phoneNumber = 'Phone number must be exactly 10 digits';
    }

    // Roles and modules are validated against this operator's RBAC configuration
    const settings = await OperatorSettings.findOne({ operator: operatorId });
    const { roles, modules } = await resolveRbac(settings);

    const roleKey = typeof role === 'string' ? role.trim().toLowerCase() : '';
    const roleDef = roles.find((r) => r.key === roleKey);
    if (!roles.length) {
      errors.role = 'No designation roles are configured for your organization';
    } else if (!roleDef) {
      errors.role = 'Please select a valid designation role';
    }

    // Vendor members are granted vendor portal modules; linking a vendor company is optional
    const isVendorMember = roleDef?.key === VENDOR_DESIGNATION_ROLE;
    let vendorDoc = null;
    if (isVendorMember && vendorId) {
      if (!mongoose.Types.ObjectId.isValid(vendorId)) {
        errors.vendorId = 'Invalid vendor company';
      } else {
        vendorDoc = await Vendor.findOne({ _id: vendorId, addedBy: operatorId }).select('_id');
        if (!vendorDoc) errors.vendorId = 'Vendor company not found in your organization';
      }
    }

    const requestedModules = normaliseModuleAccess(moduleAccess ?? []);
    const grantableModules = isVendorMember ? await loadVendorModules() : modules;
    const moduleKeys = new Set(grantableModules.map((m) => m.key));
    if (requestedModules === null) {
      errors.moduleAccess = 'Module access must be a list of modules';
    } else if (requestedModules.some((key) => !moduleKeys.has(key))) {
      errors.moduleAccess = 'One or more selected modules are not recognised';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: Object.values(errors)[0], errors });
    }

    const existing = await User.findOne({ email: normalisedEmail });
    if (existing) {
      return res.status(409).json({
        message: 'Email is already registered',
        errors: { email: 'Email is already registered' },
      });
    }

    let member;
    let createdVendor = null;
    try {
      // A vendor member with no linked company gets their own isolated Vendor record
      if (isVendorMember && !vendorDoc) {
        createdVendor = await Vendor.create({
          companyName: name,
          leadManagerName: name,
          secureEmail: normalisedEmail,
          status: 'active',
          profileIncomplete: true,
          addedBy: operatorId,
        });
        vendorDoc = createdVendor;
      }

      const employeeId = await generateEmployeeId();
      // Password is hashed by the User model pre-save hook
      member = await User.create({
        employeeId,
        fullName: name,
        jobTitle: roleDef.label,
        email: normalisedEmail,
        password: temporaryPassword,
        role: isVendorMember ? 'vendor' : 'operator',
        vendor: vendorDoc?._id ?? null,
        organizationOwner: operatorId,
        phoneNumber: phone,
        designationRole: roleDef.key,
        modulePermissions: [...new Set(requestedModules)].map((module) => ({ module, level: 'full' })),
      });
    } catch (err) {
      if (createdVendor) await Vendor.deleteOne({ _id: createdVendor._id });
      if (err?.code === 11000) {
        return res.status(409).json({
          message: 'Email is already registered',
          errors: { email: 'Email is already registered' },
        });
      }
      throw err;
    }

    if (createdVendor) {
      createdVendor.user = member._id;
      await createdVendor.save();
    }

    return res.status(201).json({
      success: true,
      message: `${member.fullName} was added to your organization`,
      member: {
        _id: member._id,
        fullName: member.fullName,
        jobTitle: member.jobTitle,
        email: member.email,
        phoneNumber: member.phoneNumber,
        designationRole: member.designationRole,
        employeeId: member.employeeId,
        modulePermissions: getMemberPermissions(member),
        moduleAccess: getMemberPermissions(member).map((p) => p.module),
        organizationOwner: member.organizationOwner,
        createdAt: member.createdAt,
      },
      accounts: await loadOrgAccounts(operatorId),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Load a member of the requesting owner's organization, or send the error response.
 * Returns null when a response has already been sent.
 */
const findOrgMember = async (req, res) => {
  if (req.user.organizationOwner) {
    res.status(403).json({ message: 'Only the organization owner can manage members' });
    return null;
  }

  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ message: 'Invalid member ID' });
    return null;
  }

  const member = await User.findOne({ _id: id, organizationOwner: req.user._id });
  if (!member) {
    res.status(404).json({ message: 'Member not found in your organization' });
    return null;
  }
  return member;
};

const memberResponse = async (req, member, message) => ({
  success: true,
  message,
  member: {
    _id: member._id,
    fullName: member.fullName,
    jobTitle: member.jobTitle,
    email: member.email,
    ...formatMemberProfile(member),
  },
  accounts: await loadOrgAccounts(req.user._id),
});

/**
 * @desc    Update a member's module permission levels
 * @route   PATCH /api/settings/members/:id/permissions
 * @access  Private (Operator - organization owner)
 * @body    { modulePermissions: { [moduleKey]: 'full' | 'view' | 'none' } }
 *          or { modulePermissions: [{ module, level }] }
 */
export const updateMemberPermissions = async (req, res, next) => {
  try {
    const member = await findOrgMember(req, res);
    if (!member) return;

    const input = req.body?.modulePermissions;
    let entries;
    if (Array.isArray(input)) {
      entries = input.map((p) => [p?.module, p?.level]);
    } else if (input && typeof input === 'object') {
      entries = Object.entries(input);
    } else {
      return res.status(400).json({ message: 'modulePermissions is required' });
    }

    // Vendor-company members are limited to vendor portal modules, operator staff to operator modules
    const settings = await OperatorSettings.findOne({ operator: req.user._id });
    const grantable = member.role === 'vendor' ? await loadVendorModules() : (await resolveRbac(settings)).modules;
    const moduleKeys = new Set(grantable.map((m) => m.key));

    const permissions = [];
    for (const [module, level] of entries) {
      if (!moduleKeys.has(module)) {
        return res.status(400).json({ message: `Unknown module: ${module}` });
      }
      if (level === 'none' || level === null || level === undefined) continue;
      if (!PERMISSION_LEVELS.includes(level)) {
        return res.status(400).json({ message: `Invalid permission level for ${module}` });
      }
      if (!permissions.some((p) => p.module === module)) {
        permissions.push({ module, level });
      }
    }

    member.modulePermissions = permissions;
    member.moduleAccess = [];
    await member.save();

    return res.status(200).json(await memberResponse(req, member, 'Member permissions updated'));
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Revoke a member's access (blocks login, API and socket access)
 * @route   PATCH /api/settings/members/:id/revoke
 * @access  Private (Operator - organization owner)
 */
export const revokeMemberAccess = async (req, res, next) => {
  try {
    const member = await findOrgMember(req, res);
    if (!member) return;

    member.accessRevoked = true;
    member.accessRevokedAt = new Date();
    await member.save();

    // Disconnect any live sessions
    getIO()?.in(`user_${member._id}`).disconnectSockets(true);

    return res.status(200).json(await memberResponse(req, member, `Access revoked for ${member.fullName}`));
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Restore a previously revoked member's access
 * @route   PATCH /api/settings/members/:id/restore
 * @access  Private (Operator - organization owner)
 */
export const restoreMemberAccess = async (req, res, next) => {
  try {
    const member = await findOrgMember(req, res);
    if (!member) return;

    member.accessRevoked = false;
    member.accessRevokedAt = null;
    await member.save();

    return res.status(200).json(await memberResponse(req, member, `Access restored for ${member.fullName}`));
  } catch (error) {
    next(error);
  }
};
