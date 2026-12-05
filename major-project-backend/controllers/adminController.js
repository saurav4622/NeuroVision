const User = require('../models/User');
const mongoose = require('mongoose');
const SystemConfig = require('../models/SystemConfig');
const Appointment = require('../models/Appointment');
const Report = require('../models/Report');
const bcrypt = require('bcryptjs');
const Session = require('../models/Session');
const { validatePasswordStrength } = require('../middleware/validation');

const ALLOWED_SORT_FIELDS = ['createdAt', 'name', 'email'];
const getSafeSort = (raw) => (ALLOWED_SORT_FIELDS.includes(raw) ? raw : 'createdAt');
const getPagination = (query) => {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
    return { page, limit, skip: (page - 1) * limit };
};

// Initialize system configuration once MongoDB is connected
function initializeSystemConfig() {
  mongoose.connection.once('open', async () => {
    try {
      const config = await SystemConfig.findOne({ key: 'classificationEnabled' });
      if (!config) {
        await new SystemConfig({
          key: 'classificationEnabled',
          value: true,
          description: 'Controls whether the classification system is enabled'
        }).save();
        console.log('Classification system config initialized');
      }
    } catch (error) {
      console.error('Error initializing system config:', error);
    }
  });
}
initializeSystemConfig();

// Get all doctors (optionally sorted & paginated)
exports.getDoctors = async (req, res) => {
    try {
        const sort = getSafeSort(req.query.sort);
        const { skip, limit } = getPagination(req.query);
        const doctors = await User.find({ role: 'doctor' })
            .select('-password -resetToken -resetTokenExpiry -emailVerificationOTP -otpExpiry -googleId')
            .sort({ [sort]: 1 })
            .skip(skip)
            .limit(limit)
            .lean();
        res.json(doctors);
    } catch (error) {
        console.error('Error fetching doctors:', error);
        res.status(500).json({ error: 'Failed to fetch doctors' });
    }
};

// Get all patients (optionally sorted & paginated)
exports.getPatients = async (req, res) => {
    try {
        const sort = getSafeSort(req.query.sort);
        const { skip, limit } = getPagination(req.query);
        const patients = await User.find({ role: 'patient' })
            .select('-password -resetToken -resetTokenExpiry -emailVerificationOTP -otpExpiry -googleId')
            .sort({ [sort]: 1 })
            .skip(skip)
            .limit(limit)
            .lean();
        // For each patient, get latest report and attach classificationType
        const patientIds = patients.map(p => p._id);
        const latestReports = await Report.aggregate([
            { $match: { patient: { $in: patientIds } } },
            { $sort: { createdAt: -1 } },
            { $group: { _id: '$patient', classification: { $first: '$classification' } } }
        ]);
        const reportMap = {};
        latestReports.forEach(r => { reportMap[r._id.toString()] = r.classification; });
        const patientsWithClassification = patients.map(p => ({
            ...p,
            patientInfo: {
                ...p.patientInfo,
                classificationType: reportMap[p._id.toString()] || 'N/A'
            }
        }));
        res.json(patientsWithClassification);
    } catch (error) {
        console.error('Error fetching patients:', error);
        res.status(500).json({ error: 'Failed to fetch patients' });
    }
};

// Delete user (hardened: no self-delete, role check, last-admin guard, cascade cleanup)
exports.deleteUser = async (req, res) => {
    try {
        const { userType, id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ error: 'Invalid user ID' });
        }

        if (req.user && String(req.user._id) === String(id)) {
            return res.status(400).json({ error: 'Cannot delete your own account' });
        }

        const targetUser = await User.findById(id);
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found' });
        }

        if (userType && targetUser.role !== userType) {
            return res.status(400).json({ error: `User role mismatch: expected ${userType}, got ${targetUser.role}` });
        }

        if (targetUser.role === 'admin') {
            const activeAdminCount = await User.countDocuments({
                role: 'admin',
                $or: [{ status: 'active' }, { status: { $exists: false } }]
            });
            if (activeAdminCount <= 1) {
                return res.status(400).json({ error: 'Cannot delete the last admin' });
            }
        }

        // Revoke all sessions immediately
        await Session.updateMany({ userId: id }, { isValid: false });

        // Clean up doctor/patient assignment links on other users
        await Promise.all([
            User.updateMany({ assignedDoctor: id }, { $unset: { assignedDoctor: '' } }),
            User.updateMany({ assignedPatients: id }, { $pull: { assignedPatients: id } }),
            Appointment.deleteMany({ $or: [{ patient: id }, { doctor: id }] }),
            targetUser.role === 'patient'
                ? Report.deleteMany({ patient: id })
                : Promise.all([
                    Report.updateMany({ doctor: id }, { $unset: { doctor: '' } }),
                    Report.updateMany({ reviewedBy: id }, { $unset: { reviewedBy: '' } })
                ])
        ]);

        const deletedUser = await User.findByIdAndDelete(id);

        res.json({
            message: 'User deleted successfully',
            deletedUser: {
                id: deletedUser._id,
                name: deletedUser.name,
                email: deletedUser.email,
                role: deletedUser.role
            }
        });
    } catch (error) {
        console.error('Error deleting user:', error);
        res.status(500).json({ error: 'Failed to delete user' });
    }
};

// Toggle classification
exports.toggleClassification = async (req, res) => {
    try {
        const config = await SystemConfig.findOne({ key: 'classificationEnabled' });
        if (!config) {
            return res.status(500).json({ error: 'System configuration not found' });
        }

        config.value = !config.value;
        await config.save();

        res.json({ classificationEnabled: config.value });
    } catch (error) {
        console.error('Error toggling classification:', error);
        res.status(500).json({ error: 'Failed to toggle classification' });
    }
};

// Assign doctor to patient and create appointment
exports.assignDoctorToPatient = async (req, res) => {
    try {
        const { doctorId, patientId, appointmentDate } = req.body;
        if (!doctorId || !patientId || !appointmentDate) {
            return res.status(400).json({ error: 'Doctor ID, Patient ID, and appointment date are required' });
        }
        // Verify doctor exists and is a doctor
        const doctor = await User.findOne({ _id: doctorId, role: 'doctor' });
        if (!doctor) {
            return res.status(404).json({ error: 'Doctor not found' });
        }
        // Verify patient exists and is a patient
        const patient = await User.findOne({ _id: patientId, role: 'patient' });
        if (!patient) {
            return res.status(404).json({ error: 'Patient not found' });
        }
        // Update patient with assigned doctor
        patient.assignedDoctor = doctorId;
        await patient.save();
        // Add patient to doctor's assigned patients
        if (!doctor.assignedPatients) {
            doctor.assignedPatients = [];
        }
        if (!doctor.assignedPatients.includes(patientId)) {
            doctor.assignedPatients.push(patientId);
            await doctor.save();
        }
        // Create appointment
        const appointment = new Appointment({
            doctor: doctorId,
            patient: patientId,
            date: new Date(appointmentDate),
            status: 'scheduled'
        });
        await appointment.save();
        // Send email notification to patient and doctor
        const emailService = require('../utils/emailService');
        try {
            await emailService.sendDoctorAssignmentEmail(
                patient.email,
                patient.name,
                doctor.name
            );
        } catch (emailError) {
            console.error('Failed to send doctor assignment email:', emailError);
        }
        res.json({
            success: true,
            message: 'Doctor assigned and appointment scheduled successfully',
            appointment: {
                id: appointment._id,
                doctor: doctorId,
                patient: patientId,
                date: appointment.date,
                status: appointment.status
            }
        });
    } catch (error) {
        console.error('Error assigning doctor to patient:', error);
        res.status(500).json({ error: 'Failed to assign doctor to patient' });
    }
};

// Get classification state
exports.getClassificationState = async (req, res) => {
    try {
        const config = await SystemConfig.findOne({ key: 'classificationEnabled' });
        if (!config) {
            return res.status(500).json({ error: 'System configuration not found' });
        }

        res.json({ classificationEnabled: config.value });
    } catch (error) {
        console.error('Error getting classification state:', error);
        res.status(500).json({ error: 'Failed to get classification state' });
    }
};

// Get all admins (optionally sorted & paginated)
exports.getAdmins = async (req, res) => {
    try {
        const sort = getSafeSort(req.query.sort);
        const { skip, limit } = getPagination(req.query);
        const admins = await User.find({ role: 'admin' })
            .select('-password -resetToken -resetTokenExpiry -emailVerificationOTP -otpExpiry -googleId')
            .sort({ [sort]: 1 })
            .skip(skip)
            .limit(limit)
            .lean();
        res.json(admins);
    } catch (error) {
        console.error('Error fetching admins:', error);
        res.status(500).json({ error: 'Failed to fetch admins' });
    }
};

// Change admin password (simplified without OTP)
exports.changePassword = async (req, res) => {
  try {
    const admin = req.user; // set by adminAuth middleware
    const { oldPassword, newPassword } = req.body;
    
    if (!oldPassword || !newPassword) {
      return res.status(400).json({ error: 'Old and new passwords are required' });
    }

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      return res.status(400).json({ error: pwCheck.error });
    }
    
    // verify current password
    const isMatch = await bcrypt.compare(oldPassword, admin.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Old password is incorrect' });
    }
    
    // hash and update new password
    const hashed = await bcrypt.hash(newPassword, 10);
    admin.password = hashed;
    await admin.save();

    // Invalidate all existing sessions so the old password can't be reused
    await Session.updateMany({ userId: admin._id }, { isValid: false });

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Error changing password:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
};
