import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Creates and returns a configured AWS S3 client instance.
 * Validates that required AWS environment variables are set.
 */
export const getS3Client = () => {
  const region = process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error('AWS credentials (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) are missing in environment variables');
  }

  if (!region || !region.trim()) {
    throw new Error('AWS Region is not configured. Please set AWS_REGION in .env before generating presigned S3 URLs.');
  }

  return new S3Client({
    region: region.trim(),
    credentials: {
      accessKeyId: accessKeyId.trim(),
      secretAccessKey: secretAccessKey.trim(),
    },
  });
};

/**
 * Generates a presigned PUT URL for uploading a file to AWS S3.
 * 
 * @param {Object} options
 * @param {string} options.fileName - Original file name
 * @param {string} options.fileType - MIME type of the file (e.g., 'application/pdf')
 * @param {string} [options.folder='certifications'] - S3 subfolder/prefix
 * @param {number} [options.expiresIn=300] - Expiration time in seconds (default 5 minutes)
 * @returns {Promise<{ presignedUrl: string, fileUrl: string, key: string, bucket: string }>}
 */
export const generatePresignedUploadUrl = async ({
  fileName,
  fileType,
  folder = 'certifications',
  expiresIn = 300,
}) => {
  const bucketName = process.env.AWS_BUCKET_NAME || 'scrap-market-place';
  const region = process.env.AWS_REGION?.trim();

  const s3Client = getS3Client();

  // Clean filename and attach timestamp + random suffix to prevent collisions
  const cleanName = (fileName || 'document.pdf')
    .replace(/[^a-zA-Z0-9.-]/g, '_')
    .toLowerCase();
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const key = `${folder}/${timestamp}-${randomSuffix}-${cleanName}`;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: fileType,
  });

  const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn });

  // Standard S3 public/resource URL format
  const fileUrl =
    region === 'us-east-1'
      ? `https://${bucketName}.s3.amazonaws.com/${key}`
      : `https://${bucketName}.s3.${region}.amazonaws.com/${key}`;

  return {
    presignedUrl,
    fileUrl,
    key,
    bucket: bucketName,
  };
};
