import { GoogleOAuthProvider } from '@react-oauth/google';
import axios from 'axios';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

axios.defaults.withCredentials = true; // Ensure cookies are sent with requests

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const appTree = googleClientId ? (
  <GoogleOAuthProvider clientId={googleClientId}>
    <App />
  </GoogleOAuthProvider>
) : (
  <App />
);

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {appTree}
  </React.StrictMode>
)
