import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import crypto from 'crypto';
import User from '../models/User.js';
import { encrypt, decrypt } from '../utils/cryptoUtils.js';
import { sendOtpEmail, OTP_VALID_MINUTES } from '../utils/sendEmail.js';
import { uploadBufferToS3, deleteObjectFromS3 } from '../services/s3Service.js';
import { detectImageType } from '../utils/imageType.js';
import { isValidName, isValidEmail, isValidPlace, NAME_ERROR, EMAIL_ERROR, placeError } from '../utils/validators.js';

/**
 * Generate signed JWT token
 */
const generateToken = (id, role) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign(
    { id, role },
    secret,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    }
  );
};

/**
 * Final step of a successful credential check: either start the 2FA challenge or issue the session token
 */
const sendLoginResponse = (res, user) => {
  if (user.twoFactorEnabled) {
    const pendingToken = jwt.sign(
      { id: user._id, role: user.role, type: '2fa_pending' },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );

    return res.status(200).json({
      success: true,
      requires2FA: true,
      pendingToken,
      message: 'Two-factor authentication code required',
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });
  }

  const token = generateToken(user._id, user.role);

  return res.status(200).json({
    success: true,
    message: 'Login successful',
    token,
    user: user.toSafeObject(),
  });
};

/**
 * Enforce server-side password strength rules
 */
export const validatePasswordStrength = (password) => {
  if (typeof password !== 'string') return false;
  const hasMinLength = password.length >= 8;
  const hasUpperCase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);

  return hasMinLength && hasUpperCase && hasNumber && hasSymbol;
};

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
export const register = async (req, res, next) => {
  try {
    const { fullName, jobTitle, email, password, confirmPassword, role } = req.body;

    // Validate required fields
    if (
      !fullName?.trim() ||
      !jobTitle?.trim() ||
      !email?.trim() ||
      !password ||
      !confirmPassword ||
      !role?.trim()
    ) {
      return res.status(400).json({
        message: 'All fields are required: fullName, jobTitle, email, password, confirmPassword, role',
      });
    }

    if (!isValidName(fullName)) {
      return res.status(400).json({ message: NAME_ERROR });
    }

    const cleanEmail = email.toLowerCase().trim();
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ message: EMAIL_ERROR });
    }

    // Optional entity location (sent by the registration wizard)
    const { city, country, companyName, licenseNumber } = req.body;
    if (city && !isValidPlace(city)) {
      return res.status(400).json({ message: placeError('HQ City') });
    }
    if (country && !isValidPlace(country)) {
      return res.status(400).json({ message: placeError('HQ Country') });
    }
    if (String(companyName || '').length > 150 || String(licenseNumber || '').length > 60) {
      return res.status(400).json({ message: 'Company name or license number is too long' });
    }

    // Passwords match validation
    if (password !== confirmPassword) {
      return res.status(400).json({
        message: 'Passwords do not match',
      });
    }

    // Role validation
    const cleanRole = role.toLowerCase().trim();
    if (!['operator', 'vendor'].includes(cleanRole)) {
      return res.status(400).json({
        message: 'Role must be either "operator" or "vendor"',
      });
    }

    // Password strength validation
    if (!validatePasswordStrength(password)) {
      return res.status(400).json({
        message:
          'Password must be at least 8 characters long and contain at least one uppercase letter, one number, and one symbol',
      });
    }

    // Duplicate email check
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({
        message: 'An account with this email address already exists',
      });
    }

    // Create user
    const user = await User.create({
      fullName: fullName.trim(),
      jobTitle: jobTitle.trim(),
      email: cleanEmail,
      password,
      role: cleanRole,
      city: String(city || '').trim(),
      country: String(country || '').trim(),
      companyName: String(companyName || '').trim(),
      licenseNumber: String(licenseNumber || '').trim(),
    });

    const token = generateToken(user._id, user.role);

    return res.status(201).json({
      success: true,
      message: 'User registered successfully',
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'An account with this email address already exists',
      });
    }
    next(error);
  }
};

/**
 * @desc    Authenticate user & get token (or prompt for 2FA if enabled)
 * @route   POST /api/auth/login
 * @access  Public
 */
export const login = async (req, res, next) => {
  try {
    const { email, password, role, portal } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({
        message: 'Please provide both email and password',
      });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Query user and explicitly include password field for comparison
    const user = await User.findOne({ email: cleanEmail }).select('+password');

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        message: 'Invalid email or password',
      });
    }

    if (user.accessRevoked) {
      return res.status(403).json({
        message: 'Access to this account has been revoked. Please contact your organization administrator.',
      });
    }

    // Check role/portal match if provided by the client
    const requestedPortalOrRole = (role || portal || '').toLowerCase().trim();
    if (requestedPortalOrRole) {
      let expectedRole = requestedPortalOrRole;
      if (requestedPortalOrRole.includes('operator')) {
        expectedRole = 'operator';
      } else if (requestedPortalOrRole.includes('vendor')) {
        expectedRole = 'vendor';
      }

      if (user.role !== expectedRole) {
        return res.status(403).json({
          message: `This account is not registered as ${expectedRole}. Please select the correct portal.`,
        });
      }
    }

    return sendLoginResponse(res, user);
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Sign in an existing account with a Google ID token
 * @route   POST /api/auth/google
 * @access  Public
 * Sign-in only: never creates accounts and never takes the role from the client.
 */
let googleClient = null;

export const googleLogin = async (req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return res.status(503).json({ message: 'Google sign-in is not configured.' });
    }

    const { credential, portal } = req.body;
    if (typeof credential !== 'string' || !credential) {
      return res.status(400).json({ message: 'Google credential token is required' });
    }

    googleClient = googleClient || new OAuth2Client(clientId);

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      return res.status(401).json({ message: 'Invalid or expired Google token' });
    }

    if (!payload?.email || payload.email_verified !== true) {
      return res.status(401).json({ message: 'Your Google account email is not verified.' });
    }

    const user = await User.findOne({ email: payload.email.toLowerCase().trim() });
    if (!user) {
      return res.status(404).json({
        message: 'No account found for this Google email. Please register first.',
      });
    }

    if (user.accessRevoked) {
      return res.status(403).json({
        message: 'Access to this account has been revoked. Please contact your organization administrator.',
      });
    }

    const requestedPortal = String(portal || '').toLowerCase();
    const expectedRole = requestedPortal.includes('operator')
      ? 'operator'
      : requestedPortal.includes('vendor')
      ? 'vendor'
      : '';
    if (expectedRole && user.role !== expectedRole) {
      return res.status(403).json({
        message: `This account is not registered as ${expectedRole}. Please select the correct portal.`,
      });
    }

    return sendLoginResponse(res, user);
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify 2FA during login to issue full JWT token
 * @route   POST /api/auth/2fa/login-verify
 * @access  Public
 */
export const loginVerify2FA = async (req, res, next) => {
  try {
    const { pendingToken, code } = req.body;

    if (!pendingToken || !code) {
      return res.status(400).json({
        success: false,
        message: 'Both pendingToken and 6-digit verification code are required',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(pendingToken, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: '2FA session expired or invalid. Please log in again.',
      });
    }

    if (decoded.type !== '2fa_pending') {
      return res.status(401).json({
        success: false,
        message: 'Invalid authentication token type',
      });
    }

    const user = await User.findById(decoded.id).select('+twoFactorSecret');
    if (!user || user.accessRevoked || !user.twoFactorEnabled || !user.twoFactorSecret) {
      return res.status(401).json({
        success: false,
        message: '2FA authentication failed or is not active for this account',
      });
    }

    const plainSecret = decrypt(user.twoFactorSecret);
    const result = verifySync({ token: String(code).trim(), secret: plainSecret });

    if (!result || !result.valid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid 2FA verification code. Please check your authenticator app and try again.',
      });
    }

    const token = generateToken(user._id, user.role);

    return res.status(200).json({
      success: true,
      message: 'Two-factor authentication successful. Login complete.',
      token,
      user: user.toSafeObject(),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Change user password (requires current password verification)
 * @route   POST /api/auth/change-password
 * @access  Private (Authenticated)
 */
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmNewPassword, confirmPassword } = req.body;
    const targetConfirm = confirmNewPassword || confirmPassword;

    if (!currentPassword || !newPassword || !targetConfirm) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required: currentPassword, newPassword, confirmNewPassword',
      });
    }

    if (newPassword !== targetConfirm) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirm password do not match',
      });
    }

    if (!validatePasswordStrength(newPassword)) {
      return res.status(400).json({
        success: false,
        message:
          'Password must be at least 8 characters long and contain at least one uppercase letter, one number, and one symbol',
      });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found',
      });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    user.password = newPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------
// Password reset by emailed one-time code
// ---------------------------------------------------------------------------
const OTP_TTL_MS = OTP_VALID_MINUTES * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_SELECT = '+resetPasswordOtp +resetPasswordOtpExpires +resetPasswordOtpSentAt +resetPasswordOtpAttempts';
const GENERIC_OTP_SENT = 'If an account exists for that email, a verification code has been sent.';
const INVALID_OTP = 'Invalid or expired verification code';

const hashOtp = (userId, otp) => crypto.createHash('sha256').update(`${userId}:${otp}`).digest('hex');

const clearOtp = (user) => {
  user.resetPasswordOtp = null;
  user.resetPasswordOtpExpires = null;
  user.resetPasswordOtpSentAt = null;
  user.resetPasswordOtpAttempts = 0;
};

/**
 * Look the user up and check the submitted code. A wrong code counts as an attempt;
 * after OTP_MAX_ATTEMPTS the code is discarded and a new one must be requested.
 * Returns the user when the code is valid, otherwise null.
 */
const checkResetOtp = async (email, otp) => {
  const cleanEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
  if (!cleanEmail || !/^\d{6}$/.test(String(otp || ''))) return null;

  const user = await User.findOne({ email: cleanEmail }).select(OTP_SELECT);
  if (!user?.resetPasswordOtp || !user.resetPasswordOtpExpires || user.resetPasswordOtpExpires < Date.now()) {
    return null;
  }

  const expected = Buffer.from(user.resetPasswordOtp, 'hex');
  const actual = Buffer.from(hashOtp(user._id, String(otp)), 'hex');
  if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
    return user;
  }

  user.resetPasswordOtpAttempts = (user.resetPasswordOtpAttempts || 0) + 1;
  if (user.resetPasswordOtpAttempts >= OTP_MAX_ATTEMPTS) clearOtp(user);
  await user.save();
  return null;
};

/**
 * @desc    Email a 6-digit password reset code. Always answers the same way so it cannot be used to find out which emails are registered.
 * @route   POST /api/auth/forgot-password
 * @access  Public
 */
export const forgotPassword = async (req, res, next) => {
  try {
    const cleanEmail = typeof req.body.email === 'string' ? req.body.email.toLowerCase().trim() : '';
    if (!cleanEmail) {
      return res.status(400).json({ success: false, message: 'Please provide your email address' });
    }

    const user = await User.findOne({ email: cleanEmail }).select(OTP_SELECT);
    const onCooldown =
      user?.resetPasswordOtpSentAt && Date.now() - user.resetPasswordOtpSentAt.getTime() < OTP_RESEND_COOLDOWN_MS;

    if (user && !user.accessRevoked && !onCooldown) {
      const otp = crypto.randomInt(100000, 1000000).toString();
      user.resetPasswordOtp = hashOtp(user._id, otp);
      user.resetPasswordOtpExpires = new Date(Date.now() + OTP_TTL_MS);
      user.resetPasswordOtpSentAt = new Date();
      user.resetPasswordOtpAttempts = 0;
      await user.save();

      try {
        await sendOtpEmail(user.email, otp);
      } catch (mailError) {
        console.error('Password reset email failed:', mailError.message);
        clearOtp(user);
        await user.save();
      }
    }

    return res.status(200).json({ success: true, message: GENERIC_OTP_SENT });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Check a reset code without consuming it (the final reset step checks it again)
 * @route   POST /api/auth/verify-otp
 * @access  Public
 */
export const verifyResetOtp = async (req, res, next) => {
  try {
    const user = await checkResetOtp(req.body.email, req.body.otp);
    if (!user) {
      return res.status(400).json({ success: false, message: INVALID_OTP });
    }
    return res.status(200).json({ success: true, message: 'OTP verified' });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Set a new password using a valid reset code
 * @route   POST /api/auth/reset-password
 * @access  Public
 */
export const resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword, confirmPassword } = req.body;

    if (!newPassword || newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: 'New password and confirm password do not match' });
    }
    if (!validatePasswordStrength(newPassword)) {
      return res.status(400).json({
        success: false,
        message:
          'Password must be at least 8 characters long and contain at least one uppercase letter, one number, and one symbol',
      });
    }

    const user = await checkResetOtp(email, otp);
    if (!user) {
      return res.status(400).json({ success: false, message: INVALID_OTP });
    }

    user.password = newPassword; // hashed by the model's pre-save hook
    clearOtp(user);
    await user.save();

    return res.status(200).json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Initialize TOTP 2FA setup (returns QR code & secret, sets pending temp secret)
 * @route   POST /api/auth/2fa/setup
 * @access  Private (Authenticated)
 */
export const setup2FA = async (req, res, next) => {
  try {
    const secret = generateSecret();
    const otpauthUrl = generateURI({
      secret,
      label: req.user.email,
      issuer: 'LeadTrack Marketplace',
    });

    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

    const user = await User.findById(req.user._id).select('+twoFactorTempSecret');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found',
      });
    }

    // Encrypt temporary secret before persisting
    user.twoFactorTempSecret = encrypt(secret);
    await user.save();

    return res.status(200).json({
      success: true,
      message: '2FA setup initiated. Scan the QR code or enter the secret in your authenticator app.',
      secret,
      manualSecret: secret,
      otpauthUrl,
      qrCode: qrCodeDataUrl,
      qrCodeDataUrl,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify and activate pending 2FA secret
 * @route   POST /api/auth/2fa/verify
 * @access  Private (Authenticated)
 */
export const verify2FA = async (req, res, next) => {
  try {
    const { code } = req.body;

    if (!code || !String(code).trim()) {
      return res.status(400).json({
        success: false,
        message: '6-digit verification code is required',
      });
    }

    const user = await User.findById(req.user._id).select('+twoFactorTempSecret +twoFactorSecret');
    if (!user || !user.twoFactorTempSecret) {
      return res.status(400).json({
        success: false,
        message: 'No pending 2FA setup found. Please initiate 2FA setup first.',
      });
    }

    const plainSecret = decrypt(user.twoFactorTempSecret);
    const result = verifySync({ token: String(code).trim(), secret: plainSecret });

    if (!result || !result.valid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid 2FA verification code. Please check your authenticator app and try again.',
      });
    }

    user.twoFactorSecret = user.twoFactorTempSecret;
    user.twoFactorTempSecret = '';
    user.twoFactorEnabled = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Two-factor authentication enabled successfully',
      twoFactorEnabled: true,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Disable 2FA (requires current password AND valid 2FA code)
 * @route   POST /api/auth/2fa/disable
 * @access  Private (Authenticated)
 */
export const disable2FA = async (req, res, next) => {
  try {
    const { password, code } = req.body;

    if (!password || !code) {
      return res.status(400).json({
        success: false,
        message: 'Both current password and a valid 2FA code are required to disable 2FA',
      });
    }

    const user = await User.findById(req.user._id).select('+password +twoFactorSecret');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User account not found',
      });
    }

    if (!user.twoFactorEnabled) {
      return res.status(400).json({
        success: false,
        message: 'Two-factor authentication is not currently enabled',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    const plainSecret = decrypt(user.twoFactorSecret);
    const result = verifySync({ token: String(code).trim(), secret: plainSecret });

    if (!result || !result.valid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid 2FA verification code',
      });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = '';
    user.twoFactorTempSecret = '';
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Two-factor authentication disabled successfully',
      twoFactorEnabled: false,
    });
  } catch (error) {
    next(error);
  }
};

const AVATAR_FOLDER = 'avatars';
const AVATAR_STORAGE_ENV = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_BUCKET_NAME'];

const isValidTimeZone = (value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/**
 * @desc    Update the logged-in user's own basic profile (name, designation, phone, time zone)
 * @route   PUT /api/auth/profile
 * @access  Private
 */
export const updateProfile = async (req, res, next) => {
  try {
    const { fullName, jobTitle, phoneNumber, timezone } = req.body || {};
    const errors = {};
    const user = req.user;

    if (fullName !== undefined) {
      const v = String(fullName).trim();
      if (!isValidName(v)) errors.fullName = NAME_ERROR;
      else user.fullName = v;
    }
    if (jobTitle !== undefined) {
      const v = String(jobTitle).trim();
      if (!v || v.length > 100) errors.jobTitle = 'Designation is required (100 characters max)';
      else user.jobTitle = v;
    }
    if (phoneNumber !== undefined) {
      const v = String(phoneNumber).trim();
      if (v && !/^[+()\d\s-]{6,20}$/.test(v)) errors.phoneNumber = 'Enter a valid phone number';
      else user.phoneNumber = v;
    }
    if (timezone !== undefined) {
      const v = String(timezone).trim();
      if (v && !isValidTimeZone(v)) errors.timezone = 'Unknown time zone';
      else user.timezone = v;
    }

    if (Object.keys(errors).length) {
      return res.status(400).json({ success: false, message: Object.values(errors)[0], errors });
    }

    await user.save();
    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: user.toSafeObject(),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Upload / replace the logged-in user's profile picture (multipart field "avatar")
 * @route   POST /api/auth/profile/avatar
 * @access  Private
 */
export const uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Choose an image to upload' });
    }
    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      return res.status(400).json({ success: false, message: 'Unsupported or corrupted image. Use JPG, PNG or WEBP.' });
    }
    if (!AVATAR_STORAGE_ENV.every((key) => process.env[key]?.trim())) {
      return res.status(503).json({ success: false, message: 'Image storage is not configured on the server.' });
    }

    let uploaded;
    try {
      uploaded = await uploadBufferToS3({
        buffer: req.file.buffer,
        fileName: `avatar.${detected.ext}`,
        fileType: detected.mime,
        folder: AVATAR_FOLDER,
      });
    } catch (uploadError) {
      console.error('[avatar] upload failed:', uploadError.message);
      return res.status(502).json({ success: false, message: 'Could not upload the picture. Please try again.' });
    }

    const previousUrl = req.user.avatarUrl;
    req.user.avatarUrl = uploaded.fileUrl;
    await req.user.save();

    // Best-effort cleanup of the replaced picture (only objects this endpoint created)
    if (previousUrl) {
      try {
        const oldKey = decodeURIComponent(new URL(previousUrl).pathname.slice(1));
        if (oldKey.startsWith(`${AVATAR_FOLDER}/`)) await deleteObjectFromS3({ key: oldKey });
      } catch {
        /* ignore: the new picture is already saved */
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Profile picture updated',
      user: req.user.toSafeObject(),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get current authenticated user profile
 * @route   GET /api/auth/me
 * @access  Private
 */
export const getMe = async (req, res, next) => {
  try {
    return res.status(200).json({
      success: true,
      user: req.user.toSafeObject ? req.user.toSafeObject() : req.user,
    });
  } catch (error) {
    next(error);
  }
};
