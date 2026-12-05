const express = require('express');
const router = express.Router();
const adminAuth = require('../middleware/adminAuth');
const {
  getDoctors,
  getPatients,
  deleteUser,
  toggleClassification,
  getClassificationState,
  assignDoctorToPatient,
  getAdmins,
  changePassword
} = require('../controllers/adminController');

// Define authentication middleware for all routes
const authenticate = adminAuth;

// Get all doctors
router.get('/doctors', authenticate, getDoctors);

// Get all patients
router.get('/patients', authenticate, getPatients);

// Get all admins
router.get('/admins', authenticate, getAdmins);

// Delete a user (doctor, patient, or admin)
router.delete('/:userType/:id', authenticate, deleteUser);

// Toggle classification system
router.post('/toggle-classification', authenticate, toggleClassification);

// Get classification system state
router.get('/classification-state', authenticate, getClassificationState);

// Assign doctor to patient
router.post('/assign-doctor', authenticate, assignDoctorToPatient);

// Change admin password
router.post('/change-password', authenticate, changePassword);

// Add routes to match frontend URLs
router.get('/dashboard/doctors', authenticate, getDoctors);
router.get('/dashboard/patients', authenticate, getPatients);

module.exports = router;
