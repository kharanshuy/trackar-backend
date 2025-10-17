const { createClient } = require('redis');
const logger = require('../utils/logger');

let redisClient = null;
let isConnected = false;

// Redis client configuration
const redisConfig = {
  url: process.env.REDIS_URL || 'redis://localhost:6379',
  socket: {
    connectTimeout: 60000,
    lazyConnect: true,
    reconnectStrategy: (retries) => {
      const delay = Math.min(retries * 50, 2000);
      logger.warn(`Redis reconnection attempt ${retries}, waiting ${delay}ms`);
      return delay;
    },
  },
  database: 0,
};

// Create Redis client
function createRedisClient() {
  if (redisClient) {
    return redisClient;
  }

  redisClient = createClient(redisConfig);

  // Event listeners
  redisClient.on('connect', () => {
    logger.info('📡 Redis client connecting...');
  });

  redisClient.on('ready', () => {
    isConnected = true;
    logger.info('✅ Redis client connected and ready');
  });

  redisClient.on('error', (error) => {
    isConnected = false;
    logger.error('❌ Redis client error:', error);
  });

  redisClient.on('end', () => {
    isConnected = false;
    logger.warn('⚠️ Redis client connection ended');
  });

  redisClient.on('reconnecting', (attempt) => {
    logger.info(`🔄 Redis client reconnecting (attempt ${attempt})`);
  });

  return redisClient;
}

// Connect to Redis
async function connectRedis() {
  try {
    // Skip Redis if URL is not provided
    if (!process.env.REDIS_URL) {
      logger.info('📡 Redis URL not provided - caching disabled');
      return null;
    }

    if (!redisClient) {
      createRedisClient();
    }

    if (!isConnected) {
      await redisClient.connect();
    }

    // Test connection
    await redisClient.ping();
    logger.info('✅ Redis connection test successful');

    return redisClient;
  } catch (error) {
    logger.error('❌ Failed to connect to Redis:', error);
    logger.info('📡 Continuing without Redis - caching disabled');
    return null;
  }
}

// Disconnect from Redis
async function disconnectRedis() {
  try {
    if (redisClient && isConnected) {
      await redisClient.quit();
      logger.info('✅ Redis disconnected successfully');
    }
  } catch (error) {
    logger.error('❌ Failed to disconnect from Redis:', error);
    throw error;
  }
}

// Get Redis client instance
function getRedisClient() {
  if (!redisClient || !isConnected) {
    throw new Error('Redis client not connected. Call connectRedis() first.');
  }
  return redisClient;
}

// Check Redis health
async function checkRedisHealth() {
  try {
    if (!redisClient || !isConnected) {
      return {
        status: 'disconnected',
        error: 'Redis client not connected',
      };
    }

    const startTime = Date.now();
    await redisClient.ping();
    const latency = Date.now() - startTime;

    const info = await redisClient.info();
    const memoryUsage = await redisClient.memoryUsage('test-key') || 0;

    return {
      status: 'connected',
      latency: `${latency}ms`,
      connected_clients: info.match(/connected_clients:(\d+)/)?.[1] || 'unknown',
      used_memory: info.match(/used_memory_human:([^\r\n]+)/)?.[1] || 'unknown',
      redis_version: info.match(/redis_version:([^\r\n]+)/)?.[1] || 'unknown',
    };
  } catch (error) {
    return {
      status: 'error',
      error: error.message,
    };
  }
}

// Cache helpers
class RedisCache {
  static async get(key) {
    try {
      const client = getRedisClient();
      const value = await client.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis GET error:', error);
      return null;
    }
  }

  static async set(key, value, ttlSeconds = 3600) {
    try {
      const client = getRedisClient();
      const stringValue = JSON.stringify(value);
      await client.setEx(key, ttlSeconds, stringValue);
      return true;
    } catch (error) {
      logger.error('Redis SET error:', error);
      return false;
    }
  }

  static async del(key) {
    try {
      const client = getRedisClient();
      await client.del(key);
      return true;
    } catch (error) {
      logger.error('Redis DEL error:', error);
      return false;
    }
  }

  static async exists(key) {
    try {
      const client = getRedisClient();
      return await client.exists(key) === 1;
    } catch (error) {
      logger.error('Redis EXISTS error:', error);
      return false;
    }
  }

  static async expire(key, ttlSeconds) {
    try {
      const client = getRedisClient();
      await client.expire(key, ttlSeconds);
      return true;
    } catch (error) {
      logger.error('Redis EXPIRE error:', error);
      return false;
    }
  }

  static async ttl(key) {
    try {
      const client = getRedisClient();
      return await client.ttl(key);
    } catch (error) {
      logger.error('Redis TTL error:', error);
      return -1;
    }
  }

  static async keys(pattern) {
    try {
      const client = getRedisClient();
      return await client.keys(pattern);
    } catch (error) {
      logger.error('Redis KEYS error:', error);
      return [];
    }
  }

  static async flushPattern(pattern) {
    try {
      const client = getRedisClient();
      const keys = await client.keys(pattern);
      if (keys.length > 0) {
        await client.del(keys);
        return keys.length;
      }
      return 0;
    } catch (error) {
      logger.error('Redis FLUSH PATTERN error:', error);
      return 0;
    }
  }

  // Hash operations
  static async hget(key, field) {
    try {
      const client = getRedisClient();
      const value = await client.hGet(key, field);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis HGET error:', error);
      return null;
    }
  }

  static async hset(key, field, value, ttlSeconds = 3600) {
    try {
      const client = getRedisClient();
      const stringValue = JSON.stringify(value);
      await client.hSet(key, field, stringValue);
      await client.expire(key, ttlSeconds);
      return true;
    } catch (error) {
      logger.error('Redis HSET error:', error);
      return false;
    }
  }

  static async hgetall(key) {
    try {
      const client = getRedisClient();
      const hash = await client.hGetAll(key);
      const result = {};
      for (const [field, value] of Object.entries(hash)) {
        try {
          result[field] = JSON.parse(value);
        } catch {
          result[field] = value;
        }
      }
      return result;
    } catch (error) {
      logger.error('Redis HGETALL error:', error);
      return {};
    }
  }

  // List operations
  static async lpush(key, ...values) {
    try {
      const client = getRedisClient();
      const stringValues = values.map(v => JSON.stringify(v));
      return await client.lPush(key, stringValues);
    } catch (error) {
      logger.error('Redis LPUSH error:', error);
      return 0;
    }
  }

  static async rpop(key) {
    try {
      const client = getRedisClient();
      const value = await client.rPop(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      logger.error('Redis RPOP error:', error);
      return null;
    }
  }

  static async lrange(key, start = 0, stop = -1) {
    try {
      const client = getRedisClient();
      const values = await client.lRange(key, start, stop);
      return values.map(v => {
        try {
          return JSON.parse(v);
        } catch {
          return v;
        }
      });
    } catch (error) {
      logger.error('Redis LRANGE error:', error);
      return [];
    }
  }

  // Set operations
  static async sadd(key, ...members) {
    try {
      const client = getRedisClient();
      const stringMembers = members.map(m => JSON.stringify(m));
      return await client.sAdd(key, stringMembers);
    } catch (error) {
      logger.error('Redis SADD error:', error);
      return 0;
    }
  }

  static async smembers(key) {
    try {
      const client = getRedisClient();
      const members = await client.sMembers(key);
      return members.map(m => {
        try {
          return JSON.parse(m);
        } catch {
          return m;
        }
      });
    } catch (error) {
      logger.error('Redis SMEMBERS error:', error);
      return [];
    }
  }

  static async srem(key, ...members) {
    try {
      const client = getRedisClient();
      const stringMembers = members.map(m => JSON.stringify(m));
      return await client.sRem(key, stringMembers);
    } catch (error) {
      logger.error('Redis SREM error:', error);
      return 0;
    }
  }
}

// Session store helper
class RedisSessionStore {
  static generateKey(sessionId) {
    return `session:${sessionId}`;
  }

  static async get(sessionId) {
    const key = this.generateKey(sessionId);
    return await RedisCache.get(key);
  }

  static async set(sessionId, sessionData, ttlSeconds = 86400) { // 24 hours default
    const key = this.generateKey(sessionId);
    return await RedisCache.set(key, sessionData, ttlSeconds);
  }

  static async destroy(sessionId) {
    const key = this.generateKey(sessionId);
    return await RedisCache.del(key);
  }

  static async touch(sessionId, ttlSeconds = 86400) {
    const key = this.generateKey(sessionId);
    return await RedisCache.expire(key, ttlSeconds);
  }
}

// Cleanup on process exit
process.on('beforeExit', async () => {
  await disconnectRedis();
});

module.exports = {
  createRedisClient,
  connectRedis,
  disconnectRedis,
  getRedisClient,
  checkRedisHealth,
  RedisCache,
  RedisSessionStore,
};