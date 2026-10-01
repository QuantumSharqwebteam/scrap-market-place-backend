/**
 * Builds the "Order Manifest & Chain of Custody" view of an order.
 * Pure function: everything shown comes from the order (and its lot / operator settings when
 * available). Anything that has not been recorded is returned empty so the UI can show an empty state.
 */

const DELIVERED_STATUSES = ['Delivered', 'Completed'];

const joinNonEmpty = (parts, separator) => parts.filter(Boolean).join(separator);

/**
 * @param {Object} params
 * @param {Object} params.order  plain order object (vendor / operator populated)
 * @param {Object} [params.lot]  the lot the order's bid was placed on, if any
 * @param {string} [params.destinationFacilityName]  fallback facility (operator's procurement profile)
 */
export const buildOrderManifest = ({ order, lot = null, destinationFacilityName = '' }) => {
  const vendor = order.vendor && typeof order.vendor === 'object' ? order.vendor : {};
  const vendorName = vendor.companyName || vendor.vendorName || '';
  const operatorName = order.operator?.fullName || order.buyerName || '';

  const origin = order.originFacility || lot?.pickupLocation || lot?.location || vendor.location || vendor.hqLocation || '';
  const destination = order.destinationFacilityName || destinationFacilityName || '';

  const cancelled = order.status === 'Cancelled';
  const delivered = Boolean(order.deliveredAt) || DELIVERED_STATUSES.includes(order.status);

  const carrierName = order.carrierName || '';
  const currentLocation = order.currentLocation || '';

  const stepDefinitions = [
    {
      key: 'placed',
      title: 'Order Placed',
      handler: operatorName,
      description: vendorName ? `Order placed with ${vendorName}` : 'Order created in the procurement pipeline',
      timestamp: order.createdAt || null,
      location: '',
    },
    {
      key: 'purity',
      title: 'Purity & Weight Verification',
      handler: vendorName,
      description:
        order.purity !== undefined && order.purity !== null
          ? `Purity verified at ${order.purity}%`
          : 'Security audit & purity validation check',
      timestamp: order.purityVerifiedAt || null,
      location: '',
    },
    {
      key: 'pickup',
      title: 'Pickup Scheduled',
      handler: carrierName,
      description: order.pickupDate
        ? `Pickup scheduled for ${new Date(order.pickupDate).toISOString().slice(0, 10)}`
        : 'Carrier pickup scheduled',
      timestamp: order.pickupScheduledAt || null,
      location: origin,
    },
    {
      key: 'transit',
      title: 'In Transit',
      handler: carrierName,
      description: carrierName ? `Carrier: ${carrierName}` : 'Shipment in transit',
      timestamp: order.inTransitAt || null,
      location: currentLocation,
    },
    {
      key: 'delivered',
      title: 'Delivered',
      handler: destination,
      description: destination ? `Delivered to ${destination}` : 'Delivery confirmed',
      timestamp: order.deliveredAt || null,
      location: destination,
    },
  ];

  // Completed: a recorded timestamp (or the order is delivered); Active: the next step; Pending: the rest
  let activeAssigned = false;
  const chainOfCustody = stepDefinitions.map((step) => {
    let state = 'pending';
    if (delivered || step.timestamp) {
      state = 'completed';
    } else if (!cancelled && !activeAssigned) {
      state = 'active';
      activeAssigned = true;
    }
    return { ...step, state };
  });

  const completedCount = chainOfCustody.filter((s) => s.state === 'completed').length;
  const routeProgress = delivered
    ? 100
    : Math.round((Math.max(completedCount - 1, 0) / (chainOfCustody.length - 1)) * 100);

  const packingDetails =
    order.packingDetails ||
    joinNonEmpty([lot?.packagingType, ...(Array.isArray(lot?.packagingDetails) ? lot.packagingDetails.slice(0, 1) : [])], ' — ');

  return {
    status: order.status,
    specs: {
      batchId: order.batchId || lot?.lotId || '',
      lotType: order.commodity || '',
      quantity: order.quantity ?? null,
      unit: order.unit || 'MT',
      purity: order.purity ?? null,
      grade: order.grade || lot?.grade || '',
      packingDetails,
      weightVerifiedAt: order.purityVerifiedAt || null,
    },
    chainOfCustody,
    carrierLogistics: {
      carrierName,
      driverName: order.driverName || '',
      vehicleId: order.vehicleId || '',
      vendorName,
      currentLocation,
      assigned: Boolean(carrierName || order.driverName || order.vehicleId),
    },
    route: {
      origin,
      destination,
      currentLocation,
      progress: routeProgress,
      delivered,
    },
    milestone: {
      delivered,
      estimatedArrivalStart: order.arrivalWindowStart || order.expectedDate || null,
      estimatedArrivalEnd: order.arrivalWindowEnd || null,
      deliveredAt: order.deliveredAt || null,
      destinationFacilityName: destination,
      destinationAddress: order.destinationAddress || '',
    },
  };
};

export default buildOrderManifest;
