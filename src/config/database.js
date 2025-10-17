const { PrismaClient } = require('@prisma/client');
const logger = require('../utils/logger');

// Create Prisma client instance
const prisma = new PrismaClient({
  log: [
    {
      emit: 'event',
      level: 'query',
    },
    {
      emit: 'event',
      level: 'error',
    },
    {
      emit: 'event',
      level: 'info',
    },
    {
      emit: 'event',
      level: 'warn',
    },
  ],
  errorFormat: 'pretty',
});

// Event listeners for logging
if (process.env.NODE_ENV === 'development') {
  prisma.$on('query', (e) => {
    logger.debug('Query:', {
      query: e.query,
      params: e.params,
      duration: `${e.duration}ms`,
    });
  });
}

prisma.$on('error', (e) => {
  logger.error('Prisma Error:', e);
});

prisma.$on('info', (e) => {
  logger.info('Prisma Info:', e.message);
});

prisma.$on('warn', (e) => {
  logger.warn('Prisma Warning:', e.message);
});

// Test database connection
async function connectDatabase() {
  try {
    await prisma.$connect();
    logger.info('✅ Database connected successfully');
    
    // Test query
    await prisma.$queryRaw`SELECT 1`;
    logger.info('✅ Database query test successful');
    
    return true;
  } catch (error) {
    logger.error('❌ Database connection failed:', error);
    throw error;
  }
}

// Graceful disconnect
async function disconnectDatabase() {
  try {
    await prisma.$disconnect();
    logger.info('✅ Database disconnected successfully');
  } catch (error) {
    logger.error('❌ Database disconnection failed:', error);
    throw error;
  }
}

// Database health check
async function checkDatabaseHealth() {
  try {
    const result = await prisma.$queryRaw`SELECT NOW() as server_time, version() as server_version`;
    return {
      status: 'healthy',
      serverTime: result[0]?.server_time,
      serverVersion: result[0]?.server_version,
      connectionState: prisma.$connect ? 'connected' : 'disconnected',
    };
  } catch (error) {
    return {
      status: 'unhealthy',
      error: error.message,
      connectionState: 'disconnected',
    };
  }
}

// Transaction wrapper with retry logic
async function withTransaction(callback, maxRetries = 3) {
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await prisma.$transaction(callback, {
        timeout: 30000, // 30 seconds
        isolationLevel: 'ReadCommitted',
      });
    } catch (error) {
      lastError = error;
      logger.warn(`Transaction attempt ${attempt} failed:`, error.message);
      
      if (attempt === maxRetries) {
        logger.error('Transaction failed after max retries:', error);
        throw error;
      }
      
      // Wait before retry (exponential backoff)
      await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
    }
  }
  
  throw lastError;
}

// Batch operations helper
async function batchWrite(operations, batchSize = 100) {
  const results = [];
  
  for (let i = 0; i < operations.length; i += batchSize) {
    const batch = operations.slice(i, i + batchSize);
    
    try {
      const batchResults = await prisma.$transaction(batch);
      results.push(...batchResults);
      
      logger.debug(`Processed batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(operations.length / batchSize)}`);
    } catch (error) {
      logger.error(`Batch operation failed at index ${i}:`, error);
      throw error;
    }
  }
  
  return results;
}

// Pagination helper
function createPaginationOptions(page = 1, limit = 20, maxLimit = 100) {
  const normalizedPage = Math.max(1, parseInt(page));
  const normalizedLimit = Math.min(maxLimit, Math.max(1, parseInt(limit)));
  const skip = (normalizedPage - 1) * normalizedLimit;
  
  return {
    skip,
    take: normalizedLimit,
    page: normalizedPage,
    limit: normalizedLimit,
  };
}

// Search helper with filters
function createSearchFilters(searchQuery, searchFields = []) {
  if (!searchQuery || searchFields.length === 0) {
    return {};
  }
  
  return {
    OR: searchFields.map(field => ({
      [field]: {
        contains: searchQuery,
        mode: 'insensitive',
      },
    })),
  };
}

// Date range filter helper
function createDateRangeFilter(dateField, startDate, endDate) {
  const filter = {};
  
  if (startDate && endDate) {
    filter[dateField] = {
      gte: new Date(startDate),
      lte: new Date(endDate),
    };
  } else if (startDate) {
    filter[dateField] = {
      gte: new Date(startDate),
    };
  } else if (endDate) {
    filter[dateField] = {
      lte: new Date(endDate),
    };
  }
  
  return filter;
}

// Soft delete helper
function createSoftDeleteFilter(includeSoftDeleted = false) {
  if (includeSoftDeleted) {
    return {};
  }
  
  return {
    deletedAt: null,
  };
}

// Handle process termination
process.on('beforeExit', async () => {
  await disconnectDatabase();
});

module.exports = {
  prisma,
  connectDatabase,
  disconnectDatabase,
  checkDatabaseHealth,
  withTransaction,
  batchWrite,
  createPaginationOptions,
  createSearchFilters,
  createDateRangeFilter,
  createSoftDeleteFilter,
};