const express = require('express');
const router = express.Router();
const {
  register,
  login,
  getMe,
  refresh,
  logout,
  updateProfile,
} = require('../controllers/authController');
const { authenticate, logActivity } = require('../middleware/auth');

// @route   POST /api/auth/register
// @desc    Register new user
// @access  Public
router.post('/register', logActivity('register', 'auth'), register);

// @route   POST /api/auth/login
// @desc    Login user
// @access  Public
router.post('/login', logActivity('login', 'auth'), login);

// @route   POST /api/auth/refresh
// @desc    Refresh access token
// @access  Public
router.post('/refresh', refresh);

// @route   POST /api/auth/logout
// @desc    Logout user
// @access  Private
router.post('/logout', authenticate, logActivity('logout', 'auth'), logout);

// @route   GET /api/auth/me
// @desc    Get current user profile
// @access  Private
router.get('/me', authenticate, getMe);

// @route   PUT /api/auth/profile
// @desc    Update user profile
// @access  Private
router.put('/profile', authenticate, logActivity('update_profile', 'auth'), updateProfile);

module.exports = router;
