import express from 'express';
import axios from 'axios';
import { submitPlaylist, getRecommendations, testRecommendations, getTracksFeatures  } from '../controllers/recommendationController.js';


const router = express.Router();

router.post('/submit-playlist', submitPlaylist);

router.get('/get-tracks-features', getTracksFeatures);

router.post('/auth/token', async (req, res) => {
  try {
    const { code, code_verifier, redirect_uri, client_id } = req.body || {};
    if (!code || !code_verifier || !redirect_uri || !client_id) {
      return res.status(400).json({ error: 'Missing required PKCE parameters.' });
    }

    const payload = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri,
      client_id,
      code_verifier,
    });

    const response = await axios.post('https://accounts.spotify.com/api/token', payload.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    return res.json(response.data);
  } catch (error) {
    const details = error.response?.data || error.message;
    console.error('Spotify token exchange failed:', details);
    return res.status(500).json({ error: 'Token exchange failed', details });
  }
});


router.get('/test-ml-service', async (req, res) => {
  try {
    const response = await axios.get('http://localhost:8000/testfastapi');
    res.json({
      message: 'Response from ML service',  
      data: response.data,
    });
  } catch (error) {
    console.error('Error communicating with ML service:', error);
    res.status(500).json({ error: 'Error communicating with ML service' });
  }
});

router.get('/get-recommendations', getRecommendations);
router.post('/get-recommendations', getRecommendations);

router.get('/test-recommendations', testRecommendations);

router.post('/test-recommendations', testRecommendations);

export default router;
