import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../../utils/apiConfig";
import { useAuth } from "../../utils/authHelpers";
import "../Login/login.css";
import "./userSignUp.css";

const VerifyOtp = () => {
  const { setAuthData } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const initialEmail =
    location.state?.email ||
    localStorage.getItem("pendingVerificationEmail") ||
    "";

  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [resendMsg, setResendMsg] = useState("");
  const [expired, setExpired] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setResendMsg("");
    setExpired(false);

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedOtp = otp.trim();

    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!trimmedOtp) {
      setError("Please enter the 6-digit OTP sent to your email.");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/verify-email`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, otp: trimmedOtp }),
      });
      const data = await response.json().catch(() => ({}));

      if (response.ok && data.user?.role) {
        localStorage.removeItem("pendingVerificationEmail");
        setSuccess("Email verified! Logging you in...");
        setAuthData(data.token || null, data.user);
        switch (data.user.role) {
          case "admin":
            navigate("/admin");
            break;
          case "doctor":
            navigate("/doctor");
            break;
          case "patient":
            navigate("/dashboard");
            break;
          default:
            navigate("/");
        }
      } else if (response.ok) {
        localStorage.removeItem("pendingVerificationEmail");
        setSuccess("Email verified! Redirecting...");
        setTimeout(() => navigate("/login"), 1500);
      } else {
        setError(data.error || "Invalid OTP");
      }
    } catch (err) {
      setError("An error occurred. Please try again.");
    }
  };

  const handleResend = async () => {
    setError("");
    setSuccess("");
    setResendMsg("");

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError("Please enter your email address to resend the OTP.");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/resend-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setResendMsg("OTP resent. Check your email (or backend terminal in dev mode).");
      } else {
        const errorMessage = data.error || "Failed to resend OTP";
        if (/no pending registration|user not found/i.test(errorMessage)) {
          setExpired(true);
          setError("Your verification session expired. Please sign up again.");
        } else {
          setError(errorMessage);
        }
      }
    } catch (err) {
      console.error("resend-otp failed:", err);
      setError("An error occurred. Please try again.");
    }
  };

  return (
    <div className="signup-page">
      <div className="signup-card" style={{ maxWidth: 440 }}>
        <h2>Verify Your Email</h2>
        <div className="info-text" style={{ marginBottom: 16 }}>
          {location.state?.email ? (
            <>We&apos;ve sent a 6-digit verification code to <strong>{email}</strong></>
          ) : (
            <>Enter your email address and the 6-digit verification code.</>
          )}
        </div>
        <form onSubmit={handleSubmit}>
          <div className="form-group" style={{ marginBottom: 12 }}>
            <label className="required-field">Email Address</label>
            <input
              type="email"
              placeholder="Enter your registered email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="animated-input"
            />
          </div>
          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="required-field">6-Digit OTP</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter 6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              required
              className="animated-input"
            />
          </div>
          <div className="button-container">
            <button type="submit" className="animated-btn">Verify</button>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="back-to-login"
            >
              Back to Login
            </button>
          </div>
        </form>
        {error && <div className="field-error" style={{ marginTop: 10 }}>{error}</div>}
        {success && <div className="success-message" style={{ marginTop: 10 }}>{success}</div>}
        {resendMsg && <div className="success-message" style={{ marginTop: 10 }}>{resendMsg}</div>}
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" onClick={handleResend} className="back-to-login">
            Resend OTP
          </button>
          {expired && (
            <button type="button" onClick={() => navigate("/signup")} className="animated-btn">
              Sign Up Again
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default VerifyOtp;
