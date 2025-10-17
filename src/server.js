require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { createServer } = require('http');

// Import configurations and middleware
const logger = require('./utils/logger');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { corsOptions } = require('./config/cors');
const { connectRedis } = require('./config/redis');
const { initializeFirebase } = require('./config/firebase');

// Import routes
const authRoutes = require('./routes/auth');
const analyticsRoutes = require('./routes/analytics');
const placeholderRoutes = require('./routes/index');

// Import services
const socketService = require('./services/socketService');
const jobService = require('./services/jobService');

const app = express();
const server = createServer(app);

const PORT = process.env.PORT || 5000;

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Trust proxy (for accurate IP addresses behind reverse proxy)
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CORS
app.use(cors(corsOptions));

// Rate limiting
app.use('/api/', limiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression
app.use(compression());

// Logging
if (process.env.NODE_ENV === 'production') {
  app.use(morgan('combined', {
    stream: {
      write: (message) => logger.info(message.trim())
    }
  }));
} else {
  app.use(morgan('dev'));
}

// Static file serving
app.use('/uploads', express.static('uploads'));

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV,
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', placeholderRoutes.users);
app.use('/api/vehicles', placeholderRoutes.vehicles);
app.use('/api/drivers', placeholderRoutes.drivers);
app.use('/api/shipments', placeholderRoutes.shipments);
app.use('/api/clients', placeholderRoutes.clients);
app.use('/api/tracking', placeholderRoutes.tracking);
app.use('/api/maintenance', placeholderRoutes.maintenance);
app.use('/api/tickets', placeholderRoutes.tickets);
app.use('/api/invoices', placeholderRoutes.invoices);
app.use('/api/analytics', analyticsRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    message: 'Fleet Management API Server',
    version: '1.0.0',
    status: 'running',
    documentation: '/api/docs',
    timestamp: new Date().toISOString(),
  });
});

// API documentation endpoint
app.get('/api/docs', (req, res) => {
  res.json({
    title: 'Fleet Management API Documentation',
    version: '1.0.0',
    description: 'REST API for Fleet Management System',
    endpoints: {
      auth: {
        'POST /api/auth/register': 'Register a new user',
        'POST /api/auth/login': 'Login user',
        'POST /api/auth/logout': 'Logout user',
        'POST /api/auth/refresh': 'Refresh access token',
        'GET /api/auth/me': 'Get current user profile',
      },
      users: {
        'GET /api/users': 'Get all users (Admin only)',
        'GET /api/users/:id': 'Get user by ID',
        'PUT /api/users/:id': 'Update user',
        'DELETE /api/users/:id': 'Delete user (Admin only)',
      },
      vehicles: {
        'GET /api/vehicles': 'Get all vehicles',
        'POST /api/vehicles': 'Create new vehicle',
        'GET /api/vehicles/:id': 'Get vehicle by ID',
        'PUT /api/vehicles/:id': 'Update vehicle',
        'DELETE /api/vehicles/:id': 'Delete vehicle',
      },
      drivers: {
        'GET /api/drivers': 'Get all drivers',
        'POST /api/drivers': 'Create new driver profile',
        'GET /api/drivers/:id': 'Get driver by ID',
        'PUT /api/drivers/:id': 'Update driver',
        'GET /api/drivers/:id/earnings': 'Get driver earnings',
        'GET /api/drivers/:id/performance': 'Get driver performance metrics',
      },
      shipments: {
        'GET /api/shipments': 'Get all shipments',
        'POST /api/shipments': 'Create new shipment',
        'GET /api/shipments/:id': 'Get shipment by ID',
        'PUT /api/shipments/:id': 'Update shipment',
        'PUT /api/shipments/:id/status': 'Update shipment status',
        'GET /api/shipments/track/:trackingNumber': 'Track shipment by number',
      },
      tracking: {
        'POST /api/tracking/location': 'Update vehicle location',
        'GET /api/tracking/vehicle/:id': 'Get vehicle location history',
        'GET /api/tracking/live': 'Get live vehicle locations',
      },
      analytics: {
        'GET /api/analytics/dashboard': 'Get dashboard analytics',
        'GET /api/analytics/fleet-performance': 'Get fleet performance metrics',
        'GET /api/analytics/financial': 'Get financial analytics',
        'GET /api/analytics/reports': 'Generate reports',
      },
    },
  });
});

// Error handling middleware (must be last)
app.use(notFound);
app.use(errorHandler);

// Initialize Socket.IO with our service
socketService.initialize(server);

// Initialize services
async function initializeServices() {
  try {
    // Initialize Redis connection (optional)
    const redis = await connectRedis();
    if (redis) {
      logger.info('✅ Redis connected successfully');
    }

    // Initialize Firebase Admin SDK (optional)
    const firebase = await initializeFirebase();
    if (firebase) {
      logger.info('✅ Firebase initialized successfully');
    }

    // Initialize background jobs
    jobService.initialize();
    logger.info('✅ Background jobs initialized');

  } catch (error) {
    logger.error('❌ Failed to initialize services:', error);
    // Don't exit - continue without optional services
  }
}

// Graceful shutdown handler
const gracefulShutdown = (signal) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  
  // Stop job scheduler first
  try {
    jobService.shutdown();
  } catch (error) {
    logger.error('Error shutting down job service:', error);
  }
  
  server.close((err) => {
    if (err) {
      logger.error('Error during server shutdown:', err);
      process.exit(1);
    }
    
    logger.info('Server closed successfully');
    process.exit(0);
  });

  // Force shutdown after 30 seconds
  setTimeout(() => {
    logger.error('Forcefully shutting down after timeout');
    process.exit(1);
  }, 30000);
};

// Handle process signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  gracefulShutdown('uncaughtException');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('unhandledRejection');
});

// Start server
async function startServer() {
  try {
    await initializeServices();
    
    server.listen(PORT, () => {
      logger.info(`🚀 Server running on port ${PORT}`);
      logger.info(`📱 Environment: ${process.env.NODE_ENV}`);
      logger.info(`🔗 API URL: http://localhost:${PORT}`);
      logger.info(`📚 Documentation: http://localhost:${PORT}/api/docs`);
      logger.info(`💚 Health Check: http://localhost:${PORT}/health`);
    });
  } catch (error) {
    logger.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

module.exports = { app, server };
