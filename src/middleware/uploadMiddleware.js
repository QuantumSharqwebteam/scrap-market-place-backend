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

// Lot (listing) photos: JPEG / PNG / WEBP only. SVG is excluded because it can carry scripts
// and these files are served publicly.
export const LOT_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_LOT_PHOTO_SIZE = MAX_IMAGE_SIZE;
export const MAX_LOT_PHOTOS_PER_UPLOAD = 6;
const LOT_PHOTO_EXTS = /\.(jpg|jpeg|png|webp)$/i;

const lotPhotosUpload = multer({
  storage,
  limits: {
    fileSize: MAX_LOT_PHOTO_SIZE,
    files: MAX_LOT_PHOTOS_PER_UPLOAD,
  },
  fileFilter: (req, file, cb) => {
    const isValidMime = LOT_PHOTO_TYPES.includes(file.mimetype.toLowerCase());
    const isValidExt = LOT_PHOTO_EXTS.test(file.originalname.toLowerCase());

    if (!isValidMime || !isValidExt) {
      const err = new Error('Unsupported file format. Only JPG, PNG and WEBP images are allowed.');
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

// Profile picture: one JPEG / PNG / WEBP, 2MB max (SVG excluded, it can carry scripts)
export const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

const avatarUpload = multer({
  storage,
  limits: { fileSize: MAX_AVATAR_SIZE, files: 1 },
  fileFilter: (req, file, cb) => {
    const isValidMime = LOT_PHOTO_TYPES.includes(file.mimetype.toLowerCase());
    const isValidExt = LOT_PHOTO_EXTS.test(file.originalname.toLowerCase());
    if (!isValidMime || !isValidExt) {
      const err = new Error('Unsupported file format. Only JPG, PNG and WEBP images are allowed.');
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Middleware for a single profile picture (multipart field "avatar") with error formatting
 */
export const uploadAvatarMiddleware = (req, res, next) => {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: `Profile picture must be ${MAX_AVATAR_SIZE / (1024 * 1024)} MB or smaller.`,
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
 * Middleware for lot photo uploads (multipart field "photos") with error formatting
 */
export const uploadLotPhotosMiddleware = (req, res, next) => {
  const uploadHandler = lotPhotosUpload.array('photos', MAX_LOT_PHOTOS_PER_UPLOAD);

  uploadHandler(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: `File size too large. Each photo must be ${MAX_LOT_PHOTO_SIZE / (1024 * 1024)} MB or smaller.`,
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          message: `You can upload up to ${MAX_LOT_PHOTOS_PER_UPLOAD} photos at a time.`,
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

// Documents shared inside a conversation: PDF / JPG / PNG
export const CONVERSATION_DOC_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_CONVERSATION_DOC_SIZE = 10 * 1024 * 1024;
const CONVERSATION_DOC_EXTS = /\.(pdf|jpg|jpeg|png)$/i;

const conversationDocUpload = multer({
  storage,
  limits: { fileSize: MAX_CONVERSATION_DOC_SIZE, files: 1 },
  fileFilter: (req, file, cb) => {
    const isValidMime = CONVERSATION_DOC_TYPES.includes(file.mimetype.toLowerCase());
    const isValidExt = CONVERSATION_DOC_EXTS.test(file.originalname.toLowerCase());
    if (!isValidMime || !isValidExt) {
      const err = new Error('Unsupported file format. Only PDF, JPG and PNG files are allowed.');
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

/**
 * Middleware for a single shared document (multipart field "document") with error formatting
 */
export const uploadConversationDocumentMiddleware = (req, res, next) => {
  conversationDocUpload.single('document')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: `File size too large. Documents must be ${MAX_CONVERSATION_DOC_SIZE / (1024 * 1024)} MB or smaller.`,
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
