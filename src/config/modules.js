/**
 * Keys of the RBAC "modules" an operator can grant to team members.
 * These match the `rbac_module` (operator portal) and `rbac_vendor_module` (vendor portal)
 * options stored in the database (see seedListingOptions.js); the labels live in the database,
 * only the keys are referenced from code.
 */
export const MODULES = {
  DASHBOARD: 'dashboard',
  VENDORS: 'vendors',
  MARKETPLACE: 'marketplace',
  MESSAGES: 'messages',
  ORDER_TRACKING: 'order_tracking',
  PURCHASE_HISTORY: 'purchase_history',
  SETTINGS: 'settings',
  // Vendor portal only
  ORDER_APPROVAL: 'order_approval',
  SALES_HISTORY: 'sales_history',
};

/** Designation role (key in rbac_role) whose members are logins for a vendor company, not operator staff */
export const VENDOR_DESIGNATION_ROLE = 'vendor';
