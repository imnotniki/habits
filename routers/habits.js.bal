import dotenv from 'dotenv';
dotenv.config();
import express from 'ultimate-express';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcrypt';
import HabitDatabase from '../habits/HabitDatabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const base_route = '/habits';

const habits = express.Router();

// CORS middleware
habits.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  next();
});

// Initialize database
const habitsDb = await HabitDatabase.create();

// API Routes
// Health check endpoint
habits.get(`${base_route}/healthy`, async (req, res) => {
  try {
    if (habitsDb && habitsDb.connection) {
      await habitsDb.connection.ping();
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
    console.error("Habits health check failed:", error.message);
    return res.status(500).json({
      status: "error",
      database: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Main page - shows login/register forms
habits.get(`${base_route}`, (req, res) => {
  res.render('habits');
});

export default habits;