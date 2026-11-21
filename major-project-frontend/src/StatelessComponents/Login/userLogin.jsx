import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import Ballpit from "../../StatefullComponents/BallPitBg/BallPit.jsx";
import Button from "../../StatefullComponents/ButtonLogin/LoginButton.jsx";
import { API_BASE_URL } from "../../utils/apiConfig";
import { useAuth } from "../../utils/authHelpers";
import { encryptPayload } from "../../utils/crypto";
import "./login.css";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

const UserLogin = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("patient");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordAttempts, setPasswordAttempts] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isWakingUp, setIsWakingUp] = useState(false);
  const [isRememberMeChecked, setIsRememberMeChecked] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  
  useEffect(()=> {
    const timer = setTimeout(() => setIsMounted(true), 300);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const rememberedEmail = localStorage.getItem('rememberedEmail');
    const rememberedRole = localStorage.getItem('rememberedRole');
    
    if (rememberedEmail) {
      setEmail(rememberedEmail);
      setIsRememberMeChecked(true);
    }
    
    if (rememberedRole) {
      setRole(rememberedRole);
    }
  }, [navigate, auth]);

  const handleDevLogin = async (devRole) => {
    if (!import.meta.env.DEV) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/dev-login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: devRole, accessKey: import.meta.env.VITE_DEV_ACCESS_KEY })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error || 'Dev login failed'); return; }
      auth.setAuthData(null, data.user);
      if (data.user?.role === 'admin') navigate('/admin');
      else if (data.user?.role === 'doctor') navigate('/doctor');
      else navigate('/dashboard');
    } catch (err) {
      setError('Dev login failed');
    }
  };

  const handleGoogleLogin = async (credentialResponse) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/google`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: credentialResponse.credential, role, intent: 'login' })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error || data.message || 'Google login failed'); return; }
      if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
      auth.setAuthData(null, data.user);
      if (data.user?.role === 'admin') navigate('/admin');
      else if (data.user?.role === 'doctor') navigate('/doctor');
      else navigate('/dashboard');
    } catch (err) {
      setError('Google login failed. Please try again.');
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    
    if (!email || !password) {
      setError("Please enter your email and password");
      return;
    }

    setIsLoading(true);
    setIsWakingUp(false);

    const wakeUpTimer = setTimeout(() => {
      setIsWakingUp(true);
      setMessage("Waking up secure server. This may take up to 45 seconds...");
    }, 4000);

    try {
      const apiUrl = API_BASE_URL;
      const encrypted = await encryptPayload({ email, password, role });
      const response = await fetch(`${apiUrl}/api/auth/login`, {
        method: 'POST',
        credentials: 'include', // Automatically receives the httpOnly cookie
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(encrypted)
      });
      
      clearTimeout(wakeUpTimer);
      const data = await response.json();
      
      if (!response.ok) {
        if (data.requiresVerification && data.email) {
          navigate('/verify-otp', { state: { email: data.email } });
          return;
        }
        const backendError = data.error || data.message || 'Login failed. Please check your credentials.';
        if (response.status === 401 && /invalid password/i.test(backendError)) {
          const attempts = passwordAttempts + 1;
          setPasswordAttempts(attempts);
          setError(attempts >= 3 ? "Too many failed attempts. Please reset your password." : `Invalid password - Attempt ${attempts} of 3`);
          return;
        }
        setError(backendError);
        return;
      }
      
      if (data.user.role !== role) {
        setError(role === 'admin'
          ? 'Access Denied - Administrative privileges required'
          : `Access Denied - This account is registered as a ${data.user.role}, not a ${role}`
        );
        return; 
      }
      
      // SECURE STORAGE: We ONLY store the non-sensitive UI user object. 
      // The JWT token is safely locked in the browser's httpOnly cookie vault.
      if (data.user) {
        localStorage.setItem('user', JSON.stringify(data.user));
      }
      
      // Pass null for the token since we don't handle it in JS anymore
      auth.setAuthData(null, data.user); 
      
      if (isRememberMeChecked) {
        auth.setRememberMe(email, role);
      }
      
      // RACE-CONDITION FIX: 100ms delay ensures React state updates before routing
      setTimeout(() => {
        if (role === 'admin') {
          navigate('/admin');
          return;
        } 
        
        if (role === 'doctor') {
          navigate('/doctor');
          return;
        }
        
        if (role === 'patient') {
          setError("");
          setMessage(`Login successful! Your Patient ID: ${data.user.patientInfo?.serial || 'Unknown'}`);
          setTimeout(() => {
            navigate('/dashboard');
          }, 3000);
          return;
        }
      }, 100);

    } catch (err) {
      clearTimeout(wakeUpTimer);
      const errData = err.response?.data;
      if (errData?.requiresVerification && errData?.email) {
        navigate('/verify-otp', { state: { email: errData.email } });
        return;
      }
      setError(errData?.error || errData?.message || err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
      setIsWakingUp(false);
    }
  };

  return (
    <div className="login-page">
      {isMounted && (
        <div style={{position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 0}}>
          <Ballpit
            count={200}
            gravity={0.7}
            friction={0.8}
            wallBounce={0.95}
            followCursor={true}
            colors={[0x1a2980, 0x26d0ce, 0xffffff]}
            style={{position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 0}}
          />
        </div>
      )}
      <div className="login-card animated-card" style={{zIndex: 2, position: 'relative'}}>
        <h2 className="animated-text">Login</h2>
        
        {error && <div className="error-message animated-error">{error}</div>}        
        {message && (
          <div className={`success-message animated-success ${message.includes('Patient ID:') ? 'patient-id-message' : isWakingUp ? 'wakeup-message' : ''}`}
               style={isWakingUp ? { backgroundColor: 'rgba(52, 152, 219, 0.2)', borderLeft: '4px solid #3498db', color: '#3498db' } : {}}>
            {message.includes('Patient ID:') ? (
              <>
                <span>Login successful!</span>
                <div style={{margin: '10px 0 5px'}}>Your Patient ID:</div>
                <strong>{message.split('Patient ID:')[1].trim()}</strong>
              </>
            ) : (
              message
            )}
          </div>
        )}
        
        <form onSubmit={handleLogin} autoComplete="off">
          <input
            type="email"
            placeholder="Enter Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="animated-input"
            autoComplete="username"
            inputMode="email"
          />
          <div className="password-input-container">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Enter Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="animated-input"
              autoComplete="current-password"
            />
            <button 
              type="button"
              className="password-toggle-btn"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={18} opacity={0.8} /> : <Eye size={18} opacity={0.8} />}
            </button>
          </div>
          
          <select 
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setError("");
            }}
            className="role-select animated-input"
          >
            <option value="patient">Patient</option>
            <option value="doctor">Doctor</option>
            <option value="admin">Admin</option>
          </select>
          
          <div className="login-options">
            <div className="remember-me">
              <input 
                type="checkbox" 
                id="rememberMe"
                checked={isRememberMeChecked}
                onChange={(e) => {
                  setIsRememberMeChecked(e.target.checked);
                  if (e.target.checked) {
                    auth.setRememberMe(email, role);
                  } else {
                    auth.clearRememberMe();
                  }
                }}
              />
              <label htmlFor="rememberMe">Remember Me</label>
            </div>
            <div className="forgot-password">
              <span onClick={() => navigate('/forgot-password')}>Forgot Password?</span>
            </div>
          </div>          
          
          <div className="login-btn-container">
            <Button type="submit" isLoading={isLoading} />
          </div>
          
          <div className="signup-link">
            <p>Don't have an account? <span onClick={() => navigate('/signup')}>Sign Up</span></p>
          </div>
        </form>

        {/* Google Login */}
        {GOOGLE_CLIENT_ID && (
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
              <GoogleLogin
                onSuccess={handleGoogleLogin}
                onError={() => setError('Google login failed')}
                shape="rectangular"
                width="100%"
              />
            </GoogleOAuthProvider>
          </div>
        )}

        {/* Dev quick-login bar — only visible in Vite dev mode */}
        {import.meta.env.DEV && (
          <div style={{ marginTop: 12, padding: '8px 12px', background: 'rgba(255,200,0,0.15)', borderRadius: 8, border: '1px dashed #f0a500' }}>
            <div style={{ fontSize: 11, color: '#a07000', marginBottom: 6, fontWeight: 600 }}>⚡ Dev Quick-Login</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => handleDevLogin('patient')} style={{ flex: 1, padding: '4px 0', borderRadius: 6, border: '1px solid #ccc', cursor: 'pointer', fontSize: 12 }}>User</button>
              <button onClick={() => handleDevLogin('doctor')} style={{ flex: 1, padding: '4px 0', borderRadius: 6, border: '1px solid #ccc', cursor: 'pointer', fontSize: 12 }}>Doctor</button>
              <button onClick={() => handleDevLogin('admin')} style={{ flex: 1, padding: '4px 0', borderRadius: 6, border: '1px solid #ccc', cursor: 'pointer', fontSize: 12 }}>Admin</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
export default UserLogin;