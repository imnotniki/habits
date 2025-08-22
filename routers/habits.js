import dotenv from 'dotenv';
dotenv.config();
import express from 'ultimate-express';
import path from 'path';
import {
    fileURLToPath
} from 'url';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import HabitDatabase from '../habits/HabitDatabase.js';
import createGroupsRouter from './habits/groups.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const base_route = '/habits';

const habits = express.Router();

// Initialize database
const habitsDb = await HabitDatabase.create();

// DB an sub router passen
const groupsRouter = createGroupsRouter(habitsDb);
habits.use(groupsRouter);

// CORS middleware
habits.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    next();
});


// JWT Authentication Middleware
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({
            error: 'Access token required'
        });
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({
                error: 'Invalid token'
            });
        }
        req.user = user;
        next();
    });
};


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

// ===================
// USER AUTHENTICATION
// ===================

// User Registration
habits.post(`${base_route}/register`, async (req, res) => {
    try {
        const {
            username,
            email,
            password,
            timezone = 'UTC'
        } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({
                error: 'Username, email, and password are required'
            });
        }

        // Hash password
        const saltRounds = 10;
        const password_hash = await bcrypt.hash(password, saltRounds);

        // Insert user
        const query = 'INSERT INTO users (username, email, password_hash, timezone) VALUES (?, ?, ?, ?)';
        const [result] = await habitsDb.connection.execute(query, [username, email, password_hash, timezone]);

        // Generate JWT token
        const token = jwt.sign({
                user_id: result.insertId,
                username,
                email
            },
            process.env.JWT_SECRET, {
                expiresIn: '24h'
            }
        );

        res.status(201).json({
            message: 'User registered successfully',
            user_id: result.insertId,
            username,
            token
        });

    } catch (error) {
        console.error('Registration error:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({
                error: 'Username or email already exists'
            });
        } else {
            res.status(500).json({
                error: 'Registration failed'
            });
        }
    }
});

// User Login
habits.post(`${base_route}/login`, async (req, res) => {
    try {
        const {
            email,
            password
        } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                error: 'Email and password are required'
            });
        }

        // Find user
        const query = 'SELECT user_id, username, email, password_hash FROM users WHERE email = ?';
        const [rows] = await habitsDb.connection.execute(query, [email]);

        if (rows.length === 0) {
            return res.status(401).json({
                error: 'Invalid credentials'
            });
        }

        const user = rows[0];

        // Verify password
        const isValidPassword = await bcrypt.compare(password, user.password_hash);
        if (!isValidPassword) {
            return res.status(401).json({
                error: 'Invalid credentials'
            });
        }

        // Generate JWT token
        const token = jwt.sign({
                user_id: user.user_id,
                username: user.username,
                email: user.email
            },
            process.env.JWT_SECRET, {
                expiresIn: '24h'
            }
        );

        res.json({
            message: 'Login successful',
            user_id: user.user_id,
            username: user.username,
            token
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({
            error: 'Login failed'
        });
    }
});

// ===================
// HABITS MANAGEMENT
// ===================

// Get all habits for a user
habits.get(`${base_route}/user/habits`, authenticateToken, async (req, res) => {
    try {
        const query = `
      SELECT h.*, 
             hs.current_streak, 
             hs.best_streak,
             COUNT(hl.log_id) as total_completions
      FROM habits h
      LEFT JOIN habit_streaks hs ON h.habit_id = hs.habit_id AND h.user_id = hs.user_id
      LEFT JOIN habit_logs hl ON h.habit_id = hl.habit_id
      WHERE h.user_id = ? AND h.is_active = TRUE
      GROUP BY h.habit_id
      ORDER BY h.created_at DESC
    `;

        const [rows] = await habitsDb.connection.execute(query, [req.user.user_id]);
        res.json(rows);
    } catch (error) {
        console.error('Get habits error:', error);
        res.status(500).json({
            error: 'Failed to fetch habits'
        });
    }
});

// Create a new habit
habits.post(`${base_route}/user/habits`, authenticateToken, async (req, res) => {
    try {
        const {
            title,
            description,
            category = 'general',
            reward_points = 10,
            group_id = null
        } = req.body;

        if (!title) {
            return res.status(400).json({
                error: 'Habit title is required'
            });
        }

        // Insert habit
        const habitQuery = 'INSERT INTO habits (user_id, group_id, title, description, category, reward_points) VALUES (?, ?, ?, ?, ?, ?)';
        const [habitResult] = await habitsDb.connection.execute(habitQuery, [
            req.user.user_id, group_id, title, description, category, reward_points
        ]);

        // Initialize streak tracking
        const streakQuery = 'INSERT INTO habit_streaks (habit_id, user_id) VALUES (?, ?)';
        await habitsDb.connection.execute(streakQuery, [habitResult.insertId, req.user.user_id]);

        res.status(201).json({
            message: 'Habit created successfully',
            habit_id: habitResult.insertId
        });

    } catch (error) {
        console.error('Create habit error:', error);
        res.status(500).json({
            error: 'Failed to create habit'
        });
    }
});

// Log habit completion
habits.post(`${base_route}/user/habits/:habit_id/log`, authenticateToken, async (req, res) => {
    try {
        const {
            habit_id
        } = req.params;
        const {
            notes = null
        } = req.body;
        const today = new Date().toISOString().split('T')[0];

        // Get habit details
        const habitQuery = 'SELECT reward_points FROM habits WHERE habit_id = ? AND user_id = ?';
        const [habitRows] = await habitsDb.connection.execute(habitQuery, [habit_id, req.user.user_id]);

        if (habitRows.length === 0) {
            return res.status(404).json({
                error: 'Habit not found'
            });
        }

        const habit = habitRows[0];

        // Check if already logged today
        const existingQuery = 'SELECT log_id FROM habit_logs WHERE habit_id = ? AND user_id = ? AND log_date = ?';
        const [existingRows] = await habitsDb.connection.execute(existingQuery, [habit_id, req.user.user_id, today]);

        if (existingRows.length > 0) {
            return res.status(409).json({
                error: 'Habit already logged for today'
            });
        }

        // Log the habit completion
        const logQuery = 'INSERT INTO habit_logs (habit_id, user_id, log_date, points_earned, notes) VALUES (?, ?, ?, ?, ?)';
        await habitsDb.connection.execute(logQuery, [habit_id, req.user.user_id, today, habit.reward_points, notes]);

        // Update streak
        await updateStreak(habit_id, req.user.user_id);

        res.status(201).json({
            message: 'Habit logged successfully',
            points_earned: habit.reward_points
        });

    } catch (error) {
        console.error('Log habit error:', error);
        res.status(500).json({
            error: 'Failed to log habit'
        });
    }
});

// Helper function to update streaks
async function updateStreak(habit_id, user_id) {
    try {
        // Get recent logs to calculate streak
        const query = `
      SELECT log_date 
      FROM habit_logs 
      WHERE habit_id = ? AND user_id = ? 
      ORDER BY log_date DESC 
      LIMIT 30
    `;
        const [logs] = await habitsDb.connection.execute(query, [habit_id, user_id]);

        let currentStreak = 0;
        const today = new Date();

        for (let i = 0; i < logs.length; i++) {
            const logDate = new Date(logs[i].log_date);
            const daysDiff = Math.floor((today - logDate) / (1000 * 60 * 60 * 24));

            if (daysDiff === i) {
                currentStreak++;
            } else {
                break;
            }
        }

        // Update streak record
        const updateQuery = `
      UPDATE habit_streaks 
      SET current_streak = ?, 
          best_streak = GREATEST(best_streak, ?),
          last_completed_date = CURDATE()
      WHERE habit_id = ? AND user_id = ?
    `;
        await habitsDb.connection.execute(updateQuery, [currentStreak, currentStreak, habit_id, user_id]);

    } catch (error) {
        console.error('Update streak error:', error);
    }
}

// ===================
// TASKS MANAGEMENT
// ===================

// Get all tasks for a user
habits.get(`${base_route}/user/tasks`, authenticateToken, async (req, res) => {
    try {
        const {
            status
        } = req.query;
        let query = 'SELECT * FROM tasks WHERE user_id = ?';
        const params = [req.user.user_id];

        if (status) {
            query += ' AND status = ?';
            params.push(status);
        }

        query += ' ORDER BY created_at DESC';

        const [rows] = await habitsDb.connection.execute(query, params);
        res.json(rows);
    } catch (error) {
        console.error('Get tasks error:', error);
        res.status(500).json({
            error: 'Failed to fetch tasks'
        });
    }
});

// Create a new task
habits.post(`${base_route}/user/tasks`, authenticateToken, async (req, res) => {
    try {
        const {
            title,
            description,
            priority = 'medium',
            due_date = null,
            group_id = null
        } = req.body;

        if (!title) {
            return res.status(400).json({
                error: 'Task title is required'
            });
        }

        const query = 'INSERT INTO tasks (user_id, group_id, title, description, priority, due_date) VALUES (?, ?, ?, ?, ?, ?)';
        const [result] = await habitsDb.connection.execute(query, [
            req.user.user_id, group_id, title, description, priority, due_date
        ]);

        res.status(201).json({
            message: 'Task created successfully',
            task_id: result.insertId
        });

    } catch (error) {
        console.error('Create task error:', error);
        res.status(500).json({
            error: 'Failed to create task'
        });
    }
});

// Complete a task
habits.put(`${base_route}/user/tasks/:task_id/complete`, authenticateToken, async (req, res) => {
    try {
        const {
            task_id
        } = req.params;

        const query = 'UPDATE tasks SET status = "completed", completed_at = NOW() WHERE task_id = ? AND user_id = ?';
        const [result] = await habitsDb.connection.execute(query, [task_id, req.user.user_id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                error: 'Task not found'
            });
        }

        res.json({
            message: 'Task completed successfully'
        });

    } catch (error) {
        console.error('Complete task error:', error);
        res.status(500).json({
            error: 'Failed to complete task'
        });
    }
});

// ===================
// ANALYTICS & LEADERBOARD
// ===================

// Get user dashboard stats
habits.get(`${base_route}/user/dashboard`, authenticateToken, async (req, res) => {
    try {
        // Get today's progress
        const todayQuery = `
      SELECT COUNT(*) as habits_completed_today,
             SUM(points_earned) as points_today
      FROM habit_logs 
      WHERE user_id = ? AND log_date = CURDATE()
    `;
        const [todayRows] = await habitsDb.connection.execute(todayQuery, [req.user.user_id]);

        // Get this week's stats
        const weekQuery = `
      SELECT COUNT(DISTINCT log_date) as active_days_this_week,
             SUM(points_earned) as points_this_week
      FROM habit_logs 
      WHERE user_id = ? AND log_date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
    `;
        const [weekRows] = await habitsDb.connection.execute(weekQuery, [req.user.user_id]);

        // Get total stats
        const totalQuery = `
      SELECT COUNT(*) as total_completions,
             SUM(points_earned) as total_points
      FROM habit_logs 
      WHERE user_id = ?
    `;
        const [totalRows] = await habitsDb.connection.execute(totalQuery, [req.user.user_id]);

        // Get active habits count
        const habitsQuery = 'SELECT COUNT(*) as active_habits FROM habits WHERE user_id = ? AND is_active = TRUE';
        const [habitsRows] = await habitsDb.connection.execute(habitsQuery, [req.user.user_id]);

        // Get pending tasks count
        const tasksQuery = 'SELECT COUNT(*) as pending_tasks FROM tasks WHERE user_id = ? AND status = "pending"';
        const [tasksRows] = await habitsDb.connection.execute(tasksQuery, [req.user.user_id]);

        res.json({
            today: todayRows[0],
            week: weekRows[0],
            total: totalRows[0],
            active_habits: habitsRows[0].active_habits,
            pending_tasks: tasksRows[0].pending_tasks
        });

    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({
            error: 'Failed to fetch dashboard data'
        });
    }
});

// Get habit completion history
habits.get(`${base_route}/user/habits/:habit_id/history`, authenticateToken, async (req, res) => {
    try {
        const {
            habit_id
        } = req.params;
        const {
            days = 30
        } = req.query;

        const query = `
      SELECT log_date, completed_at, points_earned, notes
      FROM habit_logs 
      WHERE habit_id = ? AND user_id = ? AND log_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
      ORDER BY log_date DESC
    `;
        const [rows] = await habitsDb.connection.execute(query, [habit_id, req.user.user_id, days]);

        res.json(rows);
    } catch (error) {
        console.error('Habit history error:', error);
        res.status(500).json({
            error: 'Failed to fetch habit history'
        });
    }
});

// Get leaderboard (global or by group)
habits.get(`${base_route}/leaderboard`, authenticateToken, async (req, res) => {
    try {
        const {
            group_id,
            limit = 10
        } = req.query;

        let query = `
      SELECT u.user_id, u.username, 
             SUM(hl.points_earned) as total_points,
             COUNT(DISTINCT hl.log_date) as active_days,
             ROUND(AVG(hl.points_earned), 2) as avg_points
      FROM users u
      JOIN habit_logs hl ON u.user_id = hl.user_id
    `;

        const params = [];

        if (group_id) {
            query += `
        JOIN group_members gm ON u.user_id = gm.user_id
        WHERE gm.group_id = ? AND hl.log_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
      `;
            params.push(group_id);
        } else {
            query += ' WHERE hl.log_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)';
        }

        query += `
      GROUP BY u.user_id
      ORDER BY total_points DESC
      LIMIT ?
    `;
        params.push(parseInt(limit));

        const [rows] = await habitsDb.connection.execute(query, params);
        res.json(rows);

    } catch (error) {
        console.error('Leaderboard error:', error);
        res.status(500).json({
            error: 'Failed to fetch leaderboard'
        });
    }
});

// Main page - shows login/register forms
habits.get(`${base_route}`, (req, res) => {
    res.render('habits');
});

export default habits;