import dotenv from 'dotenv';
dotenv.config();
import express from 'ultimate-express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = process.env.PORT;

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));


app.get('/healthy', async (req, res) => {
  try {
    // Define a reusable template function
    const healthTemplate = ({ servername, status = "error", server = true, database = false, error = null }) => ({
      servername,
      status,
      server,
      database,
      timestamp: new Date().toISOString(),
      error
    });

    // Helper function to fetch health from a service
    const checkService = async (servername, path) => {
      try {
        const response = await fetch(`http://localhost:${port}/${path}/healthy`);
        const data = await response.json();

        return healthTemplate({
          servername,
          status: data.status === "ok" ? "ok" : "error",
          server: true,
          database: data.database ?? false,
          error: data.error ?? null
        });
      } catch (err) {
        return healthTemplate({
          servername,
          status: "error",
          server: true,
          database: false,
          error: err.message
        });
      }
    };

    // Run checks in parallel
    const [habitsHealth, moodtrackerHealth] = await Promise.all([
      checkService("habits", "habits"),
      checkService("moodtracker", "moodtracker")
    ]);

    // Wrap all results in one object
    return res.status(200).json({
      status: habitsHealth.status === "ok" && moodtrackerHealth.status === "ok" ? "ok" : "error",
      server: true,
      timestamp: new Date().toISOString(),
      services: [habitsHealth, moodtrackerHealth]
    });

  } catch (error) {
    console.error("Health check failed:", error.message);
    return res.status(500).json({
      status: "error",
      server: true,
      timestamp: new Date().toISOString(),
      services: [],
      error: error.message
    });
  }
});


// Mood tracker
import moodtrackerRoutes from './moodtracker.js';
app.use('/', moodtrackerRoutes);

// Habit tracker
import habitsRoutes from './routers/habits.js';
app.use('/', habitsRoutes);

// Start all
(async () => {
  app.listen(port, () => {
    console.log(`Server running on port: ${port}`);
  });
})();