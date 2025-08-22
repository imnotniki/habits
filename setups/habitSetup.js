import mysql from "mysql2/promise";
import dotenv from 'dotenv';
dotenv.config();

async function setupDatabase() {
    const connection = await mysql.createConnection({
        host: process.env.HABITS_DB_HOST || process.env.DB_HOST || 'localhost',
        port: process.env.HABITS_DB_PORT || process.env.DB_PORT || 3306,
        user: process.env.HABITS_DB_USER || process.env.DB_USER,
        password: process.env.HABITS_DB_PASSWORD || process.env.DB_PASSWORD,
        database: process.env.HABITS_DB_NAME || 'habits_db',
    });

    console.log("Connected to MariaDB");

    const tables = [
        // Enhanced USERS table with timezone support
        `CREATE TABLE IF NOT EXISTS users (
            user_id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(50) NOT NULL UNIQUE,
            email VARCHAR(100) NOT NULL UNIQUE,
            password_hash VARCHAR(255) NOT NULL,
            timezone VARCHAR(50) DEFAULT 'UTC',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`,

        // Enhanced GROUPS table with visibility and profile picture support
        `CREATE TABLE IF NOT EXISTS groups (
            group_id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL UNIQUE,
            description TEXT,
            profile_picture VARCHAR(255) NULL,
            visibility ENUM('public', 'private') DEFAULT 'public',
            created_by INT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE CASCADE
        )`,

        // GROUP MEMBERS table (unchanged)
        `CREATE TABLE IF NOT EXISTS group_members (
            group_id INT NOT NULL,
            user_id INT NOT NULL,
            role ENUM('owner', 'admin', 'member') DEFAULT 'member',
            joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (group_id, user_id),
            FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )`,

        // Enhanced TASKS table with priority and due date
        `CREATE TABLE IF NOT EXISTS tasks (
            task_id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            group_id INT NULL,
            title VARCHAR(200) NOT NULL,
            description TEXT,
            priority ENUM('low', 'medium', 'high') DEFAULT 'medium',
            due_date DATE NULL,
            status ENUM('pending', 'completed') DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP NULL,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE SET NULL
        )`,

        // Enhanced HABITS table with category and activity status
        `CREATE TABLE IF NOT EXISTS habits (
            habit_id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            group_id INT NULL,
            title VARCHAR(200) NOT NULL,
            description TEXT,
            category VARCHAR(50) DEFAULT 'general',
            reward_points INT NOT NULL DEFAULT 10,
            target_frequency INT DEFAULT 1,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE SET NULL
        )`,

        // Enhanced HABIT LOGS table with date tracking and unique constraint
        `CREATE TABLE IF NOT EXISTS habit_logs (
            log_id INT AUTO_INCREMENT PRIMARY KEY,
            habit_id INT NOT NULL,
            user_id INT NOT NULL,
            log_date DATE NOT NULL,
            completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            points_earned INT NOT NULL,
            notes TEXT NULL,
            FOREIGN KEY (habit_id) REFERENCES habits(habit_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )`,

        // HABIT STREAKS table for tracking current and best streaks
        `CREATE TABLE IF NOT EXISTS habit_streaks (
            streak_id INT AUTO_INCREMENT PRIMARY KEY,
            habit_id INT NOT NULL,
            user_id INT NOT NULL,
            current_streak INT DEFAULT 0,
            best_streak INT DEFAULT 0,
            last_completed_date DATE NULL,
            FOREIGN KEY (habit_id) REFERENCES habits(habit_id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )`,

        // New GROUP TASKS table for group-specific tasks
        `CREATE TABLE IF NOT EXISTS group_tasks (
            task_id INT AUTO_INCREMENT PRIMARY KEY,
            group_id INT NOT NULL,
            created_by INT NOT NULL,
            title VARCHAR(200) NOT NULL,
            description TEXT,
            priority ENUM('low', 'medium', 'high') DEFAULT 'medium',
            due_date DATE NULL,
            status ENUM('pending', 'completed') DEFAULT 'pending',
            assigned_to INT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            completed_at TIMESTAMP NULL,
            completed_by INT NULL,
            FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE CASCADE,
            FOREIGN KEY (created_by) REFERENCES users(user_id) ON DELETE CASCADE,
            FOREIGN KEY (assigned_to) REFERENCES users(user_id) ON DELETE SET NULL,
            FOREIGN KEY (completed_by) REFERENCES users(user_id) ON DELETE SET NULL
        )`,

        // New GROUP INVITATIONS table for private group invites
        `CREATE TABLE IF NOT EXISTS group_invitations (
            invitation_id INT AUTO_INCREMENT PRIMARY KEY,
            group_id INT NOT NULL,
            invited_by INT NOT NULL,
            invited_user_email VARCHAR(100) NOT NULL,
            invitation_token VARCHAR(255) NOT NULL UNIQUE,
            status ENUM('pending', 'accepted', 'declined', 'expired') DEFAULT 'pending',
            expires_at TIMESTAMP NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            responded_at TIMESTAMP NULL,
            FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE CASCADE,
            FOREIGN KEY (invited_by) REFERENCES users(user_id) ON DELETE CASCADE
        )`
    ];

    // Database indexes for better performance
    const indexes = [
        // Users table indexes
        `CREATE INDEX IF NOT EXISTS idx_username ON users(username)`,
        `CREATE INDEX IF NOT EXISTS idx_email ON users(email)`,

        // Groups table indexes
        `CREATE INDEX IF NOT EXISTS idx_group_visibility ON groups(visibility)`,
        `CREATE INDEX IF NOT EXISTS idx_group_created_by ON groups(created_by)`,

        // Tasks table indexes
        `CREATE INDEX IF NOT EXISTS idx_user_status ON tasks(user_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_due_date ON tasks(due_date)`,
        `CREATE INDEX IF NOT EXISTS idx_group_tasks ON tasks(group_id, status)`,

        // Habits table indexes
        `CREATE INDEX IF NOT EXISTS idx_user_active ON habits(user_id, is_active)`,
        `CREATE INDEX IF NOT EXISTS idx_group_habits ON habits(group_id, is_active)`,

        // Habit logs table indexes
        `CREATE INDEX IF NOT EXISTS idx_user_date ON habit_logs(user_id, log_date)`,
        `CREATE INDEX IF NOT EXISTS idx_habit_date ON habit_logs(habit_id, log_date)`,

        // Unique constraint for habit logs (prevent duplicate daily logs)
        `CREATE UNIQUE INDEX IF NOT EXISTS unique_habit_date ON habit_logs(habit_id, user_id, log_date)`,

        // Habit streaks table indexes
        `CREATE UNIQUE INDEX IF NOT EXISTS unique_habit_user ON habit_streaks(habit_id, user_id)`,

        // Group tasks indexes
        `CREATE INDEX IF NOT EXISTS idx_group_task_status ON group_tasks(group_id, status)`,
        `CREATE INDEX IF NOT EXISTS idx_assigned_tasks ON group_tasks(assigned_to, status)`,

        // Group invitations indexes
        `CREATE INDEX IF NOT EXISTS idx_invitation_token ON group_invitations(invitation_token)`,
        `CREATE INDEX IF NOT EXISTS idx_invitation_email ON group_invitations(invited_user_email, status)`,
        `CREATE INDEX IF NOT EXISTS idx_invitation_expires ON group_invitations(expires_at, status)`
    ];

    try {
        // Create tables
        for (const sql of tables) {
            await connection.query(sql);
            const tableName = sql.match(/CREATE TABLE IF NOT EXISTS (\w+)/)[1];
            console.log(`✓ Table created/verified: ${tableName}`);
        }

        // Create indexes
        for (const sql of indexes) {
            try {
                await connection.query(sql);
                const indexName = sql.match(/(?:CREATE (?:UNIQUE )?INDEX IF NOT EXISTS |CREATE UNIQUE INDEX IF NOT EXISTS )(\w+)/)[1];
                console.log(`✓ Index created/verified: ${indexName}`);
            } catch (indexError) {
                // Some indexes might already exist, that's okay
                console.log(`ℹ Index already exists or skipped: ${indexError.message}`);
            }
        }

        // Add new columns to existing groups table if they don't exist
        try {
            await connection.query(`ALTER TABLE groups ADD COLUMN profile_picture VARCHAR(255) NULL`);
            console.log(`✓ Added profile_picture column to groups table`);
        } catch (error) {
            if (!error.message.includes('Duplicate column')) {
                console.log(`ℹ profile_picture column already exists or skipped`);
            }
        }

        try {
            await connection.query(`ALTER TABLE groups ADD COLUMN visibility ENUM('public', 'private') DEFAULT 'public'`);
            console.log(`✓ Added visibility column to groups table`);
        } catch (error) {
            if (!error.message.includes('Duplicate column')) {
                console.log(`ℹ visibility column already exists or skipped`);
            }
        }

        // Add admin role to group_members if it doesn't exist
        try {
            await connection.query(`ALTER TABLE group_members MODIFY COLUMN role ENUM('owner', 'admin', 'member') DEFAULT 'member'`);
            console.log(`✓ Updated group_members role enum to include admin`);
        } catch (error) {
            console.log(`ℹ group_members role enum update skipped: ${error.message}`);
        }

        // Create enhanced leaderboard view
        await connection.query(`
            CREATE OR REPLACE VIEW leaderboard AS
            SELECT 
                u.user_id,
                u.username,
                gm.group_id,
                g.name AS group_name,
                COALESCE(SUM(hl.points_earned), 0) AS total_points,
                COUNT(DISTINCT hl.log_date) AS total_habit_days,
                COUNT(DISTINCT hl.habit_id) AS active_habits,
                ROUND(AVG(hl.points_earned), 2) AS avg_points_per_day
            FROM users u
            LEFT JOIN habit_logs hl ON u.user_id = hl.user_id 
                AND hl.log_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
            LEFT JOIN group_members gm ON gm.user_id = u.user_id
            LEFT JOIN groups g ON g.group_id = gm.group_id
            GROUP BY u.user_id, gm.group_id
            ORDER BY total_points DESC
        `);
        console.log("✓ Enhanced leaderboard view created");

        // Create daily progress view
        await connection.query(`
            CREATE OR REPLACE VIEW daily_progress AS
            SELECT 
                u.user_id,
                u.username,
                DATE(hl.completed_at) as log_date,
                COUNT(hl.log_id) as habits_completed,
                SUM(hl.points_earned) as daily_points
            FROM users u
            LEFT JOIN habit_logs hl ON u.user_id = hl.user_id
            WHERE hl.log_date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
            GROUP BY u.user_id, DATE(hl.completed_at)
            ORDER BY log_date DESC, daily_points DESC
        `);
        console.log("✓ Daily progress view created");

        // Create group statistics view
        await connection.query(`
            CREATE OR REPLACE VIEW group_stats AS
            SELECT 
                g.group_id,
                g.name,
                g.visibility,
                COUNT(DISTINCT gm.user_id) as member_count,
                COUNT(DISTINCT h.habit_id) as group_habits,
                COUNT(DISTINCT gt.task_id) as group_tasks,
                COALESCE(SUM(hl.points_earned), 0) as total_points,
                DATEDIFF(CURDATE(), g.created_at) as days_active
            FROM groups g
            LEFT JOIN group_members gm ON g.group_id = gm.group_id
            LEFT JOIN habits h ON g.group_id = h.group_id AND h.is_active = TRUE
            LEFT JOIN group_tasks gt ON g.group_id = gt.group_id
            LEFT JOIN habit_logs hl ON hl.user_id IN (
                SELECT user_id FROM group_members WHERE group_id = g.group_id
            )
            GROUP BY g.group_id
            ORDER BY member_count DESC, total_points DESC
        `);
        console.log("✓ Group statistics view created");

        // Check if we need to migrate existing data
        const [existingLogs] = await connection.query(
            "SELECT COUNT(*) as count FROM habit_logs WHERE log_date IS NULL"
        );
        
        if (existingLogs[0].count > 0) {
            console.log(`📦 Found ${existingLogs[0].count} habit logs without log_date, updating...`);
            await connection.query(`
                UPDATE habit_logs 
                SET log_date = DATE(completed_at) 
                WHERE log_date IS NULL
            `);
            console.log("✓ Existing habit logs migrated with log_date");
        }

        // Initialize streaks for existing habits without streak records
        const [habitsWithoutStreaks] = await connection.query(`
            SELECT h.habit_id, h.user_id 
            FROM habits h 
            LEFT JOIN habit_streaks hs ON h.habit_id = hs.habit_id AND h.user_id = hs.user_id
            WHERE hs.streak_id IS NULL
        `);

        if (habitsWithoutStreaks.length > 0) {
            console.log(`📦 Found ${habitsWithoutStreaks.length} habits without streak records, initializing...`);
            for (const habit of habitsWithoutStreaks) {
                await connection.query(
                    "INSERT INTO habit_streaks (habit_id, user_id) VALUES (?, ?)",
                    [habit.habit_id, habit.user_id]
                );
            }
            console.log("✓ Streak records initialized for existing habits");
        }

        // Set default visibility for existing groups
        const [groupsWithoutVisibility] = await connection.query(`
            SELECT COUNT(*) as count FROM groups WHERE visibility IS NULL
        `);
        
        if (groupsWithoutVisibility[0].count > 0) {
            console.log(`📦 Found ${groupsWithoutVisibility[0].count} groups without visibility, setting to public...`);
            await connection.query(`
                UPDATE groups 
                SET visibility = 'public' 
                WHERE visibility IS NULL
            `);
            console.log("✓ Existing groups set to public visibility");
        }

        console.log("\n🎉 Database setup completed successfully!");
        console.log("\nDatabase structure:");
        console.log("├── users (with timezone support)");
        console.log("├── groups (with visibility & profile pictures)");
        console.log("├── group_members (with admin role)");
        console.log("├── group_tasks (new: group-specific tasks)");
        console.log("├── group_invitations (new: private group invites)");
        console.log("├── tasks (with priority & due dates)");
        console.log("├── habits (with categories & activity status)");
        console.log("├── habit_logs (with date tracking & unique constraints)");
        console.log("├── habit_streaks (current & best streaks)");
        console.log("├── leaderboard view (enhanced with metrics)");
        console.log("├── daily_progress view (weekly progress tracking)");
        console.log("└── group_stats view (new: group analytics)");

    } catch (err) {
        console.error("❌ Error setting up database:", err);
        throw err;
    } finally {
        await connection.end();
        console.log("\n🔌 Database connection closed.");
    }
}

// Run the setup
setupDatabase().catch(console.error);