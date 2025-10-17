const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const logger = require('../utils/logger');

const prisma = new PrismaClient();

class SocketService {
  constructor() {
    this.io = null;
    this.connectedUsers = new Map(); // userId -> socket.id
    this.userRooms = new Map(); // userId -> Set of room names
  }

  initialize(server) {
    this.io = new Server(server, {
      cors: {
        origin: process.env.FRONTEND_URL || '*',
        methods: ['GET', 'POST'],
        credentials: true
      },
      transports: ['websocket', 'polling']
    });

    // Authentication middleware
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
        
        if (!token) {
          return next(new Error('Authentication token required'));
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await prisma.user.findUnique({
          where: { id: decoded.userId },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            isActive: true
          }
        });

        if (!user || !user.isActive) {
          return next(new Error('Invalid or inactive user'));
        }

        socket.userId = user.id;
        socket.userRole = user.role;
        socket.userData = user;
        next();
      } catch (error) {
        logger.error('Socket authentication error:', error);
        next(new Error('Authentication failed'));
      }
    });

    this.io.on('connection', (socket) => {
      this.handleConnection(socket);
    });

    logger.info('🔌 Socket.io server initialized');
    return this.io;
  }

  handleConnection(socket) {
    const { userId, userRole, userData } = socket;
    
    logger.info(`👋 User connected: ${userData.email} (${userRole})`, {
      userId,
      socketId: socket.id,
      role: userRole
    });

    // Store connection
    this.connectedUsers.set(userId, socket.id);
    this.userRooms.set(userId, new Set());

    // Join user to their role-based room
    socket.join(`role:${userRole.toLowerCase()}`);
    this.addUserToRoom(userId, `role:${userRole.toLowerCase()}`);

    // Join user to their personal room
    socket.join(`user:${userId}`);
    this.addUserToRoom(userId, `user:${userId}`);

    // Role-specific room joining
    this.joinRoleSpecificRooms(socket);

    // Set up event handlers
    this.setupEventHandlers(socket);

    // Handle disconnection
    socket.on('disconnect', (reason) => {
      this.handleDisconnection(socket, reason);
    });

    // Emit connection success
    socket.emit('connection:success', {
      message: 'Connected successfully',
      user: userData,
      timestamp: new Date().toISOString()
    });
  }

  joinRoleSpecificRooms(socket) {
    const { userId, userRole } = socket;

    switch (userRole) {
      case 'ADMIN':
        // Admins can monitor all activities
        socket.join('admin:monitoring');
        socket.join('system:alerts');
        this.addUserToRoom(userId, 'admin:monitoring');
        this.addUserToRoom(userId, 'system:alerts');
        break;

      case 'FLEET_OWNER':
        // Fleet owners join fleet-specific rooms
        this.joinFleetOwnerRooms(socket);
        break;

      case 'DRIVER':
        // Drivers join vehicle and trip-specific rooms
        this.joinDriverRooms(socket);
        break;

      case 'CLIENT':
        // Clients join shipment tracking rooms
        this.joinClientRooms(socket);
        break;
    }
  }

  async joinFleetOwnerRooms(socket) {
    try {
      const { userId } = socket;
      
      // Get fleet owner's vehicles
      const vehicles = await prisma.vehicle.findMany({
        where: { ownerId: userId },
        select: { id: true, plateNumber: true }
      });

      // Join vehicle rooms
      vehicles.forEach(vehicle => {
        const room = `vehicle:${vehicle.id}`;
        socket.join(room);
        this.addUserToRoom(userId, room);
      });

      // Get active trips for fleet owner's vehicles
      const activeTrips = await prisma.trip.findMany({
        where: {
          vehicle: { ownerId: userId },
          status: { in: ['ASSIGNED', 'IN_PROGRESS', 'EN_ROUTE'] }
        },
        select: { id: true }
      });

      // Join trip rooms
      activeTrips.forEach(trip => {
        const room = `trip:${trip.id}`;
        socket.join(room);
        this.addUserToRoom(userId, room);
      });

    } catch (error) {
      logger.error('Error joining fleet owner rooms:', error);
    }
  }

  async joinDriverRooms(socket) {
    try {
      const { userId } = socket;

      // Get driver's assigned vehicle
      const driver = await prisma.driver.findUnique({
        where: { userId },
        include: {
          assignedVehicle: {
            select: { id: true, plateNumber: true }
          }
        }
      });

      if (driver?.assignedVehicle) {
        const room = `vehicle:${driver.assignedVehicle.id}`;
        socket.join(room);
        this.addUserToRoom(userId, room);
      }

      // Get active trips
      const activeTrips = await prisma.trip.findMany({
        where: {
          driverId: userId,
          status: { in: ['ASSIGNED', 'IN_PROGRESS', 'EN_ROUTE'] }
        },
        select: { id: true }
      });

      // Join trip rooms
      activeTrips.forEach(trip => {
        const room = `trip:${trip.id}`;
        socket.join(room);
        this.addUserToRoom(userId, room);
      });

    } catch (error) {
      logger.error('Error joining driver rooms:', error);
    }
  }

  async joinClientRooms(socket) {
    try {
      const { userId } = socket;

      // Get client's active shipments
      const shipments = await prisma.shipment.findMany({
        where: {
          clientId: userId,
          status: { notIn: ['DELIVERED', 'CANCELLED'] }
        },
        select: { id: true, tripId: true }
      });

      // Join shipment and trip tracking rooms
      shipments.forEach(shipment => {
        socket.join(`shipment:${shipment.id}`);
        this.addUserToRoom(userId, `shipment:${shipment.id}`);
        
        if (shipment.tripId) {
          socket.join(`trip:${shipment.tripId}`);
          this.addUserToRoom(userId, `trip:${shipment.tripId}`);
        }
      });

    } catch (error) {
      logger.error('Error joining client rooms:', error);
    }
  }

  setupEventHandlers(socket) {
    // Location tracking for drivers and vehicles
    socket.on('location:update', (data) => {
      this.handleLocationUpdate(socket, data);
    });

    // Trip status updates
    socket.on('trip:status_update', (data) => {
      this.handleTripStatusUpdate(socket, data);
    });

    // Real-time messaging
    socket.on('message:send', (data) => {
      this.handleMessage(socket, data);
    });

    // Emergency alerts
    socket.on('emergency:alert', (data) => {
      this.handleEmergencyAlert(socket, data);
    });

    // Join/leave room requests
    socket.on('room:join', (data) => {
      this.handleJoinRoom(socket, data);
    });

    socket.on('room:leave', (data) => {
      this.handleLeaveRoom(socket, data);
    });

    // Typing indicators
    socket.on('typing:start', (data) => {
      socket.to(data.room).emit('typing:user_start', {
        userId: socket.userId,
        user: socket.userData.firstName
      });
    });

    socket.on('typing:stop', (data) => {
      socket.to(data.room).emit('typing:user_stop', {
        userId: socket.userId
      });
    });
  }

  handleLocationUpdate(socket, data) {
    const { latitude, longitude, speed, heading, accuracy } = data;
    const { userId, userRole } = socket;

    if (userRole !== 'DRIVER') {
      return socket.emit('error', { message: 'Only drivers can send location updates' });
    }

    // Broadcast to relevant rooms (vehicle, trips, fleet owners, clients)
    if (socket.rooms) {
      socket.rooms.forEach(room => {
        if (room.startsWith('vehicle:') || room.startsWith('trip:')) {
          socket.to(room).emit('location:updated', {
            userId,
            user: socket.userData,
            location: { latitude, longitude, speed, heading, accuracy },
            timestamp: new Date().toISOString()
          });
        }
      });
    }

    // Store location in database (you might want to implement this)
    logger.info(`📍 Location update from driver ${userId}:`, { latitude, longitude, speed });
  }

  handleTripStatusUpdate(socket, data) {
    const { tripId, status, location, notes } = data;
    const { userId, userData } = socket;

    // Broadcast to trip room
    this.io.to(`trip:${tripId}`).emit('trip:status_updated', {
      tripId,
      status,
      location,
      notes,
      updatedBy: userData,
      timestamp: new Date().toISOString()
    });

    logger.info(`🚛 Trip ${tripId} status updated to ${status} by user ${userId}`);
  }

  handleMessage(socket, data) {
    const { room, message, type = 'text' } = data;
    const { userId, userData } = socket;

    // Validate user can send to this room
    if (!socket.rooms.has(room)) {
      return socket.emit('error', { message: 'Not authorized to send messages to this room' });
    }

    const messageData = {
      id: Date.now().toString(),
      room,
      message,
      type,
      sender: userData,
      timestamp: new Date().toISOString()
    };

    // Broadcast to room (excluding sender)
    socket.to(room).emit('message:received', messageData);

    // Send confirmation to sender
    socket.emit('message:sent', messageData);

    logger.info(`💬 Message sent in room ${room} by ${userData.email}`);
  }

  handleEmergencyAlert(socket, data) {
    const { type, message, location } = data;
    const { userId, userData, userRole } = socket;

    const alertData = {
      id: Date.now().toString(),
      type,
      message,
      location,
      user: userData,
      timestamp: new Date().toISOString()
    };

    // Send to admins and fleet owners
    this.io.to('admin:monitoring').emit('emergency:alert', alertData);
    this.io.to('role:fleet_owner').emit('emergency:alert', alertData);

    // Log the emergency
    logger.error(`🚨 EMERGENCY ALERT from ${userData.email} (${userRole}):`, alertData);
  }

  handleJoinRoom(socket, data) {
    const { room } = data;
    const { userId, userRole } = socket;

    // Validate room access based on user role and permissions
    if (this.canJoinRoom(userId, userRole, room)) {
      socket.join(room);
      this.addUserToRoom(userId, room);
      socket.emit('room:joined', { room });
      logger.info(`User ${userId} joined room ${room}`);
    } else {
      socket.emit('error', { message: 'Not authorized to join this room' });
    }
  }

  handleLeaveRoom(socket, data) {
    const { room } = data;
    const { userId } = socket;

    socket.leave(room);
    this.removeUserFromRoom(userId, room);
    socket.emit('room:left', { room });
    logger.info(`User ${userId} left room ${room}`);
  }

  handleDisconnection(socket, reason) {
    const { userId, userData } = socket;
    
    logger.info(`👋 User disconnected: ${userData.email}`, {
      userId,
      socketId: socket.id,
      reason
    });

    // Clean up user data
    this.connectedUsers.delete(userId);
    this.userRooms.delete(userId);
  }

  // Helper methods
  addUserToRoom(userId, room) {
    if (!this.userRooms.has(userId)) {
      this.userRooms.set(userId, new Set());
    }
    this.userRooms.get(userId).add(room);
  }

  removeUserFromRoom(userId, room) {
    if (this.userRooms.has(userId)) {
      this.userRooms.get(userId).delete(room);
    }
  }

  canJoinRoom(userId, userRole, room) {
    // Implement room access control logic
    if (userRole === 'ADMIN') return true;
    
    // Add more specific room access rules here
    if (room.startsWith('user:') && room === `user:${userId}`) return true;
    if (room.startsWith('role:') && room === `role:${userRole.toLowerCase()}`) return true;
    
    return false;
  }

  // Public methods for emitting events
  emitToUser(userId, event, data) {
    const socketId = this.connectedUsers.get(userId);
    if (socketId) {
      this.io.to(socketId).emit(event, data);
      return true;
    }
    return false;
  }

  emitToRoom(room, event, data) {
    this.io.to(room).emit(event, data);
  }

  emitToRole(role, event, data) {
    this.io.to(`role:${role.toLowerCase()}`).emit(event, data);
  }

  getConnectedUsers() {
    return Array.from(this.connectedUsers.keys());
  }

  getUserRooms(userId) {
    return Array.from(this.userRooms.get(userId) || []);
  }
}

module.exports = new SocketService();