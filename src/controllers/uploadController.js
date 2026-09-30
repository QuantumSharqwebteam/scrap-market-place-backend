import { generatePresignedUploadUrl } from '../services/s3Service.js';

// Allowed MIME types and extensions
const ALLOWED_PDF_MIME_TYPES = ['application/pdf'];
const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB in bytes
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB in bytes

/**
 * @desc    Generate a presigned S3 upload URL for PDF certifications, approval policies, or brand logos
 * @route   POST /api/uploads/presign
 * @access  Private (Authenticated users)
 */
export const getPresignedUploadUrl = async (req, res, next) => {
  try {
    const { fileName, fileType, fileSize, folder = 'certifications' } = req.body;

    // Validate filename
    if (!fileName || typeof fileName !== 'string' || !fileName.trim()) {
      return res.status(400).json({
        success: false,
        message: 'A valid file name is required',
      });
    }

    // Validate file type
    if (!fileType || typeof fileType !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'File type is required',
      });
    }

    const cleanFileType = fileType.trim().toLowerCase();
    const cleanFileName = fileName.trim().toLowerCase();
    const isLogoFolder = folder === 'logos' || folder === 'brand-logos';

    if (isLogoFolder) {
      const isImgType = ALLOWED_IMAGE_MIME_TYPES.includes(cleanFileType);
      const isImgExt = /\.(png|jpg|jpeg|webp|svg)$/i.test(cleanFileName);

      if (!isImgType || !isImgExt) {
        return res.status(400).json({
          success: false,
          message: 'Invalid image format. Supported formats: PNG, JPG, JPEG, WEBP, SVG',
        });
      }

      if (fileSize !== undefined && fileSize !== null) {
        const numSize = Number(fileSize);
        if (isNaN(numSize) || numSize <= 0) {
          return res.status(400).json({
            success: false,
            message: 'File size must be a valid positive number',
          });
        }
        if (numSize > MAX_IMAGE_SIZE_BYTES) {
          return res.status(400).json({
            success: false,
            message: 'Logo image exceeds the maximum allowed size of 5 MB',
          });
        }
      }
    } else {
      // Default: PDF uploads (certifications, approval policies, manifests)
      const isPdfType = ALLOWED_PDF_MIME_TYPES.includes(cleanFileType);
      const isPdfExt = cleanFileName.endsWith('.pdf');

      if (!isPdfType || !isPdfExt) {
        return res.status(400).json({
          success: false,
          message: 'Invalid file format. Only PDF documents (.pdf) are permitted for certification uploads',
        });
      }

      // Validate file size limit (10MB max)
      if (fileSize !== undefined && fileSize !== null) {
        const numSize = Number(fileSize);
        if (isNaN(numSize) || numSize <= 0) {
          return res.status(400).json({
            success: false,
            message: 'File size must be a valid positive number',
          });
        }

        if (numSize > MAX_PDF_SIZE_BYTES) {
          return res.status(400).json({
            success: false,
            message: 'File exceeds the maximum allowed size of 10 MB',
          });
        }
      }
    }

    // Check if AWS_REGION is set in environment
    if (!process.env.AWS_REGION || !process.env.AWS_REGION.trim()) {
      return res.status(500).json({
        success: false,
        message: 'AWS S3 Region is not configured on the server. Please configure AWS_REGION in .env.',
      });
    }

    // Generate presigned URL
    const uploadDetails = await generatePresignedUploadUrl({
      fileName: fileName.trim(),
      fileType: cleanFileType,
      folder: isLogoFolder ? 'brand-logos' : folder,
      expiresIn: 300, // 5 minutes
    });

    return res.status(200).json({
      success: true,
      message: 'Presigned upload URL generated successfully',
      ...uploadDetails,
    });
  } catch (error) {
    // Handle missing AWS credentials or region gracefully
    if (error.message && error.message.includes('AWS')) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};
