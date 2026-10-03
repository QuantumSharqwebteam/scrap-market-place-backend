import express from 'express';
import {
  getVendorOverview,
  getOrderApprovals,
  respondToOrderApproval,
  getVendorOrderStats,
  getVendorOrderDetail,
  getVendorOrderRequests,
  acceptVendorOrderRequest,
  rejectVendorOrderRequest,
  getVendorMarketplaceInsights,
  getVendorSalesHistory,
  getVendorOrderDocument,
} from '../controllers/vendorPortalController.js';
import {
  getVendorSettings,
  updateVendorProfile,
  uploadFacilityImages,
  getVendorCertifications,
  addVendorCertification,
  updateOperationalPreferences,
  updateNotificationPreferences,
  updateAccountDetails,
} from '../controllers/vendorSettingsController.js';
import {
  getListingOptions,
  getVendorLocations,
  getListingTemplates,
  getMaterialTemplates,
  getActiveDraft,
  saveDraft,
  discardDraft,
  publishListing,
} from '../controllers/vendorListingController.js';
import {
  uploadFacilityImagesMiddleware,
  uploadCertificationMiddleware,
} from '../middleware/uploadMiddleware.js';
import { protect, requirePermission, authorize } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';

const router = express.Router();

router.use(protect);

// Vendor Listings & Draft Management Endpoints (Vendor Scoped)
router.get('/listings/options', authorize('vendor'), getListingOptions);
router.get('/listings/locations', authorize('vendor'), getVendorLocations);
router.get('/listings/templates', authorize('vendor'), getListingTemplates);
router.get('/listings/material-templates', authorize('vendor'), getMaterialTemplates);
router.get('/listings/draft', authorize('vendor'), getActiveDraft);
router.post('/listings/draft', authorize('vendor'), saveDraft);
router.delete('/listings/draft/:id', authorize('vendor'), discardDraft);
router.post('/listings/publish', authorize('vendor'), publishListing);

// Vendor Overview & Approvals
router.get('/overview', requirePermission(PERMISSIONS.ORDERS_READ), getVendorOverview);
router.get('/order-approvals', requirePermission(PERMISSIONS.ORDERS_READ), getOrderApprovals);
router.post('/order-approvals/:id/respond', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), respondToOrderApproval);

// Order Requests Ledger Endpoints
router.get('/orders/stats', requirePermission(PERMISSIONS.ORDERS_READ), getVendorOrderStats);
router.get('/orders/:id/detail', requirePermission(PERMISSIONS.ORDERS_READ), getVendorOrderDetail);
router.get('/orders', requirePermission(PERMISSIONS.ORDERS_READ), getVendorOrderRequests);
router.post('/orders/:id/accept', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), acceptVendorOrderRequest);
router.post('/orders/:id/reject', requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), rejectVendorOrderRequest);
router.get('/insights', requirePermission(PERMISSIONS.ORDERS_READ), getVendorMarketplaceInsights);

// Sales History & Order Document Endpoints (Vendor Scoped)
router.get('/sales-history', authorize('vendor'), getVendorSalesHistory);
router.get('/orders/:id/document', authorize('vendor'), getVendorOrderDocument);

// Vendor Settings & Certifications Endpoints
router.get('/settings', authorize('vendor'), getVendorSettings);
router.put('/settings/profile', authorize('vendor'), updateVendorProfile);
router.post('/settings/facility-images', authorize('vendor'), uploadFacilityImagesMiddleware, uploadFacilityImages);
router.get('/certifications', authorize('vendor'), getVendorCertifications);
router.post('/certifications', authorize('vendor'), uploadCertificationMiddleware, addVendorCertification);
router.put('/settings/operational-preferences', authorize('vendor'), updateOperationalPreferences);
router.put('/settings/notifications', authorize('vendor'), updateNotificationPreferences);
router.put('/settings/account', authorize('vendor'), updateAccountDetails);

export default router;
