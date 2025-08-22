import express from 'ultimate-express';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config();

export default function createGroupsRouter(habitsDb) {
    const habits = express.Router();
    const base_route = '/habits';

    // CORS middleware
    habits.use((req, res, next) => {
        res.header("Access-Control-Allow-Origin", "*");
        res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
        res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        next();
    });

    // JWT middleware (can also be extracted if reused)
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

    // ===================
    // GROUPS ROUTEN
    // ===================

    // Groups page
    habits.get(`${base_route}/groups`, (req, res) => {
        res.render('habits/groups');
    });

    // Get user's groups
    habits.get(`${base_route}/user/groups`, authenticateToken, async (req, res) => {
        try {
            const query = `
        SELECT g.*, gm.role, gm.joined_at,
                COUNT(DISTINCT gm2.user_id) as member_count,
                COALESCE(SUM(hl.points_earned), 0) as total_points,
                DATEDIFF(CURDATE(), g.created_at) as created_days
        FROM groups g
        JOIN group_members gm ON g.group_id = gm.group_id
        LEFT JOIN group_members gm2 ON g.group_id = gm2.group_id
        LEFT JOIN habit_logs hl ON hl.user_id IN (
            SELECT user_id FROM group_members WHERE group_id = g.group_id
        )
        WHERE gm.user_id = ?
        GROUP BY g.group_id
        ORDER BY gm.joined_at DESC
        `;

            const [rows] = await habitsDb.connection.execute(query, [req.user.user_id]);
            res.json(rows);
        } catch (error) {
            console.error('Get user groups error:', error);
            res.status(500).json({
                error: 'Failed to fetch groups'
            });
        }
    });

    // Get public groups
    habits.get(`${base_route}/groups/public`, authenticateToken, async (req, res) => {
        try {
            const query = `
        SELECT g.*, u.username as creator_name,
                COUNT(DISTINCT gm.user_id) as member_count,
                COALESCE(SUM(hl.points_earned), 0) as total_points,
                DATEDIFF(CURDATE(), g.created_at) as created_days
        FROM groups g
        JOIN users u ON g.created_by = u.user_id
        LEFT JOIN group_members gm ON g.group_id = gm.group_id
        LEFT JOIN habit_logs hl ON hl.user_id IN (
            SELECT user_id FROM group_members WHERE group_id = g.group_id
        )
        WHERE g.visibility = 'public' 
            AND g.group_id NOT IN (
            SELECT group_id FROM group_members WHERE user_id = ?
            )
        GROUP BY g.group_id
        ORDER BY member_count DESC, g.created_at DESC
        LIMIT 20
        `;

            const [rows] = await habitsDb.connection.execute(query, [req.user.user_id]);
            res.json(rows);
        } catch (error) {
            console.error('Get public groups error:', error);
            res.status(500).json({
                error: 'Failed to fetch public groups'
            });
        }
    });

    // Create a new group
    habits.post(`${base_route}/groups`, authenticateToken, async (req, res) => {
        try {
            const {
                name,
                description,
                visibility = 'public'
            } = req.body;

            if (!name) {
                return res.status(400).json({
                    error: 'Group name is required'
                });
            }

            // Insert group
            const groupQuery = 'INSERT INTO groups (name, description, created_by, visibility) VALUES (?, ?, ?, ?)';
            const [groupResult] = await habitsDb.connection.execute(groupQuery, [
                name, description, req.user.user_id, visibility
            ]);

            // Add creator as owner
            const memberQuery = 'INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, "owner")';
            await habitsDb.connection.execute(memberQuery, [groupResult.insertId, req.user.user_id]);

            res.status(201).json({
                message: 'Group created successfully',
                group_id: groupResult.insertId
            });

        } catch (error) {
            console.error('Create group error:', error);
            if (error.code === 'ER_DUP_ENTRY') {
                res.status(409).json({
                    error: 'Group name already exists'
                });
            } else {
                res.status(500).json({
                    error: 'Failed to create group'
                });
            }
        }
    });

    // Join a group
    habits.post(`${base_route}/groups/:group_id/join`, authenticateToken, async (req, res) => {
        try {
            const {
                group_id
            } = req.params;

            // Check if group exists and is public
            const groupQuery = 'SELECT * FROM groups WHERE group_id = ? AND visibility = "public"';
            const [groupRows] = await habitsDb.connection.execute(groupQuery, [group_id]);

            if (groupRows.length === 0) {
                return res.status(404).json({
                    error: 'Group not found or not public'
                });
            }

            // Check if already a member
            const memberQuery = 'SELECT * FROM group_members WHERE group_id = ? AND user_id = ?';
            const [memberRows] = await habitsDb.connection.execute(memberQuery, [group_id, req.user.user_id]);

            if (memberRows.length > 0) {
                return res.status(409).json({
                    error: 'Already a member of this group'
                });
            }

            // Add as member
            const joinQuery = 'INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, "member")';
            await habitsDb.connection.execute(joinQuery, [group_id, req.user.user_id]);

            res.status(201).json({
                message: 'Successfully joined group'
            });

        } catch (error) {
            console.error('Join group error:', error);
            res.status(500).json({
                error: 'Failed to join group'
            });
        }
    });

    // Get group details
    habits.get(`${base_route}/groups/:group_id`, authenticateToken, async (req, res) => {
        try {
            const {
                group_id
            } = req.params;

            // Check if user is a member
            const memberQuery = 'SELECT role FROM group_members WHERE group_id = ? AND user_id = ?';
            const [memberRows] = await habitsDb.connection.execute(memberQuery, [group_id, req.user.user_id]);

            if (memberRows.length === 0) {
                return res.status(403).json({
                    error: 'Not a member of this group'
                });
            }

            // Get group details
            const groupQuery = `
        SELECT g.*, u.username as creator_name,
                COUNT(DISTINCT gm.user_id) as member_count
        FROM groups g
        JOIN users u ON g.created_by = u.user_id
        LEFT JOIN group_members gm ON g.group_id = gm.group_id
        WHERE g.group_id = ?
        GROUP BY g.group_id
        `;
            const [groupRows] = await habitsDb.connection.execute(groupQuery, [group_id]);

            if (groupRows.length === 0) {
                return res.status(404).json({
                    error: 'Group not found'
                });
            }

            res.json({
                ...groupRows[0],
                user_role: memberRows[0].role
            });

        } catch (error) {
            console.error('Get group details error:', error);
            res.status(500).json({
                error: 'Failed to fetch group details'
            });
        }
    });

    return habits;
}