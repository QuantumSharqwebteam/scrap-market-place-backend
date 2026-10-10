import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    jobTitle: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // Never returned in normal queries
    },
    role: {
      type: String,
      required: [true, 'Role is required'],
      enum: {
        values: ['operator', 'vendor'],
        message: 'Role must be either "operator" or "vendor"',
      },
      lowercase: true,
      trim: true,
    },
    // Linked Vendor Record (for role: 'vendor')
    vendor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vendor',
      default: null,
    },
    // Owning operator account for team members (null for the account owner itself)
    organizationOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    // Team member details (set when added from Operator Settings)
    phoneNumber: {
      type: String,
      default: '',
      trim: true,
    },
    // Key of a role in the owner's OperatorSettings.rbac.roles
    designationRole: {
      type: String,
      default: '',
      trim: true,
    },
    // Legacy: keys of modules with access (treated as full control). Superseded by modulePermissions.
    moduleAccess: {
      type: [String],
      default: [],
    },
    // Per-module permission level; modules not listed have no access
    modulePermissions: {
      type: [
        {
          _id: false,
          module: { type: String, required: true, trim: true },
          level: { type: String, enum: ['full', 'view'], required: true },
        },
      ],
      default: [],
    },
    employeeId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    avatarUrl: {
      type: String,
      default: '',
      trim: true,
    },
    // IANA time zone chosen in Basic Profile (e.g. "Asia/Kolkata"); empty = not set
    // Entity details captured on registration step 2
    companyName: { type: String, trim: true, default: '', maxlength: 150 },
    licenseNumber: { type: String, trim: true, default: '', maxlength: 60 },
    city: { type: String, trim: true, default: '', maxlength: 60 },
    country: { type: String, trim: true, default: '', maxlength: 60 },
    timezone: {
      type: String,
      default: '',
      trim: true,
    },
    // Marketplace lots saved by this user (bookmark toggle on listing cards)
    bookmarkedLots: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Lot' }],
      default: [],
    },
    // Keys of the notifications this user has marked as read (capped by the notification controller)
    readNotificationKeys: {
      type: [String],
      default: [],
      select: false,
    },
    // Set when the organization owner revokes this member's access
    accessRevoked: {
      type: Boolean,
      default: false,
    },
    accessRevokedAt: {
      type: Date,
      default: null,
    },
    // Security & 2FA Configuration
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    twoFactorSecret: {
      type: String,
      default: '',
      select: false, // Never returned in normal queries
    },
    twoFactorTempSecret: {
      type: String,
      default: '',
      select: false,
    },
    // Password reset by emailed 6-digit code. Only a SHA-256 hash of the code is stored.
    resetPasswordOtp: { type: String, default: null, select: false },
    resetPasswordOtpExpires: { type: Date, default: null, select: false },
    resetPasswordOtpSentAt: { type: Date, default: null, select: false },
    resetPasswordOtpAttempts: { type: Number, default: 0, select: false },
    securityQuestions: [
      {
        question: {
          type: String,
          required: true,
        },
        answerHash: {
          type: String,
          required: true,
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Module permissions. Members created before per-module levels existed only have `moduleAccess`,
// which is treated as full control.
userSchema.methods.getModulePermissions = function () {
  if (this.modulePermissions?.length) {
    return this.modulePermissions.map((p) => ({ module: p.module, level: p.level }));
  }
  return (this.moduleAccess || []).map((module) => ({ module, level: 'full' }));
};

// 'full' | 'view' | null (no access) for one module
userSchema.methods.getModuleLevel = function (moduleKey) {
  return this.getModulePermissions().find((p) => p.module === moduleKey)?.level || null;
};

// Return safe user representation without sensitive fields
userSchema.methods.toSafeObject = function () {
  return {
    isOwner: !this.organizationOwner,
    modulePermissions: this.getModulePermissions(),
    id: this._id,
    fullName: this.fullName,
    jobTitle: this.jobTitle,
    email: this.email,
    phoneNumber: this.phoneNumber || '',
    avatarUrl: this.avatarUrl || '',
    timezone: this.timezone || '',
    companyName: this.companyName || '',
    licenseNumber: this.licenseNumber || '',
    city: this.city || '',
    country: this.country || '',
    role: this.role,
    vendor: this.vendor,
    twoFactorEnabled: Boolean(this.twoFactorEnabled),
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const User = mongoose.model('User', userSchema);

export default User;
