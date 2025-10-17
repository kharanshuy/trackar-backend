const jwt = require('jsonwebtoken');
const { prisma } = require('../config/database');
const logger = require('../utils/logger');

// Middleware to authenticate JWT token
const authenticate = async (req, res, next) => {
  try {
    let token;

    // Check for token in header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Not authorized, no token provided',
      });
    }

    try {
      // Verify token
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      
      // Get user from database
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          isActive: true,
          clientProfile: true,
          driverProfile: true,
        },
      });

      if (!user) {
        return res.status(401).json({
          success: false,
          error: 'Not authorized, user not found',
        });
      }

      if (!user.isActive) {
        return res.status(401).json({
          success: false,
          error: 'Account has been deactivated',
        });
      }

      req.user = user;
      next();
    } catch (error) {
      logger.error('Token verification failed:', error);
      return res.status(401).json({
        success: false,
        error: 'Not authorized, token failed',
      });
    }
  } catch (error) {
    logger.error('Authentication middleware error:', error);
    res.status(500).json({
      success: false,
      error: 'Server error in authentication',
    });
  }
};

// Middleware to check user roles
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Not authorized',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Access denied. Required role: ${roles.join(' or ')}`,
      });
    }

    next();
  };
};

// Role-specific middleware functions
const requireAdmin = authorize('ADMIN');
const requireFleetOwner = authorize('ADMIN', 'FLEET_OWNER');
const requireClient = authorize('ADMIN', 'CLIENT');
const requireDriver = authorize('ADMIN', 'DRIVER');
const requireAdminOrFleetOwner = authorize('ADMIN', 'FLEET_OWNER');
const requireAnyRole = authorize('ADMIN', 'FLEET_OWNER', 'CLIENT', 'DRIVER');

// Optional authentication - doesn't fail if no token provided
const optionalAuth = async (req, res, next) => {
  try {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await prisma.user.findUnique({
          where: { id: decoded.userId },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            isActive: true,
          },
        });

        if (user && user.isActive) {
          req.user = user;
        }
      } catch (error) {
        // Ignore token errors in optional auth
        logger.debug('Optional auth token verification failed:', error);
      }
    }

    next();
  } catch (error) {
    logger.error('Optional auth middleware error:', error);
    next(); // Continue without authentication
  }
};

// Log activity middleware
const logActivity = (action, resource) => {
  return async (req, res, next) => {
    try {
      if (req.user) {
        await prisma.activityLog.create({
          data: {
            userId: req.user.id,
            action: action || req.method,
            resource: resource || req.baseUrl.replace('/api/', ''),
            resourceId: req.params.id || null,
            method: req.method,
            endpoint: req.originalUrl,
            details: JSON.stringify({
              params: req.params,
              query: req.query,
              body: req.method !== 'GET' ? req.body : undefined,
            }),
            ipAddress: req.ip,
            userAgent: req.get('User-Agent'),
          },
        });
      }
      next();
    } catch (error) {
      logger.error('Activity logging failed:', error);
      next(); // Continue even if logging fails
    }
  };
};

module.exports = {
  authenticate,
  authorize,
  requireAdmin,
  requireFleetOwner,
  requireClient,
  requireDriver,
  requireAdminOrFleetOwner,
  requireAnyRole,
  optionalAuth,
  logActivity,
};