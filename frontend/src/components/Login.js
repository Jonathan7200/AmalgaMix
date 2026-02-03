import React from 'react';
import "../styles.css"

const Login = () => {
    const generateCodeVerifier = () => {
      const array = new Uint8Array(32);
      window.crypto.getRandomValues(array);
      return Array.from(array, (dec) => dec.toString(16).padStart(2, '0')).join('');
    };

    const base64UrlEncode = (value) =>
      btoa(String.fromCharCode(...new Uint8Array(value)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

    const generateCodeChallenge = async (verifier) => {
      const encoder = new TextEncoder();
      const data = encoder.encode(verifier);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return base64UrlEncode(digest);
    };

    const handleLogin = async () => {
        console.log('Login component loaded'); 
        const clientId = process.env.REACT_APP_SPOTIFY_CLIENT_ID;
        const redirectUri = 'http://127.0.0.1:3000/callback';
        const scopes = [
          'playlist-read-private',
          'playlist-read-collaborative',
        ];
        const authEndpoint = 'https://accounts.spotify.com/authorize';

        const codeVerifier = generateCodeVerifier();
        const codeChallenge = await generateCodeChallenge(codeVerifier);
        const state = Math.random().toString(36).slice(2);

        sessionStorage.setItem('spotify_pkce_verifier', codeVerifier);
        sessionStorage.setItem('spotify_auth_state', state);
      
        const authUrl = `${authEndpoint}?client_id=${clientId}&redirect_uri=${encodeURIComponent(
          redirectUri
        )}&scope=${encodeURIComponent(scopes.join(' '))}&response_type=code&code_challenge_method=S256&code_challenge=${codeChallenge}&state=${state}&show_dialog=true`;
      
        window.location.href = authUrl;
      };

  return (
    <div className="login-container">
      <h1>Welcome to Amalgamix!!!</h1>
      <p>Click the button to log in with your Spotify account.</p>
      <button onClick={handleLogin} className="login-button">
        Login with Spotify
      </button>
    </div>
  );
};

export default Login;
