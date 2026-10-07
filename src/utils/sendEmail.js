import nodemailer from 'nodemailer';

export const OTP_VALID_MINUTES = 10;

/**
 * Fail loudly when the Gmail credentials are missing (no silent fallbacks).
 */
export const assertEmailConfig = () => {
  if (!process.env.EMAIL_USER?.trim() || !process.env.EMAIL_PASS?.trim()) {
    throw new Error('EMAIL_USER and EMAIL_PASS must be set in the backend .env to send password reset emails');
  }
};

let transporter;
const getTransporter = () => {
  assertEmailConfig();
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    });
  }
  return transporter;
};

/**
 * Email a 6-digit password reset code. `otp` is digits only (generated server-side).
 */
export const sendOtpEmail = async (email, otp) =>
  getTransporter().sendMail({
    from: `"LeadTrack Marketplace" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: 'Your 6-Digit Password Reset OTP - LeadTrack',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h2 style="color: #065f46; margin-bottom: 4px;">Password Reset Verification</h2>
          <p style="color: #64748b; font-size: 14px;">Use the verification code below to reset your portal password.</p>
        </div>
        <div style="text-align: center; margin: 24px 0;">
          <div style="display: inline-block; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #047857; padding: 14px 28px; background: #ecfdf5; border: 1px dashed #10b981; border-radius: 10px;">
            ${otp}
          </div>
        </div>
        <p style="color: #64748b; font-size: 13px; text-align: center; line-height: 1.5;">
          This code is valid for <strong>${OTP_VALID_MINUTES} minutes</strong>. If you did not request a password reset, you can safely ignore this email.
        </p>
        <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 24px 0;" />
        <p style="color: #94a3b8; font-size: 11px; text-align: center;">
          LeadTrack Industrial Marketplace • Secure Authentication System
        </p>
      </div>
    `,
  });
