// Custom authentication hook to centralize auth logic
import { useNavigate } from 'react-router-dom';
import { endpoints, postApi } from './apiUtils';

export const useAuth = () => {
  const navigate = useNavigate();

  const setAuthData = (token, user) => {
    // Token-only in httpOnly cookie; store only user for UI/routing
    if (token) localStorage.setItem('token', token);
    else localStorage.removeItem('token');
    if (user) localStorage.setItem('user', JSON.stringify(user));
    else localStorage.removeItem('user');
    window.dispatchEvent(new Event('auth-changed'));
  };
  
  const setRememberMe = (email, role) => {
    if (email && role) {
      localStorage.setItem('rememberedEmail', email);
      localStorage.setItem('rememberedRole', role);
      return true;
    }
    return false;
  };
  
  const clearRememberMe = () => {
    localStorage.removeItem('rememberedEmail');
    localStorage.removeItem('rememberedRole');
  };

  const clearAuthData = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    // Don't clear remember me data during logout
    window.dispatchEvent(new Event('auth-changed'));
  };

  const redirectBasedOnRole = (role) => {
    switch (role) {
      case 'admin':
        navigate('/admin');
        return true;
      case 'doctor':
        navigate('/doctor');
        return true;
      case 'patient':
        navigate('/dashboard');
        return true;
      default:
        return false;
    }
  };
  
  const getAuthData = () => {
    const token = localStorage.getItem('token');
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    return { token, user };
  };
  
  const login = async (email, password) => {
    try {
      const response = await postApi(endpoints.auth.login, { email, password });
      return response;
    } catch (error) {
      console.error('Login failed:', error);
      throw error;
    }
  };

  const logout = () => {
    clearAuthData();
  };

  return {
    setAuthData,
    clearAuthData,
    setRememberMe,
    clearRememberMe,
    redirectBasedOnRole,
    getAuthData,
    login,
    logout
  };
};
