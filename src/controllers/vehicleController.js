const { prisma } = require('../config/database');
const logger = require('../utils/logger');

// @desc    Get all vehicles
// @route   GET /api/vehicles
// @access  Private (Fleet Owner/Admin)
const getVehicles = async (req, res) => {
  try {
    const { page = 1, limit = 20, search, status } = req.query;
    const offset = (page - 1) * limit;

    // Build where clause
    const where = {};
    
    if (search) {
      where.OR = [
        { plateNumber: { contains: search, mode: 'insensitive' } },
        { model: { contains: search, mode: 'insensitive' } },
        { make: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) {
      where.status = status.toUpperCase();
    }

    // Filter by owner for fleet owners
    if (req.user.role === 'FLEET_OWNER') {
      where.ownerId = req.user.id;
    }

    const [vehicles, total] = await Promise.all([
      prisma.vehicle.findMany({
        where,
        skip: offset,
        take: parseInt(limit),
        orderBy: { createdAt: 'desc' },
        include: {
          locations: {
            take: 1,
            orderBy: { timestamp: 'desc' },
          },
          maintenance: {
            where: { status: 'SCHEDULED' },
            take: 1,
            orderBy: { scheduledDate: 'asc' },
          },
          shipments: {
            where: { status: { in: ['ASSIGNED', 'IN_TRANSIT'] } },
            take: 1,
          },
        },
      }),
      prisma.vehicle.count({ where }),
    ]);

    res.json({
      success: true,
      data: {
        vehicles,
        pagination: {
          total,
          page: parseInt(page),
          limit: parseInt(limit),
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    logger.error('Get vehicles error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error',
    });
  }
};

// @desc    Get single vehicle
// @route   GET /api/vehicles/:id
// @access  Private
const getVehicle = async (req, res) => {
  try {
    const { id } = req.params;

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        locations: {
          take: 50,
          orderBy: { timestamp: 'desc' },
        },
        maintenance: {
          orderBy: { scheduledDate: 'desc' },
        },
        fuelRecords: {
          take: 10,
          orderBy: { date: 'desc' },
        },
        documents: true,
        shipments: {
          where: { status: { in: ['ASSIGNED', 'IN_TRANSIT'] } },
          include: {
            client: {
              select: {
                companyName: true,
              },
            },
            driver: {
              include: {
                user: {
                  select: {
                    firstName: true,
                    lastName: true,
                    phone: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: 'Vehicle not found',
      });
    }

    // Check ownership for fleet owners
    if (req.user.role === 'FLEET_OWNER' && vehicle.ownerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Access denied',
      });
    }

    res.json({
      success: true,
      data: vehicle,
    });
  } catch (error) {
    logger.error('Get vehicle error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error',
    });
  }
};

// @desc    Create new vehicle
// @route   POST /api/vehicles
// @access  Private (Fleet Owner/Admin)
const createVehicle = async (req, res) => {
  try {
    const {
      plateNumber,
      model,
      make,
      year,
      fuelType,
      fuelCapacity,
      cargoCapacity,
      color,
      vin,
      engineNumber,
      chassisNumber,
      registrationExp,
      insuranceExp,
      gpsDeviceId,
    } = req.body;

    // Validation
    if (!plateNumber || !model || !make || !year) {
      return res.status(400).json({
        success: false,
        error: 'Please provide plate number, model, make, and year',
      });
    }

    // Check if plate number already exists
    const existingVehicle = await prisma.vehicle.findUnique({
      where: { plateNumber: plateNumber.toUpperCase() },
    });

    if (existingVehicle) {
      return res.status(400).json({
        success: false,
        error: 'Vehicle with this plate number already exists',
      });
    }

    // For fleet owners, set ownerId to their ID
    const ownerId = req.user.role === 'FLEET_OWNER' ? req.user.id : req.body.ownerId || req.user.id;

    const vehicle = await prisma.vehicle.create({
      data: {
        plateNumber: plateNumber.toUpperCase(),
        model,
        make,
        year: parseInt(year),
        fuelType,
        fuelCapacity: parseFloat(fuelCapacity) || 0,
        cargoCapacity: parseFloat(cargoCapacity) || 0,
        color,
        vin,
        engineNumber,
        chassisNumber,
        registrationExp: new Date(registrationExp),
        insuranceExp: new Date(insuranceExp),
        gpsDeviceId,
        ownerId,
      },
    });

    logger.info('Vehicle created successfully', {
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
      createdBy: req.user.id,
    });

    res.status(201).json({
      success: true,
      data: vehicle,
      message: 'Vehicle created successfully',
    });
  } catch (error) {
    logger.error('Create vehicle error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error',
    });
  }
};

// @desc    Update vehicle
// @route   PUT /api/vehicles/:id
// @access  Private (Fleet Owner/Admin)
const updateVehicle = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = { ...req.body };

    // Check if vehicle exists
    const existingVehicle = await prisma.vehicle.findUnique({
      where: { id },
    });

    if (!existingVehicle) {
      return res.status(404).json({
        success: false,
        error: 'Vehicle not found',
      });
    }

    // Check ownership for fleet owners
    if (req.user.role === 'FLEET_OWNER' && existingVehicle.ownerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Access denied',
      });
    }

    // Remove fields that shouldn't be updated directly
    delete updateData.id;
    delete updateData.createdAt;
    delete updateData.ownerId; // Prevent changing ownership

    // Convert date strings to Date objects
    if (updateData.registrationExp) {
      updateData.registrationExp = new Date(updateData.registrationExp);
    }
    if (updateData.insuranceExp) {
      updateData.insuranceExp = new Date(updateData.insuranceExp);
    }
    if (updateData.lastMaintenance) {
      updateData.lastMaintenance = new Date(updateData.lastMaintenance);
    }
    if (updateData.nextMaintenance) {
      updateData.nextMaintenance = new Date(updateData.nextMaintenance);
    }

    // Convert numeric strings
    if (updateData.year) updateData.year = parseInt(updateData.year);
    if (updateData.mileage) updateData.mileage = parseFloat(updateData.mileage);
    if (updateData.fuelCapacity) updateData.fuelCapacity = parseFloat(updateData.fuelCapacity);
    if (updateData.cargoCapacity) updateData.cargoCapacity = parseFloat(updateData.cargoCapacity);

    const updatedVehicle = await prisma.vehicle.update({
      where: { id },
      data: updateData,
    });

    logger.info('Vehicle updated successfully', {
      vehicleId: id,
      plateNumber: updatedVehicle.plateNumber,
      updatedBy: req.user.id,
    });

    res.json({
      success: true,
      data: updatedVehicle,
      message: 'Vehicle updated successfully',
    });
  } catch (error) {
    logger.error('Update vehicle error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error',
    });
  }
};

// @desc    Delete vehicle
// @route   DELETE /api/vehicles/:id
// @access  Private (Fleet Owner/Admin)
const deleteVehicle = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if vehicle exists
    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        shipments: {
          where: { status: { in: ['ASSIGNED', 'IN_TRANSIT'] } },
        },
      },
    });

    if (!vehicle) {
      return res.status(404).json({
        success: false,
        error: 'Vehicle not found',
      });
    }

    // Check ownership for fleet owners
    if (req.user.role === 'FLEET_OWNER' && vehicle.ownerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Access denied',
      });
    }

    // Check if vehicle has active shipments
    if (vehicle.shipments.length > 0) {
      return res.status(400).json({
        success: false,
        error: 'Cannot delete vehicle with active shipments',
      });
    }

    await prisma.vehicle.delete({
      where: { id },
    });

    logger.info('Vehicle deleted successfully', {
      vehicleId: id,
      plateNumber: vehicle.plateNumber,
      deletedBy: req.user.id,
    });

    res.json({
      success: true,
      message: 'Vehicle deleted successfully',
    });
  } catch (error) {
    logger.error('Delete vehicle error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error',
    });
  }
};

// @desc    Get vehicle statistics
// @route   GET /api/vehicles/stats
// @access  Private (Fleet Owner/Admin)
const getVehicleStats = async (req, res) => {
  try {
    const where = {};
    
    // Filter by owner for fleet owners
    if (req.user.role === 'FLEET_OWNER') {
      where.ownerId = req.user.id;
    }

    const stats = await prisma.vehicle.groupBy({
      by: ['status'],
      where,
      _count: {
        status: true,
      },
    });

    const totalVehicles = await prisma.vehicle.count({ where });

    // Get maintenance due count
    const maintenanceDue = await prisma.vehicle.count({
      where: {
        ...where,
        nextMaintenance: {
          lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // Next 7 days
        },
      },
    });

    // Get average mileage
    const avgMileage = await prisma.vehicle.aggregate({
      where,
      _avg: {
        mileage: true,
      },
    });

    res.json({
      success: true,
      data: {
        total: totalVehicles,
        byStatus: stats.reduce((acc, stat) => {
          acc[stat.status] = stat._count.status;
          return acc;
        }, {}),
        maintenanceDue,
        averageMileage: Math.round(avgMileage._avg.mileage || 0),
      },
    });
  } catch (error) {
    logger.error('Get vehicle stats error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error',
    });
  }
};

module.exports = {
  getVehicles,
  getVehicle,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getVehicleStats,
};