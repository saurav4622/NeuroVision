const express = require('express');
const router = express.Router();
const sessionAuth = require('../middleware/sessionAuth');
const requireRole = require('../middleware/requireRole');
const {
    getDoctorDashboard,
    getPatientDetails,
    updatePatientDetails,
    getAssignedPatients,
    getPatientsByCategory,
    getPatientReports,
    updatePatientReport,
    getAppointments,
    updateAppointmentStatus,
    getPatientAppointments
} = require('../controllers/doctorController');

const doctorOnly = [sessionAuth, requireRole('doctor')];

// Doctor dashboard stats
router.get('/dashboard', ...doctorOnly, getDoctorDashboard);

// Get single patient details and update
router.get('/patient/:patientId', ...doctorOnly, getPatientDetails);
router.post('/patient/:patientId/update', ...doctorOnly, updatePatientDetails);

// Get all patients assigned to the doctor
router.get('/patients', ...doctorOnly, getAssignedPatients);

// Get patients categorized by classification
router.get('/patients/by-category', ...doctorOnly, getPatientsByCategory);

// Get all reports for a specific patient
router.get('/patients/:patientId/reports', ...doctorOnly, getPatientReports);

// Update a report
router.put('/reports/:reportId', ...doctorOnly, updatePatientReport);

// Get all appointments for the logged-in doctor (optionally filter by date)
router.get('/appointments', ...doctorOnly, getAppointments);

// Get all appointments for the logged-in patient
router.get('/appointments/patient', sessionAuth, requireRole('patient', 'doctor'), getPatientAppointments);

// Update appointment status (approve/deny/complete)
router.put('/appointments/:appointmentId/status', ...doctorOnly, updateAppointmentStatus);

module.exports = router;
