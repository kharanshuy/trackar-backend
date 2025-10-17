const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...');

  // Hash password for all users
  const hashedPassword = await bcrypt.hash('password123', 12);

  // Create Admin User
  const adminUser = await prisma.user.create({
    data: {
      email: 'admin@fleetmanagement.com',
      password: hashedPassword,
      firstName: 'Admin',
      lastName: 'User',
      phone: '+1234567890',
      role: 'ADMIN',
      isActive: true,
    },
  });

  console.log('✅ Created Admin user');

  // Create Fleet Owner User
  const fleetOwnerUser = await prisma.user.create({
    data: {
      email: 'owner@fleetmanagement.com',
      password: hashedPassword,
      firstName: 'Fleet',
      lastName: 'Owner',
      phone: '+1234567891',
      role: 'FLEET_OWNER',
      isActive: true,
    },
  });

  console.log('✅ Created Fleet Owner user');

  // Create Client User
  const clientUser = await prisma.user.create({
    data: {
      email: 'client@example.com',
      password: hashedPassword,
      firstName: 'John',
      lastName: 'Client',
      phone: '+1234567892',
      role: 'CLIENT',
      isActive: true,
      clientProfile: {
        create: {
          companyName: 'ABC Logistics Inc.',
          address: '123 Business Ave, New York, NY 10001',
          subscriptionTier: 'premium',
          contractStart: new Date('2024-01-01'),
          contractEnd: new Date('2024-12-31'),
          billingAddress: '123 Business Ave, New York, NY 10001',
          taxId: 'TAX123456789',
          contactPerson: 'John Client',
          website: 'https://abclogistics.com',
          industry: 'E-commerce',
        },
      },
    },
    include: {
      clientProfile: true,
    },
  });

  console.log('✅ Created Client user with profile');

  // Create Driver Users
  const driverUser1 = await prisma.user.create({
    data: {
      email: 'driver1@fleetmanagement.com',
      password: hashedPassword,
      firstName: 'Mike',
      lastName: 'Driver',
      phone: '+1234567893',
      role: 'DRIVER',
      isActive: true,
      driverProfile: {
        create: {
          licenseNumber: 'DL123456789',
          licenseExpiry: new Date('2025-12-31'),
          licenseType: 'commercial',
          rating: 4.8,
          totalTrips: 156,
          onTimeDelivery: 95.5,
          safetyScore: 98.2,
          isAvailable: true,
          emergencyContact: 'Jane Driver',
          emergencyPhone: '+1234567894',
          address: '456 Driver St, Los Angeles, CA 90001',
          dateOfBirth: new Date('1985-05-15'),
          hireDate: new Date('2023-06-01'),
        },
      },
    },
    include: {
      driverProfile: true,
    },
  });

  const driverUser2 = await prisma.user.create({
    data: {
      email: 'driver2@fleetmanagement.com',
      password: hashedPassword,
      firstName: 'Sarah',
      lastName: 'Wilson',
      phone: '+1234567895',
      role: 'DRIVER',
      isActive: true,
      driverProfile: {
        create: {
          licenseNumber: 'DL987654321',
          licenseExpiry: new Date('2026-06-30'),
          licenseType: 'commercial',
          rating: 4.9,
          totalTrips: 203,
          onTimeDelivery: 97.8,
          safetyScore: 99.1,
          isAvailable: true,
          emergencyContact: 'Tom Wilson',
          emergencyPhone: '+1234567896',
          address: '789 Transport Blvd, Chicago, IL 60601',
          dateOfBirth: new Date('1990-08-20'),
          hireDate: new Date('2023-03-15'),
        },
      },
    },
    include: {
      driverProfile: true,
    },
  });

  console.log('✅ Created Driver users with profiles');

  // Create Vehicles
  const vehicles = await Promise.all([
    prisma.vehicle.create({
      data: {
        plateNumber: 'FL-001-TX',
        model: 'Sprinter',
        make: 'Mercedes',
        year: 2022,
        status: 'ACTIVE',
        ownerId: fleetOwnerUser.id,
        gpsDeviceId: 'GPS001',
        registrationExp: new Date('2025-03-15'),
        insuranceExp: new Date('2025-01-20'),
        lastMaintenance: new Date('2024-01-01'),
        nextMaintenance: new Date('2024-04-01'),
        mileage: 45000,
        fuelType: 'Diesel',
        fuelCapacity: 68,
        cargoCapacity: 3500,
        color: 'White',
        vin: '1FTFW1ET0DFC12345',
        engineNumber: 'ENG123456',
        chassisNumber: 'CHA123456',
      },
    }),
    prisma.vehicle.create({
      data: {
        plateNumber: 'FL-002-TX',
        model: 'Transit',
        make: 'Ford',
        year: 2021,
        status: 'ACTIVE',
        ownerId: fleetOwnerUser.id,
        gpsDeviceId: 'GPS002',
        registrationExp: new Date('2025-05-10'),
        insuranceExp: new Date('2025-02-15'),
        lastMaintenance: new Date('2024-01-15'),
        nextMaintenance: new Date('2024-04-15'),
        mileage: 38000,
        fuelType: 'Gasoline',
        fuelCapacity: 75,
        cargoCapacity: 2800,
        color: 'Blue',
        vin: '1FTBW2CM5MKB12345',
        engineNumber: 'ENG789012',
        chassisNumber: 'CHA789012',
      },
    }),
    prisma.vehicle.create({
      data: {
        plateNumber: 'FL-003-TX',
        model: 'ProMaster',
        make: 'Ram',
        year: 2023,
        status: 'IDLE',
        ownerId: fleetOwnerUser.id,
        gpsDeviceId: 'GPS003',
        registrationExp: new Date('2025-08-20'),
        insuranceExp: new Date('2025-03-10'),
        lastMaintenance: new Date('2024-01-20'),
        nextMaintenance: new Date('2024-05-20'),
        mileage: 12000,
        fuelType: 'Gasoline',
        fuelCapacity: 87,
        cargoCapacity: 4100,
        color: 'Gray',
        vin: '3C6TRVAG6NE123456',
        engineNumber: 'ENG345678',
        chassisNumber: 'CHA345678',
      },
    }),
  ]);

  console.log('✅ Created vehicles');

  // Create some sample locations for vehicles
  await Promise.all([
    prisma.location.create({
      data: {
        vehicleId: vehicles[0].id,
        latitude: 40.7128,
        longitude: -74.0060,
        speed: 45.5,
        heading: 90,
        accuracy: 5,
        address: 'New York, NY',
      },
    }),
    prisma.location.create({
      data: {
        vehicleId: vehicles[1].id,
        latitude: 34.0522,
        longitude: -118.2437,
        speed: 0,
        heading: 0,
        accuracy: 3,
        address: 'Los Angeles, CA',
      },
    }),
  ]);

  console.log('✅ Created vehicle locations');

  // Create Shipments
  const shipments = await Promise.all([
    prisma.shipment.create({
      data: {
        clientId: clientUser.clientProfile.id,
        driverId: driverUser1.driverProfile.id,
        vehicleId: vehicles[0].id,
        status: 'IN_TRANSIT',
        trackingNumber: 'TRK001234567',
        pickupAddress: '123 Pickup St, New York, NY 10001',
        pickupLat: 40.7589,
        pickupLng: -73.9851,
        deliveryAddress: '456 Delivery Ave, Boston, MA 02101',
        deliveryLat: 42.3601,
        deliveryLng: -71.0589,
        scheduledPickup: new Date('2024-01-15T09:00:00Z'),
        scheduledDelivery: new Date('2024-01-15T17:00:00Z'),
        actualPickup: new Date('2024-01-15T09:15:00Z'),
        cargo: 'Electronics',
        cargoType: 'Fragile',
        weight: 250.5,
        volume: 2.5,
        price: 450.00,
        distance: 215.8,
        estimatedTime: 300,
        priorityLevel: 2,
        notes: 'Handle with care - fragile electronics',
        specialInstructions: 'Delivery to loading dock B',
      },
    }),
    prisma.shipment.create({
      data: {
        clientId: clientUser.clientProfile.id,
        driverId: driverUser2.driverProfile.id,
        vehicleId: vehicles[1].id,
        status: 'DELIVERED',
        trackingNumber: 'TRK001234568',
        pickupAddress: '789 Warehouse Rd, Chicago, IL 60601',
        pickupLat: 41.8781,
        pickupLng: -87.6298,
        deliveryAddress: '321 Customer St, Detroit, MI 48201',
        deliveryLat: 42.3314,
        deliveryLng: -83.0458,
        scheduledPickup: new Date('2024-01-10T08:00:00Z'),
        scheduledDelivery: new Date('2024-01-10T14:00:00Z'),
        actualPickup: new Date('2024-01-10T07:55:00Z'),
        actualDelivery: new Date('2024-01-10T13:45:00Z'),
        cargo: 'Automotive Parts',
        cargoType: 'Industrial',
        weight: 450.0,
        volume: 5.2,
        price: 320.00,
        distance: 283.4,
        estimatedTime: 360,
        actualTime: 345,
        customerRating: 5.0,
        driverRating: 4.8,
        priorityLevel: 1,
        signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
        proofOfDelivery: 'https://example.com/pod/12345.jpg',
      },
    }),
    prisma.shipment.create({
      data: {
        clientId: clientUser.clientProfile.id,
        status: 'PENDING',
        trackingNumber: 'TRK001234569',
        pickupAddress: '555 Origin Plaza, Miami, FL 33101',
        pickupLat: 25.7617,
        pickupLng: -80.1918,
        deliveryAddress: '777 Destination Blvd, Orlando, FL 32801',
        deliveryLat: 28.5383,
        deliveryLng: -81.3792,
        scheduledPickup: new Date('2024-01-20T10:00:00Z'),
        scheduledDelivery: new Date('2024-01-20T16:00:00Z'),
        cargo: 'Medical Supplies',
        cargoType: 'Healthcare',
        weight: 125.0,
        volume: 1.8,
        price: 280.00,
        distance: 235.2,
        estimatedTime: 240,
        priorityLevel: 3,
        notes: 'Temperature sensitive - keep cool',
        specialInstructions: 'Requires signature and ID verification',
      },
    }),
  ]);

  console.log('✅ Created shipments');

  // Create Maintenance Records
  await Promise.all([
    prisma.maintenance.create({
      data: {
        vehicleId: vehicles[0].id,
        type: 'Oil Change',
        category: 'routine',
        description: 'Regular oil change and filter replacement',
        cost: 85.50,
        scheduledDate: new Date('2024-01-01'),
        completedDate: new Date('2024-01-01'),
        status: 'COMPLETED',
        mechanic: 'Bob Smith',
        serviceProvider: 'Quick Lube Pro',
        odometer: 45000,
        notes: 'Used synthetic oil as recommended',
        nextDue: new Date('2024-04-01'),
        partsUsed: 'Oil filter, 6qt synthetic oil',
        laborHours: 1.0,
      },
    }),
    prisma.maintenance.create({
      data: {
        vehicleId: vehicles[1].id,
        type: 'Brake Inspection',
        category: 'safety',
        description: 'Comprehensive brake system inspection',
        cost: 150.00,
        scheduledDate: new Date('2024-02-01'),
        status: 'SCHEDULED',
        mechanic: 'Alice Johnson',
        serviceProvider: 'Fleet Maintenance Co',
        notes: 'Check brake pads, rotors, and fluid',
        nextDue: new Date('2024-08-01'),
      },
    }),
  ]);

  console.log('✅ Created maintenance records');

  // Create Fuel Records
  await Promise.all([
    prisma.fuelRecord.create({
      data: {
        vehicleId: vehicles[0].id,
        amount: 65.5,
        cost: 234.30,
        pricePerLiter: 3.58,
        odometer: 44850,
        fuelType: 'Diesel',
        location: 'Shell Station - Highway 95',
        attendant: 'Station 3',
        date: new Date('2024-01-10'),
      },
    }),
    prisma.fuelRecord.create({
      data: {
        vehicleId: vehicles[1].id,
        amount: 70.2,
        cost: 245.70,
        pricePerLiter: 3.50,
        odometer: 37800,
        fuelType: 'Gasoline',
        location: 'BP Station - Main Street',
        attendant: 'Pump 5',
        date: new Date('2024-01-12'),
      },
    }),
  ]);

  console.log('✅ Created fuel records');

  // Create Invoices
  await Promise.all([
    prisma.invoice.create({
      data: {
        clientId: clientUser.clientProfile.id,
        invoiceNumber: 'INV-2024-001',
        amount: 1050.00,
        taxAmount: 105.00,
        totalAmount: 1155.00,
        currency: 'USD',
        period: 'January 2024',
        status: 'PAID',
        dueDate: new Date('2024-02-15'),
        paidDate: new Date('2024-02-10'),
        description: 'Monthly delivery services',
        items: JSON.stringify([
          {
            description: 'Delivery Service - 3 shipments',
            quantity: 3,
            unitPrice: 350.00,
            total: 1050.00
          }
        ]),
        paymentMethod: 'Bank Transfer',
        paymentReference: 'TXN123456789',
      },
    }),
    prisma.invoice.create({
      data: {
        clientId: clientUser.clientProfile.id,
        invoiceNumber: 'INV-2024-002',
        amount: 850.00,
        taxAmount: 85.00,
        totalAmount: 935.00,
        currency: 'USD',
        period: 'February 2024',
        status: 'PENDING',
        dueDate: new Date('2024-03-15'),
        description: 'Monthly delivery services',
        items: JSON.stringify([
          {
            description: 'Delivery Service - 2 shipments',
            quantity: 2,
            unitPrice: 425.00,
            total: 850.00
          }
        ]),
      },
    }),
  ]);

  console.log('✅ Created invoices');

  // Create Support Tickets
  await Promise.all([
    prisma.ticket.create({
      data: {
        userId: clientUser.id,
        priority: 'MEDIUM',
        status: 'RESOLVED',
        category: 'delivery',
        subject: 'Delayed delivery notification',
        description: 'The delivery for tracking number TRK001234567 was delayed by 30 minutes. Please investigate.',
        assignedTo: adminUser.id,
        resolution: 'Driver encountered unexpected traffic. Customer was notified and compensated with 10% discount on next delivery.',
        resolvedAt: new Date('2024-01-16'),
      },
    }),
    prisma.ticket.create({
      data: {
        userId: driverUser1.id,
        priority: 'LOW',
        status: 'OPEN',
        category: 'technical',
        subject: 'Mobile app GPS issue',
        description: 'The GPS tracking in the mobile app sometimes shows incorrect location. It happens mostly in downtown areas.',
        assignedTo: adminUser.id,
      },
    }),
  ]);

  console.log('✅ Created support tickets');

  // Create Notifications
  await Promise.all([
    prisma.notification.create({
      data: {
        userId: clientUser.id,
        type: 'delivery_status',
        title: 'Shipment Delivered',
        message: 'Your shipment TRK001234568 has been successfully delivered.',
        isRead: false,
        data: JSON.stringify({
          shipmentId: shipments[1].id,
          trackingNumber: 'TRK001234568'
        }),
        priority: 2,
      },
    }),
    prisma.notification.create({
      data: {
        userId: driverUser1.id,
        type: 'maintenance_reminder',
        title: 'Vehicle Maintenance Due',
        message: 'Vehicle FL-001-TX is due for scheduled maintenance on April 1st.',
        isRead: false,
        data: JSON.stringify({
          vehicleId: vehicles[0].id,
          plateNumber: 'FL-001-TX',
          maintenanceDate: '2024-04-01'
        }),
        priority: 1,
      },
    }),
  ]);

  console.log('✅ Created notifications');

  // Create Driver Earnings
  await Promise.all([
    prisma.earning.create({
      data: {
        driverId: driverUser1.driverProfile.id,
        amount: 450.00,
        type: 'delivery_fee',
        category: 'delivery',
        description: 'Delivery fee for shipment TRK001234567',
        reference: shipments[0].id,
        taxDeducted: 45.00,
        netAmount: 405.00,
        date: new Date('2024-01-15'),
      },
    }),
    prisma.earning.create({
      data: {
        driverId: driverUser2.driverProfile.id,
        amount: 320.00,
        type: 'delivery_fee',
        category: 'delivery',
        description: 'Delivery fee for shipment TRK001234568',
        reference: shipments[1].id,
        taxDeducted: 32.00,
        netAmount: 288.00,
        date: new Date('2024-01-10'),
      },
    }),
    prisma.earning.create({
      data: {
        driverId: driverUser1.driverProfile.id,
        amount: 50.00,
        type: 'bonus',
        category: 'performance',
        description: 'On-time delivery bonus',
        taxDeducted: 5.00,
        netAmount: 45.00,
        date: new Date('2024-01-15'),
      },
    }),
  ]);

  console.log('✅ Created driver earnings');

  // Create System Configuration
  await Promise.all([
    prisma.systemConfig.create({
      data: {
        key: 'app_version',
        value: '1.0.0',
        description: 'Current application version',
        category: 'general',
        isPublic: true,
      },
    }),
    prisma.systemConfig.create({
      data: {
        key: 'maintenance_reminder_days',
        value: '7',
        description: 'Days before maintenance due to send reminder',
        category: 'maintenance',
        isPublic: false,
      },
    }),
    prisma.systemConfig.create({
      data: {
        key: 'default_fuel_efficiency',
        value: '8.5',
        description: 'Default fuel efficiency in L/100km',
        category: 'vehicle',
        isPublic: false,
      },
    }),
  ]);

  console.log('✅ Created system configuration');

  // Create Geofences
  await Promise.all([
    prisma.geofence.create({
      data: {
        name: 'NYC Warehouse District',
        description: 'Main warehouse and distribution center in New York',
        type: 'circular',
        centerLat: 40.7589,
        centerLng: -73.9851,
        radius: 500, // 500 meters
        isActive: true,
        alertOnEnter: true,
        alertOnExit: true,
      },
    }),
    prisma.geofence.create({
      data: {
        name: 'Chicago Distribution Hub',
        description: 'Primary distribution hub for Midwest operations',
        type: 'circular',
        centerLat: 41.8781,
        centerLng: -87.6298,
        radius: 750, // 750 meters
        isActive: true,
        alertOnEnter: true,
        alertOnExit: false,
      },
    }),
  ]);

  console.log('✅ Created geofences');

  // Create Routes
  await Promise.all([
    prisma.route.create({
      data: {
        name: 'NY to Boston Express',
        description: 'Primary route from New York to Boston via I-95',
        startLocation: 'New York, NY',
        endLocation: 'Boston, MA',
        waypoints: JSON.stringify([
          { lat: 40.7589, lng: -73.9851, name: 'NYC Warehouse' },
          { lat: 41.0582, lng: -73.5391, name: 'Rest Stop - Stamford' },
          { lat: 42.3601, lng: -71.0589, name: 'Boston Delivery Center' }
        ]),
        distance: 215.8,
        estimatedTime: 300, // 5 hours
        tollCost: 18.50,
        fuelCost: 45.20,
        isOptimized: true,
        trafficPattern: JSON.stringify({
          morning: 'heavy',
          afternoon: 'moderate',
          evening: 'light',
          weekend: 'light'
        }),
      },
    }),
    prisma.route.create({
      data: {
        name: 'Chicago to Detroit Corridor',
        description: 'Industrial corridor route for automotive deliveries',
        startLocation: 'Chicago, IL',
        endLocation: 'Detroit, MI',
        waypoints: JSON.stringify([
          { lat: 41.8781, lng: -87.6298, name: 'Chicago Hub' },
          { lat: 42.0111, lng: -85.6531, name: 'Kalamazoo Rest Area' },
          { lat: 42.3314, lng: -83.0458, name: 'Detroit Industrial' }
        ]),
        distance: 283.4,
        estimatedTime: 360, // 6 hours
        tollCost: 12.75,
        fuelCost: 52.30,
        isOptimized: false,
      },
    }),
  ]);

  console.log('✅ Created routes');

  console.log('🎉 Database seeding completed successfully!');
  console.log('');
  console.log('📧 Login credentials:');
  console.log('Admin: admin@fleetmanagement.com / password123');
  console.log('Fleet Owner: owner@fleetmanagement.com / password123');
  console.log('Client: client@example.com / password123');
  console.log('Driver 1: driver1@fleetmanagement.com / password123');
  console.log('Driver 2: driver2@fleetmanagement.com / password123');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });