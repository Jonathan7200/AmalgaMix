
import datasetServices from '../services/datasetServices.js';
import mlService from '../services/mlService.js';
import path from 'path';
import fs from 'fs';
import csv from 'csv-parser';
import axios from 'axios';

// Test ML service 

async function predictGenre(songFeatures) {
  // Adjust the URL to point to your ML service endpoint
  const response = await axios.post('http://localhost:8000/predict', {
    features: songFeatures,
  });
  return response.data; // Expecting something like { genre: ["acoustic", "pop"] }
}


export const submitPlaylist = async (req, res) => {
  try {
    const { playlistId, tracks } = req.body;

    console.log(`Playlist being submitted: ${playlistId},`);
    if (!playlistId || !tracks) {
      return res.status(400).json({ error: 'Missing playlist ID or tracks' });
    }

    console.log('Received Playlist ID:', playlistId);
    console.log('Received Tracks:', tracks);

    // Call getRecommendations with the playlist data
    req.body = { playlist: tracks }; // Prepare data for getRecommendations
    return await getRecommendations(req, res);
  } catch (error) {
    console.error('Error submitting playlist:', error);
    res.status(500).json({ error: 'Failed to process playlist' });
  }
};





export const getTracksFeatures = async (req, res) => {
  try {
    const idsParam = req.query.ids;
    if (!idsParam) {
      return res.status(400).json({ error: 'Missing ids query parameter' });
    }

    // Convert requested IDs to strings to match `track_id` in the CSV
    const requestedIds = idsParam.split(',').map((id) => id.trim());
    if (requestedIds.length === 0) {
      return res.status(400).json({ error: 'No valid track IDs provided' });
    }

    // Path to the CSV file
    const csvFilePath = path.join(process.cwd(), '..', 'ml_model', 'data', 'spotify_tracks.csv');
    console.log('Resolved CSV file path:', csvFilePath);

    const results = [];
    fs.createReadStream(csvFilePath)
      .pipe(csv())
      .on('data', (data) => {
        // Ensure `track_id` from the CSV matches any of the requested IDs
        if (requestedIds.includes(data.track_id)) {
          results.push({
            id: data.track_id,
            artists: data.artists,
            album_name: data.album_name,
            track_name: data.track_name,
            popularity: parseInt(data.popularity, 10),
            duration_ms: parseInt(data.duration_ms, 10),
            explicit: data.explicit === 'TRUE',
            danceability: parseFloat(data.danceability),
            energy: parseFloat(data.energy),
            key: parseInt(data.key, 10),
            loudness: parseFloat(data.loudness),
            mode: parseInt(data.mode, 10),
            speechiness: parseFloat(data.speechiness),
            acousticness: parseFloat(data.acousticness),
            instrumentalness: parseFloat(data.instrumentalness),
            liveness: parseFloat(data.liveness),
            valence: parseFloat(data.valence),
            tempo: parseFloat(data.tempo),
            time_signature: parseInt(data.time_signature, 10),
            track_genre: data.track_genre,
          });
        }
      })
      .on('end', () => {
        res.status(200).json(results);
      })
      .on('error', (err) => {
        console.error('Error reading CSV:', err);
        res.status(500).json({ error: 'Failed to read CSV file' });
      });
  } catch (error) {
    console.error('Error in getTracksFeatures:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};



export const testMLService = async (req, res) => {
  try {
    const response = await mlService.testConnection();
    res.json({
      message: 'Response from ML service',
      data: response.data,
    });
  } catch (error) {
    console.error('Error communicating with ML service:', error);
    res.status(500).json({ error: 'Error communicating with ML service' });
  }
};

// Get song rec
export const getRecommendations = async (req, res) => {
  try {
    const { playlist } = req.body;

    if (!playlist || !Array.isArray(playlist)) {
      console.error('Invalid playlist data:', req.body);
      return res.status(400).json({ error: 'Invalid playlist data provided.' });
    }

    // Extract song features
    const songFeatures = playlist.map((song) => ({
      
      track_id: song.id,
      track_name: song.track_name,
      artists: song.artist,
      album_name: song.album_name,
      popularity: song.popularity,
      duration_ms: song.duration_ms,
      explicit: song.explicit,
      danceability: song.danceability,
      energy: song.energy,
      key: song.key,
      loudness: song.loudness,
      mode: song.mode,
      speechiness: song.speechiness,
      acousticness: song.acousticness,
      instrumentalness: song.instrumentalness,
      liveness: song.liveness,
      valence: song.valence,
      tempo: song.tempo,
      time_signature: song.time_signature,
      track_genre: song.track_genre,
    }));

    const requiredFields = [
      'track_id',
      'track_name',
      'artists',
      'album_name',
      'popularity',
      'duration_ms',
      'explicit',
      'danceability',
      'energy',
      'key',
      'loudness',
      'mode',
      'speechiness',
      'acousticness',
      'instrumentalness',
      'liveness',
      'valence',
      'tempo',
      'time_signature',
      'track_genre',
    ];

    const validSongFeatures = songFeatures.filter((song) =>
      requiredFields.every((field) => song[field] !== null && song[field] !== undefined)
    );

    if (validSongFeatures.length === 0) {
      return res.status(400).json({
        error: 'No tracks have complete feature data. The local dataset may not include this playlist.',
      });
    }

    console.log(
      `Sending ${validSongFeatures.length}/${songFeatures.length} tracks to ML service`
    );

    // Send features to the ML service for genre prediction
    const genrePrediction = await predictGenre(validSongFeatures);
    console.log('ML Service Response:', genrePrediction);

    // Use the predicted genre to get recommendations from Spotify
    const recommendations = await datasetServices.getRecommendations(genrePrediction.genre);
    console.log('Recommendations:', recommendations);

    res.status(200).json({ recommendations });
  } catch (error) {
    const details = error.response?.data || error.message || error;
    console.error('Error getting recommendations:', details);
    res.status(500).json({ error: 'Failed to get recommendations', details });
  }
};


// Meant to test the abilities of getRecommendation, excluding predictGenre and getSongFeatures
export const testRecommendations = async (genres) => {
  try {
    if (!genres || !Array.isArray(genres)) {
      throw new Error('Genres must be provided as an array.');
    }

    // Call the datasetServices to get recommendations
    const recommendations = await datasetServices.getRecommendations(genres);

    return recommendations; // Return recommendations instead of using `res`
  } catch (error) {
    console.error("Error getting recommendations:", error.message);
    throw new Error('Failed to get recommendations');
  }
};
