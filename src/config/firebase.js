// Firebase Admin SDK configuration (optional)
const logger = require('../utils/logger');

let admin = null;

async function initializeFirebase() {
  try {
    // Skip Firebase initialization if credentials are not provided
    if (!process.env.FIREBASE_PROJECT_ID || 
        !process.env.FIREBASE_PRIVATE_KEY || 
        !process.env.FIREBASE_CLIENT_EMAIL) {
      logger.info('🔥 Firebase credentials not provided - push notifications disabled');
      return null;
    }

    admin = require('firebase-admin');

    if (admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        }),
        projectId: process.env.FIREBASE_PROJECT_ID,
      });

      logger.info('🔥 Firebase Admin SDK initialized successfully');
    }

    return admin;
  } catch (error) {
    logger.error('❌ Firebase initialization failed:', error);
    // Don't throw error - app should work without Firebase
    return null;
  }
}

function getFirebaseAdmin() {
  return admin;
}

module.exports = {
  initializeFirebase,
  getFirebaseAdmin,
};