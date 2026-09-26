/**
 * Centralized Role-Based Access Control (RBAC) Configuration
 * 
 * Defines all system roles, granular permissions, and role-to-permission mappings.
 * To add new roles (e.g., Admin, Auditor) or permissions in the future,
 * update this single source of truth without modifying route guards or controller logic.
 */

export const ROLES = {
  OPERATOR: 'operator',
  VENDOR: 'vendor',
  ADMIN: 'admin',
};

export const PERMISSIONS = {
  // Vendor Management Permissions (Operator only)
  VENDORS_READ: 'vendors:read',
  VENDORS_CREATE: 'vendors:create',
  VENDORS_UPDATE: 'vendors:update',
  VENDORS_DELETE: 'vendors:delete',

  // Order & Procurement Permissions
  ORDERS_READ: 'orders:read',
  ORDERS_CREATE: 'orders:create',
  ORDERS_UPDATE_STATUS: 'orders:update_status',
  ORDERS_UPLOAD_DOC: 'orders:upload_doc',
  ORDERS_EXPORT: 'orders:export',

  // Marketplace & Inventory Lots Permissions
  LOTS_READ: 'lots:read',
  LOTS_PLACE_OFFER: 'lots:place_offer',
  LOTS_CREATE: 'lots:create',
  LOTS_UPDATE: 'lots:update',
  LOTS_DELETE: 'lots:delete',

  // Messaging & Bidding Negotiations
  MESSAGES_READ: 'messages:read',
  MESSAGES_SEND: 'messages:send',
  BIDS_CREATE: 'bids:create',
  BIDS_ACCEPT: 'bids:accept',
  BIDS_DECLINE: 'bids:decline',

  // Operator Organization Settings & Security
  SETTINGS_READ: 'settings:read',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_2FA_MANAGE: 'settings:2fa_manage',
  SETTINGS_ERP_MANAGE: 'settings:erp_manage',
  SETTINGS_WHITELIST_MANAGE: 'settings:whitelist_manage',
};

/**
 * Role to Granular Permission Mappings
 */
export const ROLE_PERMISSIONS = {
  [ROLES.OPERATOR]: [
    // Full Operator Capabilities
    PERMISSIONS.VENDORS_READ,
    PERMISSIONS.VENDORS_CREATE,
    PERMISSIONS.VENDORS_UPDATE,
    PERMISSIONS.VENDORS_DELETE,

    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_UPDATE_STATUS,
    PERMISSIONS.ORDERS_UPLOAD_DOC,
    PERMISSIONS.ORDERS_EXPORT,

    PERMISSIONS.LOTS_READ,
    PERMISSIONS.LOTS_PLACE_OFFER,

    PERMISSIONS.MESSAGES_READ,
    PERMISSIONS.MESSAGES_SEND,
    PERMISSIONS.BIDS_CREATE,

    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_UPDATE,
    PERMISSIONS.SETTINGS_2FA_MANAGE,
    PERMISSIONS.SETTINGS_ERP_MANAGE,
    PERMISSIONS.SETTINGS_WHITELIST_MANAGE,
  ],

  [ROLES.VENDOR]: [
    // Vendor Role Placeholder & Granular Scoped Capabilities
    PERMISSIONS.ORDERS_READ,
    PERMISSIONS.ORDERS_UPDATE_STATUS,
    PERMISSIONS.ORDERS_UPLOAD_DOC,
    PERMISSIONS.ORDERS_EXPORT,

    PERMISSIONS.LOTS_READ,
    PERMISSIONS.LOTS_CREATE,
    PERMISSIONS.LOTS_UPDATE,
    PERMISSIONS.LOTS_DELETE,

    PERMISSIONS.MESSAGES_READ,
    PERMISSIONS.MESSAGES_SEND,
    PERMISSIONS.BIDS_ACCEPT,
    PERMISSIONS.BIDS_DECLINE,
  ],

  [ROLES.ADMIN]: [
    // Reserved Admin Superuser role
    ...Object.values(PERMISSIONS),
  ],
};

/**
 * Check if a given role possesses a specific permission
 * @param {string} role - User role string (e.g. 'operator', 'vendor')
 * @param {string} permission - Permission constant from PERMISSIONS
 * @returns {boolean}
 */
export const hasPermission = (role, permission) => {
  if (!role || !permission) return false;
  const normalizedRole = role.toLowerCase();
  const permissions = ROLE_PERMISSIONS[normalizedRole];
  if (!permissions) return false;
  return permissions.includes(permission);
};

/**
 * Check if a given role possesses ALL of the specified permissions
 * @param {string} role
 * @param {Array<string>} permissions
 * @returns {boolean}
 */
export const hasAllPermissions = (role, permissions = []) => {
  return permissions.every((perm) => hasPermission(role, perm));
};

/**
 * Check if a given role possesses ANY of the specified permissions
 * @param {string} role
 * @param {Array<string>} permissions
 * @returns {boolean}
 */
export const hasAnyPermission = (role, permissions = []) => {
  return permissions.some((perm) => hasPermission(role, perm));
};
