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
import { protect, requirePermission, authorize, requireModule } from '../middleware/authMiddleware.js';
import { PERMISSIONS } from '../config/permissions.js';
import { MODULES } from '../config/modules.js';

const router = express.Router();

router.use(protect);

// Vendor Listings & Draft Management Endpoints (Vendor Scoped)
router.get('/listings/options', requireModule(MODULES.MARKETPLACE), authorize('vendor'), getListingOptions);
router.get('/listings/locations', requireModule(MODULES.MARKETPLACE), authorize('vendor'), getVendorLocations);
router.get('/listings/templates', requireModule(MODULES.MARKETPLACE), authorize('vendor'), getListingTemplates);
router.get('/listings/material-templates', requireModule(MODULES.MARKETPLACE), authorize('vendor'), getMaterialTemplates);
router.get('/listings/draft', requireModule(MODULES.MARKETPLACE), authorize('vendor'), getActiveDraft);
router.post('/listings/draft', requireModule(MODULES.MARKETPLACE), authorize('vendor'), saveDraft);
router.delete('/listings/draft/:id', requireModule(MODULES.MARKETPLACE), authorize('vendor'), discardDraft);
router.post('/listings/publish', requireModule(MODULES.MARKETPLACE), authorize('vendor'), publishListing);

// Vendor Overview & Approvals
router.get('/overview', requireModule(MODULES.DASHBOARD), requirePermission(PERMISSIONS.ORDERS_READ), getVendorOverview);
router.get('/order-approvals', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_READ), getOrderApprovals);
router.post('/order-approvals/:id/respond', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), respondToOrderApproval);

// Order Requests Ledger Endpoints
router.get('/orders/stats', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_READ), getVendorOrderStats);
router.get('/orders/:id/detail', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_READ), getVendorOrderDetail);
router.get('/orders', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_READ), getVendorOrderRequests);
router.post('/orders/:id/accept', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), acceptVendorOrderRequest);
router.post('/orders/:id/reject', requireModule(MODULES.ORDER_APPROVAL), requirePermission(PERMISSIONS.ORDERS_UPDATE_STATUS), rejectVendorOrderRequest);
router.get('/insights', requireModule(MODULES.DASHBOARD), requirePermission(PERMISSIONS.ORDERS_READ), getVendorMarketplaceInsights);

// Sales History & Order Document Endpoints (Vendor Scoped)
router.get('/sales-history', requireModule(MODULES.SALES_HISTORY), authorize('vendor'), getVendorSalesHistory);
router.get('/orders/:id/document', requireModule(MODULES.SALES_HISTORY, MODULES.ORDER_APPROVAL), authorize('vendor'), getVendorOrderDocument);

// Vendor Settings & Certifications Endpoints
router.get('/settings', requireModule(MODULES.SETTINGS), authorize('vendor'), getVendorSettings);
router.put('/settings/profile', requireModule(MODULES.SETTINGS), authorize('vendor'), updateVendorProfile);
router.post('/settings/facility-images', requireModule(MODULES.SETTINGS), authorize('vendor'), uploadFacilityImagesMiddleware, uploadFacilityImages);
router.get('/certifications', requireModule(MODULES.SETTINGS), authorize('vendor'), getVendorCertifications);
router.post('/certifications', requireModule(MODULES.SETTINGS), authorize('vendor'), uploadCertificationMiddleware, addVendorCertification);
router.put('/settings/operational-preferences', requireModule(MODULES.SETTINGS), authorize('vendor'), updateOperationalPreferences);
router.put('/settings/notifications', requireModule(MODULES.SETTINGS), authorize('vendor'), updateNotificationPreferences);
router.put('/settings/account', requireModule(MODULES.SETTINGS), authorize('vendor'), updateAccountDetails);

export default router;
