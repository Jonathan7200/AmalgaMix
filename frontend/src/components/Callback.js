import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import "../styles.css"



//callback is what is gonna be used after authentication, essentailly grabs tokens from user after login


const Callback = ({ setAccessToken }) => {
  const navigate = useNavigate();
  const hasRun = useRef(false); // Prevents running multiple times

  useEffect(() => {
    if (hasRun.current) {
      return; // if already ran return
    }
    hasRun.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    const storedState = sessionStorage.getItem('spotify_auth_state');
    const codeVerifier = sessionStorage.getItem('spotify_pkce_verifier');

    if (!code) {
      console.error('No code found in URL');
      navigate('/');
      return;
    }

    if (!state || state !== storedState) {
      console.error('State mismatch or missing state');
      navigate('/');
      return;
    }

    if (!codeVerifier) {
      console.error('Missing PKCE code verifier');
      navigate('/');
      return;
    }

    const exchangeToken = async () => {
      try {
        const response = await fetch('http://127.0.0.1:5000/api/auth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            code_verifier: codeVerifier,
            redirect_uri: 'http://127.0.0.1:3000/callback',
            client_id: process.env.REACT_APP_SPOTIFY_CLIENT_ID,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(errorText || 'Token exchange failed');
        }

        const data = await response.json();
        if (!data.access_token) {
          throw new Error('No access token in response');
        }

        setAccessToken(data.access_token);
        sessionStorage.removeItem('spotify_pkce_verifier');
        sessionStorage.removeItem('spotify_auth_state');
        navigate('/app');
      } catch (error) {
        console.error('Token exchange error:', error);
        navigate('/');
      }
    };

    exchangeToken();
  }, [navigate, setAccessToken]);

  return <p>Processing login...</p>; // processing UI
};

export default Callback;
