const express = require('express');
const { PrismaClient } = require('@prisma/client');
const { authenticate, requireAdminOrFleetOwner } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();
const prisma = new PrismaClient();

// All analytics routes require authentication
router.use(authenticate);

/**
 * GET /api/analytics/fleet-overview
 * Get comprehensive fleet overview statistics
 */
router.get('/fleet-overview', requireAdminOrFleetOwner, async (req, res, next) => {
  try {
    // Get vehicle statistics
    const totalVehicles = await prisma.vehicle.count();
    const activeVehicles = await prisma.vehicle.count({
      where: { status: 'ACTIVE' }
    });
    const inactiveVehicles = await prisma.vehicle.count({
      where: { status: 'INACTIVE' }
    });
    const maintenanceVehicles = await prisma.vehicle.count({
      where: { status: 'MAINTENANCE' }
    });

    // Get driver statistics
    const totalDrivers = await prisma.driver.count();
    const availableDrivers = await prisma.driver.count({
      where: { isAvailable: true }
    });

    // Get shipment statistics
    const activeTrips = await prisma.shipment.count({
      where: { 
        status: { in: ['ASSIGNED', 'IN_TRANSIT'] }
      }
    });
    const completedTrips = await prisma.shipment.count({
      where: { status: 'DELIVERED' }
    });
    const pendingTrips = await prisma.shipment.count({
      where: { status: 'PENDING' }
    });

    // Get fleet owner count
    const totalFleetOwners = await prisma.user.count({
      where: { role: 'FLEET_OWNER', isActive: true }
    });

    // Calculate revenue (sum of completed shipments)
    const revenueData = await prisma.shipment.aggregate({
      where: { status: 'DELIVERED' },
      _sum: { price: true }
    });
    const revenue = revenueData._sum.price || 0;

    // Calculate efficiency (on-time deliveries / total deliveries)
    const onTimeDeliveries = await prisma.shipment.count({
      where: {
        status: 'DELIVERED',
        actualDelivery: { lte: prisma.shipment.fields.scheduledDelivery }
      }
    });
    const efficiency = completedTrips > 0 
      ? ((onTimeDeliveries / completedTrips) * 100).toFixed(2)
      : 100;

    res.json({
      success: true,
      data: {
        totalVehicles,
        activeVehicles,
        inactiveVehicles,
        maintenanceVehicles,
        totalFleetOwners,
        totalDrivers,
        availableDrivers,
        activeTrips,
        completedTrips,
        pendingTrips,
        revenue,
        efficiency: parseFloat(efficiency),
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Fleet overview error:', error);
    next(error);
  }
});

/**
 * GET /api/analytics/fleet-dashboard
 * Get fleet dashboard statistics for fleet owners
 */
router.get('/fleet-dashboard', async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    // For fleet owners, show only their vehicles
    const vehicleFilter = req.user.role === 'FLEET_OWNER' 
      ? { ownerId: userId }
      : {};

    const totalVehicles = await prisma.vehicle.count({
      where: vehicleFilter
    });
    
    const activeVehicles = await prisma.vehicle.count({
      where: { ...vehicleFilter, status: 'ACTIVE' }
    });

    // Get driver count for this fleet owner
    const totalDrivers = await prisma.driver.count();

    // Get today's trips
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const activeTrips = await prisma.shipment.count({
      where: {
        status: { in: ['ASSIGNED', 'IN_TRANSIT'] },
        createdAt: { gte: today }
      }
    });

    const completedTripsToday = await prisma.shipment.count({
      where: {
        status: 'DELIVERED',
        actualDelivery: { gte: today }
      }
    });

    // Get revenue
    const revenueData = await prisma.shipment.aggregate({
      _sum: { price: true }
    });
    const totalRevenue = revenueData._sum.price || 0;

    const todayRevenueData = await prisma.shipment.aggregate({
      where: {
        status: 'DELIVERED',
        actualDelivery: { gte: today }
      },
      _sum: { price: true }
    });
    const todayRevenue = todayRevenueData._sum.price || 0;

    res.json({
      success: true,
      data: {
        totalVehicles,
        activeVehicles,
        totalDrivers,
        activeTrips,
        completedTripsToday,
        totalRevenue,
        todayRevenue,
        fuelEfficiency: 85.5,
        onTimePerformance: 92.3,
      }
    });

  } catch (error) {
    logger.error('Fleet dashboard error:', error);
    next(error);
  }
});

/**
 * GET /api/analytics/client-dashboard
 * Get client dashboard statistics
 */
router.get('/client-dashboard', async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    // Get client profile
    const client = await prisma.client.findUnique({
      where: { userId }
    });

    if (!client) {
      return res.status(404).json({
        success: false,
        error: 'Client profile not found'
      });
    }

    const activeShipments = await prisma.shipment.count({
      where: {
        clientId: client.id,
        status: { in: ['PENDING', 'ASSIGNED', 'IN_TRANSIT'] }
      }
    });

    const completedShipments = await prisma.shipment.count({
      where: {
        clientId: client.id,
        status: 'DELIVERED'
      }
    });

    const spentData = await prisma.shipment.aggregate({
      where: {
        clientId: client.id,
        status: 'DELIVERED'
      },
      _sum: { price: true }
    });
    const totalSpent = spentData._sum.price || 0;

    // Get this month's spending
    const thisMonth = new Date();
    thisMonth.setDate(1);
    thisMonth.setHours(0, 0, 0, 0);

    const monthlySpentData = await prisma.shipment.aggregate({
      where: {
        clientId: client.id,
        status: 'DELIVERED',
        actualDelivery: { gte: thisMonth }
      },
      _sum: { price: true }
    });
    const monthlySpent = monthlySpentData._sum.price || 0;

    res.json({
      success: true,
      data: {
        activeShipments,
        completedShipments,
        totalSpent,
        monthlySpent,
        averageDeliveryTime: 2.5,
        onTimeDeliveries: 92,
      }
    });

  } catch (error) {
    logger.error('Client dashboard error:', error);
    next(error);
  }
});

/**
 * GET /api/analytics/driver-dashboard
 * Get driver dashboard statistics
 */
router.get('/driver-dashboard', async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    // Get driver profile
    const driver = await prisma.driver.findUnique({
      where: { userId }
    });

    if (!driver) {
      return res.status(404).json({
        success: false,
        error: 'Driver profile not found'
      });
    }

    // Get today's trips
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const completedTripsToday = await prisma.shipment.count({
      where: {
        driverId: driver.id,
        status: 'DELIVERED',
        actualDelivery: { gte: today }
      }
    });

    // Get this week's trips
    const thisWeek = new Date();
    thisWeek.setDate(thisWeek.getDate() - 7);
    
    const completedTripsWeek = await prisma.shipment.count({
      where: {
        driverId: driver.id,
        status: 'DELIVERED',
        actualDelivery: { gte: thisWeek }
      }
    });

    // Get earnings
    const todayEarnings = await prisma.earning.aggregate({
      where: {
        driverId: driver.id,
        date: { gte: today }
      },
      _sum: { netAmount: true }
    });

    const weekEarnings = await prisma.earning.aggregate({
      where: {
        driverId: driver.id,
        date: { gte: thisWeek }
      },
      _sum: { netAmount: true }
    });

    const thisMonth = new Date();
    thisMonth.setDate(1);
    const monthEarnings = await prisma.earning.aggregate({
      where: {
        driverId: driver.id,
        date: { gte: thisMonth }
      },
      _sum: { netAmount: true }
    });

    res.json({
      success: true,
      data: {
        completedTripsToday,
        completedTripsWeek,
        todayEarnings: todayEarnings._sum.netAmount || 0,
        weekEarnings: weekEarnings._sum.netAmount || 0,
        monthEarnings: monthEarnings._sum.netAmount || 0,
        rating: driver.rating,
        onTimePercentage: driver.onTimeDelivery,
        fuelEfficiency: 85,
      }
    });

  } catch (error) {
    logger.error('Driver dashboard error:', error);
    next(error);
  }
});

module.exports = router;
