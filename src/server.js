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

// ✅ Use Render-compatible port and host
const PORT = process.env.PORT || 5000;
const HOST = '0.0.0.0';

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  message: { error: 'Too many requests from this IP, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Trust proxy (Render load balancer)
app.set('trust proxy', 1);

// Security
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CORS
app.use(cors({ origin: '*', credentials: true }));

// Rate limiting
app.use('/api/', limiter);

// Parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression + Logging
app.use(compression());
if (process.env.NODE_ENV === 'production') {
  app.use(morgan('combined', {
    stream: { write: (message) => logger.info(message.trim()) }
  }));
} else {
  app.use(morgan('dev'));
}

// Static
app.use('/uploads', express.static('uploads'));

// ✅ Health Check Endpoint (Render pings this)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    environment: process.env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

// ✅ Root Route (Render checks this)
app.get('/', (req, res) => {
  res.json({
    message: '✅ Trackar Fleet Management API is live!',
    version: '1.0.0',
    docs: '/api/docs',
    time: new Date().toISOString(),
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

// Docs Endpoint
app.get('/api/docs', (req, res) => {
  res.json({
    title: 'Trackar Fleet Management API Docs',
    description: 'Endpoints for the Trackar Fleet System',
  });
});

// Error handlers
app.use(notFound);
app.use(errorHandler);

// Initialize Socket.IO
socketService.initialize(server);

// Initialize services
async function initializeServices() {
  try {
    const redis = await connectRedis();
    if (redis) logger.info('✅ Redis connected successfully');

    const firebase = await initializeFirebase();
    if (firebase) logger.info('✅ Firebase initialized successfully');

    jobService.initialize();
    logger.info('✅ Background jobs initialized');
  } catch (error) {
    logger.error('❌ Service init error:', error);
  }
}

// Graceful shutdown
const gracefulShutdown = (signal) => {
  logger.info(`Received ${signal}, shutting down...`);
  try { jobService.shutdown(); } catch (error) {
    logger.error('Error shutting down job service:', error);
  }

  server.close(() => {
    logger.info('Server closed gracefully');
    process.exit(0);
  });

  setTimeout(() => {
    logger.error('Force shutdown after timeout');
    process.exit(1);
  }, 30000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  gracefulShutdown('uncaughtException');
});
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('unhandledRejection');
});

// ✅ Start server (Render compatible)
async function startServer() {
  try {
    await initializeServices();

    server.listen(PORT, HOST, () => {
      logger.info(`🚀 Server running on port ${PORT}`);
      logger.info(`🌍 Host: ${HOST}`);
      logger.info(`📚 Docs: /api/docs`);
      logger.info(`💚 Health: /health`);
    });
  } catch (error) {
    logger.error('❌ Server start failed:', error);
    process.exit(1);
  }
}

startServer();

module.exports = { app, server };
