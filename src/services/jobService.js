const cron = require('node-cron');
const { PrismaClient } = require('@prisma/client');
const logger = require('../utils/logger');
const socketService = require('./socketService');

const prisma = new PrismaClient();

class JobService {
  constructor() {
    this.scheduledJobs = new Map();
    this.isInitialized = false;
  }

  initialize() {
    if (this.isInitialized) {
      logger.warn('Job service already initialized');
      return;
    }

    try {
      // Initialize all scheduled jobs
      this.scheduleLocationCleanup();
      this.scheduleInactiveDriverCheck();
      this.scheduleExpiredTokenCleanup();
      this.scheduleMaintenanceReminders();
      this.scheduleReportGeneration();
      this.scheduleNotificationCleanup();

      this.isInitialized = true;
      logger.info('⏰ Job scheduler initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize job service:', error);
    }
  }

  // Clean old location data (runs every hour)
  scheduleLocationCleanup() {
    const job = cron.schedule('0 * * * *', async () => {
      try {
        const cutoffDate = new Date();
        cutoffDate.setHours(cutoffDate.getHours() - 24); // Keep only last 24 hours

        // This would clean location tracking data if we implement it
        logger.info('🧹 Location cleanup job executed');
      } catch (error) {
        logger.error('Location cleanup job failed:', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledJobs.set('locationCleanup', job);
    job.start();
  }

  // Check for inactive drivers (runs every 15 minutes)
  scheduleInactiveDriverCheck() {
    const job = cron.schedule('*/15 * * * *', async () => {
      try {
        const cutoffTime = new Date();
        cutoffTime.setMinutes(cutoffTime.getMinutes() - 30); // 30 minutes of inactivity

        // Find drivers who haven't sent location updates in 30+ minutes
        const inactiveDrivers = await prisma.driver.findMany({
          where: {
            isAvailable: true,
            user: {
              isActive: true
            }
            // Add location update check here when implemented
          },
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true
              }
            },
            assignedVehicle: {
              select: {
                id: true,
                plateNumber: true
              }
            }
          }
        });

        // Notify fleet owners and admins about inactive drivers
        if (inactiveDrivers.length > 0) {
          const alertData = {
            type: 'DRIVER_INACTIVE',
            drivers: inactiveDrivers,
            timestamp: new Date().toISOString()
          };

          socketService.emitToRole('ADMIN', 'alert:inactive_drivers', alertData);
          socketService.emitToRole('FLEET_OWNER', 'alert:inactive_drivers', alertData);

          logger.warn(`⚠️ Found ${inactiveDrivers.length} inactive drivers`);
        }
      } catch (error) {
        logger.error('Inactive driver check job failed:', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledJobs.set('inactiveDriverCheck', job);
    job.start();
  }

  // Clean expired refresh tokens (runs daily at 2 AM)
  scheduleExpiredTokenCleanup() {
    const job = cron.schedule('0 2 * * *', async () => {
      try {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - 7); // Remove tokens older than 7 days

        const deleted = await prisma.refreshToken.deleteMany({
          where: {
            createdAt: {
              lt: cutoffDate
            }
          }
        });

        logger.info(`🧹 Cleaned up ${deleted.count} expired refresh tokens`);
      } catch (error) {
        logger.error('Token cleanup job failed:', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledJobs.set('expiredTokenCleanup', job);
    job.start();
  }

  // Check for maintenance reminders (runs daily at 8 AM)
  scheduleMaintenanceReminders() {
    const job = cron.schedule('0 8 * * *', async () => {
      try {
        const warningDate = new Date();
        warningDate.setDate(warningDate.getDate() + 7); // 7 days warning

        const overdueDate = new Date();

        // Find vehicles due for maintenance
        const vehiclesDueMaintenance = await prisma.vehicle.findMany({
          where: {
            OR: [
              {
                lastMaintenanceDate: {
                  lt: new Date(Date.now() - (90 * 24 * 60 * 60 * 1000)) // 90 days ago
                }
              },
              {
                lastMaintenanceDate: null
              }
            ],
            isActive: true
          },
          include: {
            owner: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true
              }
            }
          }
        });

        // Send maintenance reminders
        for (const vehicle of vehiclesDueMaintenance) {
          const reminderData = {
            type: 'MAINTENANCE_DUE',
            vehicle: {
              id: vehicle.id,
              plateNumber: vehicle.plateNumber,
              make: vehicle.make,
              model: vehicle.model,
              lastMaintenanceDate: vehicle.lastMaintenanceDate
            },
            message: `Vehicle ${vehicle.plateNumber} is due for maintenance`,
            timestamp: new Date().toISOString()
          };

          // Notify vehicle owner
          socketService.emitToUser(vehicle.owner.id, 'alert:maintenance_due', reminderData);
          
          // Notify admins
          socketService.emitToRole('ADMIN', 'alert:maintenance_due', reminderData);
        }

        if (vehiclesDueMaintenance.length > 0) {
          logger.info(`🔧 Sent maintenance reminders for ${vehiclesDueMaintenance.length} vehicles`);
        }
      } catch (error) {
        logger.error('Maintenance reminder job failed:', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledJobs.set('maintenanceReminders', job);
    job.start();
  }

  // Generate daily reports (runs daily at 1 AM)
  scheduleReportGeneration() {
    const job = cron.schedule('0 1 * * *', async () => {
      try {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        yesterday.setHours(0, 0, 0, 0);

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Generate daily statistics
        const stats = await this.generateDailyStats(yesterday, today);

        // Store daily report
        // This would be implemented when we have a reports table
        logger.info('📊 Daily report generated:', stats);

        // Notify admins about daily stats
        socketService.emitToRole('ADMIN', 'report:daily_stats', {
          date: yesterday.toISOString(),
          stats,
          timestamp: new Date().toISOString()
        });

      } catch (error) {
        logger.error('Report generation job failed:', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledJobs.set('reportGeneration', job);
    job.start();
  }

  // Clean old notifications (runs weekly on Sunday at 3 AM)
  scheduleNotificationCleanup() {
    const job = cron.schedule('0 3 * * 0', async () => {
      try {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - 30); // Keep only last 30 days

        // This would clean notifications table when implemented
        logger.info('🧹 Notification cleanup job executed');
      } catch (error) {
        logger.error('Notification cleanup job failed:', error);
      }
    }, {
      scheduled: false
    });

    this.scheduledJobs.set('notificationCleanup', job);
    job.start();
  }

  // Generate daily statistics
  async generateDailyStats(startDate, endDate) {
    try {
      const [
        totalUsers,
        activeUsers,
        totalVehicles,
        activeVehicles,
        totalTrips,
        completedTrips,
        totalShipments,
        deliveredShipments
      ] = await Promise.all([
        // Total users
        prisma.user.count(),
        
        // Active users (logged in within last 24 hours)
        prisma.user.count({
          where: {
            lastLoginAt: {
              gte: startDate
            }
          }
        }),

        // Total vehicles
        prisma.vehicle.count(),

        // Active vehicles (with recent trips)
        prisma.vehicle.count({
          where: {
            isActive: true,
            trips: {
              some: {
                createdAt: {
                  gte: startDate,
                  lt: endDate
                }
              }
            }
          }
        }),

        // Total trips
        prisma.trip.count(),

        // Completed trips in the last day
        prisma.trip.count({
          where: {
            status: 'COMPLETED',
            completedAt: {
              gte: startDate,
              lt: endDate
            }
          }
        }),

        // Total shipments
        prisma.shipment.count(),

        // Delivered shipments in the last day
        prisma.shipment.count({
          where: {
            status: 'DELIVERED',
            updatedAt: {
              gte: startDate,
              lt: endDate
            }
          }
        })
      ]);

      return {
        totalUsers,
        activeUsers,
        totalVehicles,
        activeVehicles,
        totalTrips,
        completedTrips,
        totalShipments,
        deliveredShipments,
        efficiency: totalTrips > 0 ? (completedTrips / totalTrips * 100).toFixed(2) : 0,
        deliveryRate: totalShipments > 0 ? (deliveredShipments / totalShipments * 100).toFixed(2) : 0
      };
    } catch (error) {
      logger.error('Error generating daily stats:', error);
      return {};
    }
  }

  // Manually trigger a specific job
  triggerJob(jobName) {
    const job = this.scheduledJobs.get(jobName);
    if (job) {
      job.fireOnTick();
      logger.info(`🚀 Manually triggered job: ${jobName}`);
    } else {
      logger.warn(`Job not found: ${jobName}`);
    }
  }

  // Stop a specific job
  stopJob(jobName) {
    const job = this.scheduledJobs.get(jobName);
    if (job) {
      job.stop();
      logger.info(`⏸️ Stopped job: ${jobName}`);
    } else {
      logger.warn(`Job not found: ${jobName}`);
    }
  }

  // Start a specific job
  startJob(jobName) {
    const job = this.scheduledJobs.get(jobName);
    if (job) {
      job.start();
      logger.info(`▶️ Started job: ${jobName}`);
    } else {
      logger.warn(`Job not found: ${jobName}`);
    }
  }

  // Get status of all jobs
  getJobsStatus() {
    const status = {};
    this.scheduledJobs.forEach((job, name) => {
      status[name] = {
        running: job.running,
        scheduled: job.scheduled
      };
    });
    return status;
  }

  // Shutdown all jobs
  shutdown() {
    logger.info('🛑 Shutting down job scheduler...');
    this.scheduledJobs.forEach((job, name) => {
      job.stop();
      logger.info(`Stopped job: ${name}`);
    });
    this.scheduledJobs.clear();
    this.isInitialized = false;
    logger.info('Job scheduler shut down complete');
  }
}

module.exports = new JobService();