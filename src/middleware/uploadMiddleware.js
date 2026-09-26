import multer from 'multer';

// Storage configuration - memory storage for direct S3 buffer piping
const storage = multer.memoryStorage();

// Allowed image types
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp', 'image/svg+xml'];
const ALLOWED_IMAGE_EXTS = /\.(jpg|jpeg|png|webp|svg)$/i;

// Allowed certification document types (PDF and image certificates)
const ALLOWED_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
const ALLOWED_DOC_EXTS = /\.(pdf|jpg|jpeg|png)$/i;

// 5MB limit for images
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
// 10MB limit for certification documents
const MAX_DOC_SIZE = 10 * 1024 * 1024;

/**
 * Facility Images Multer Instance (Max 3 files, 5MB each)
 */
const facilityImagesUpload = multer({
  storage,
  limits: {
    fileSize: MAX_IMAGE_SIZE,
    files: 3,
  },
  fileFilter: (req, file, cb) => {
    const isValidMime = ALLOWED_IMAGE_TYPES.includes(file.mimetype.toLowerCase());
    const isValidExt = ALLOWED_IMAGE_EXTS.test(file.originalname.toLowerCase());

    if (!isValidMime || !isValidExt) {
      const err = new Error('Invalid image file format. Only JPG, PNG, WEBP, and SVG formats are permitted.');
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Certification Document Multer Instance (Single file, 10MB)
 */
const certificationDocUpload = multer({
  storage,
  limits: {
    fileSize: MAX_DOC_SIZE,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const isValidMime = ALLOWED_DOC_TYPES.includes(file.mimetype.toLowerCase());
    const isValidExt = ALLOWED_DOC_EXTS.test(file.originalname.toLowerCase());

    if (!isValidMime || !isValidExt) {
      const err = new Error('Invalid document format. Only PDF and JPG/PNG documents are permitted.');
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Middleware for facility image uploads with error formatting
 */
export const uploadFacilityImagesMiddleware = (req, res, next) => {
  const uploadHandler = facilityImagesUpload.any();

  uploadHandler(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Image exceeds maximum allowed size of 5 MB per file.',
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          message: 'Cannot upload more than 3 facility images at once.',
        });
      }
      return res.status(err.status || 400).json({
        success: false,
        message: err.message || 'File upload error',
      });
    }
    next();
  });
};

/**
 * Middleware for certification document uploads with error formatting
 */
export const uploadCertificationMiddleware = (req, res, next) => {
  const uploadHandler = certificationDocUpload.any();

  uploadHandler(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Certification document exceeds maximum allowed size of 10 MB.',
        });
      }
      return res.status(err.status || 400).json({
        success: false,
        message: err.message || 'File upload error',
      });
    }
    next();
  });
};
