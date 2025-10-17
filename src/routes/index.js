// Routes index file
const express = require('express');
const { authenticate, requireAdminOrFleetOwner } = require('../middleware/auth');
const {
  getVehicles,
  getVehicle,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getVehicleStats,
} = require('../controllers/vehicleController');

// Helper function to create placeholder routes
function createPlaceholderRouter(routeName) {
  const router = express.Router();
  
  router.get('/', (req, res) => {
    res.json({ 
      message: `${routeName} endpoints - coming soon`,
      available: true,
      timestamp: new Date().toISOString()
    });
  });
  
  return router;
}

// Create vehicle router with actual functionality
function createVehicleRouter() {
  const router = express.Router();
  
  // All vehicle routes require authentication
  router.use(authenticate);
  
  // GET /api/vehicles/stats - Get vehicle statistics
  router.get('/stats', requireAdminOrFleetOwner, getVehicleStats);
  
  // GET /api/vehicles - Get all vehicles
  router.get('/', requireAdminOrFleetOwner, getVehicles);
  
  // POST /api/vehicles - Create new vehicle
  router.post('/', requireAdminOrFleetOwner, createVehicle);
  
  // GET /api/vehicles/:id - Get single vehicle
  router.get('/:id', getVehicle);
  
  // PUT /api/vehicles/:id - Update vehicle
  router.put('/:id', requireAdminOrFleetOwner, updateVehicle);
  
  // DELETE /api/vehicles/:id - Delete vehicle
  router.delete('/:id', requireAdminOrFleetOwner, deleteVehicle);
  
  return router;
}

// Create and export all route modules
module.exports = {
  users: createPlaceholderRouter('Users'),
  vehicles: createVehicleRouter(),
  drivers: createPlaceholderRouter('Drivers'),
  shipments: createPlaceholderRouter('Shipments'),
  clients: createPlaceholderRouter('Clients'),
  tracking: createPlaceholderRouter('Tracking'),
  maintenance: createPlaceholderRouter('Maintenance'),
  tickets: createPlaceholderRouter('Tickets'),
  invoices: createPlaceholderRouter('Invoices'),
  analytics: createPlaceholderRouter('Analytics'),
};
