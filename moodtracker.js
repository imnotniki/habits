import dotenv from 'dotenv';
dotenv.config();
import express from 'ultimate-express';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcrypt';
import MoodDatabase from './MoodDatabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const base_route = '/moodtracker';

const moodtracker = express.Router();

// CORS middleware
moodtracker.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  next();
});

// Initialize database
const moodDb = await MoodDatabase.create();

// API Routes
// Health check endpoint
moodtracker.get(`${base_route}/healthy`, async (req, res) => {
  try {
    // Test database connection using the ping method
    if (moodDb && moodDb.connection) {
      await moodDb.connection.ping();
      return res.status(200).json({
        status: "ok",
        database: true,
        timestamp: new Date().toISOString()
      });
    } else {
      return res.status(500).json({
        status: "error",
        database: false,
        error: "Database not initialized",
        timestamp: new Date().toISOString()
      });
    }
  } catch (error) {
    console.error("Moodtracker health check failed:", error.message);
    return res.status(500).json({
      status: "error",
      database: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

moodtracker.get(`${base_route}/users`, async (req, res) => {
  try {
    // Use MySQL2's execute method
    const [rows] = await moodDb.connection.execute('SELECT COUNT(*) as count FROM users');
    return res.json({ userCount: rows[0].count });
  } catch (error) {
    console.error('Error getting user count:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Main page - shows login/register forms
moodtracker.get(`${base_route}/`, (req, res) => {
  res.render('index');
});

// Registration endpoint
moodtracker.post(`${base_route}/register`, async (req, res) => {
  const { username, password, confirmPassword } = req.body;

  try {
    // Basic validation
    if (!username || !password || !confirmPassword) {
      return res.status(400).json({ 
        success: false, 
        message: 'All fields are required' 
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ 
        success: false, 
        message: 'Passwords do not match' 
      });
    }

    if (username.length < 3 || username.length > 32) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username must be between 3 and 32 characters' 
      });
    }

    if (password.length < 6) {
      return res.status(400).json({ 
        success: false, 
        message: 'Password must be at least 6 characters long' 
      });
    }

    // Check if user already exists
    const [existingUsers] = await moodDb.connection.execute('SELECT userid FROM users WHERE username = ?', [username]);
    if (existingUsers.length > 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username already exists' 
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Use the built-in addUser method
    const userId = await moodDb.addUser(username, hashedPassword);

    res.json({ 
      success: true, 
      message: 'User registered successfully',
      userId: userId 
    });

  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

// Login endpoint
moodtracker.post(`${base_route}/login`, async (req, res) => {
  const { username, password } = req.body;

  try {
    // Basic validation
    if (!username || !password) {
      return res.status(400).json({ 
        success: false, 
        message: 'Username and password are required' 
      });
    }

    // Get user from database
    const [rows] = await moodDb.connection.execute('SELECT userid, username, password FROM users WHERE username = ?', [username]);
    const user = rows[0];
    
    if (!user) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid username or password' 
      });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid username or password' 
      });
    }

    // Login successful
    res.json({ 
      success: true, 
      message: 'Login successful',
      user: {
        id: user.userid,
        username: user.username
      }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Internal server error' 
    });
  }
});

export default moodtracker;