import { lazy, Suspense } from "react";
import { Route, BrowserRouter as Router, Routes } from "react-router-dom";
import "./App.css";
import ProtectedRoute from "./components/ProtectedRoute";
import CoverPage from "./StatelessComponents/CoverPage/CoverPage";
import ForgotPassword from "./StatelessComponents/Login/ForgotPassword";
import Logout from "./StatelessComponents/Logout/Logout";
import VerifyOtp from "./StatelessComponents/User/verifyOtp";

const Dashboard = lazy(() => import("./StatelessComponents/Dashboard/dashboard"));
const DoctorDashboard = lazy(() => import("./StatelessComponents/DoctorDashboard/DoctorDashboard"));
const PatientDetails = lazy(() => import("./StatelessComponents/DoctorDashboard/PatientDetails"));
const AdminDashboard = lazy(() => import("./StatelessComponents/AdminDashboard/AdminDashboard"));
const UserLogin = lazy(() => import("./StatelessComponents/Login/userLogin"));
const UserSignUp = lazy(() => import("./StatelessComponents/User/userSignUp"));

// DevPanel: lazy-loaded only in Vite dev mode.
// import.meta.env.DEV is replaced with `false` at build time, so Rollup
// sees `false && lazy(...)` and eliminates the entire branch + the
// ./dev/DevPanel module from the production bundle.
const DevPanel = import.meta.env.DEV
  ? lazy(() => import('./dev/DevPanel'))
  : null;

function App() {
  return (    <>        <Router>
        <Suspense fallback={<div className="p-8 text-center">Loading...</div>}>
          <Routes>
            <Route index element={<CoverPage />} />
            <Route path="/" element={<CoverPage />} />
            <Route path="/login" element={<UserLogin />} />
            <Route path="/signup" element={<UserSignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ForgotPassword />} />
            <Route path="/verify-otp" element={<VerifyOtp />} />
            <Route path="/logout" element={<Logout />} />
            
            {/* Protected Routes */}
            <Route path="/dashboard" element={<ProtectedRoute element={<Dashboard />} allowedRoles={['patient']} />} />
            <Route path="/admin" element={<ProtectedRoute element={<AdminDashboard />} allowedRoles={['admin']} />} />
            <Route path="/doctor" element={<ProtectedRoute element={<DoctorDashboard />} allowedRoles={['doctor']} />} />
            <Route path="/doctor/patient/:patientId" element={<ProtectedRoute element={<PatientDetails />} allowedRoles={['doctor']} />} />
          </Routes>
        </Suspense>

        {/* DevPanel: Vite replaces import.meta.env.DEV → false in prod builds;
            Rollup tree-shakes the lazy() branch and ./dev/DevPanel from the bundle */}
        {import.meta.env.DEV && DevPanel && (
          <Suspense fallback={null}>
            <DevPanel />
          </Suspense>
        )}
      </Router>
    </>
  );
}

export default App;
