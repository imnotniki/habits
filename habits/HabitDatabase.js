import mysql from 'mysql2/promise';
import Database from '../database.js';

class HabitDatabase extends Database {
    constructor() {
        super(); 
        this.dbName = process.env.HABITS_DB_NAME || 'habits_db';
    }

    async connect() {
        try {
            this.connection = await this.mysql.createConnection({
                host: process.env.HABITS_DB_HOST || process.env.DB_HOST || 'localhost',
                port: process.env.HABITS_DB_PORT || process.env.DB_PORT || 3306,
                user: process.env.HABITS_DB_USER || process.env.DB_USER,
                password: process.env.HABITS_DB_PASSWORD || process.env.DB_PASSWORD,
                database: this.dbName,
            });

            console.log('Connected to Habits database');
        } catch (error) {
            console.error('Habits DB connection failed:', error.message);
            throw error;
        }
    }

    async checkDatabaseExists() {
        try {
            const connection = await mysql.createConnection({
                host: process.env.HABITS_DB_HOST || process.env.DB_HOST || 'localhost',
                port: process.env.HABITS_DB_PORT || process.env.DB_PORT || 3306,
                user: process.env.HABITS_DB_USER || process.env.DB_USER,
                password: process.env.HABITS_DB_PASSWORD || process.env.DB_PASSWORD,
            });

            await connection.query(`CREATE DATABASE IF NOT EXISTS \`${this.dbName}\`;`);
            console.log(`Success! Database "${this.dbName}" exists!`);
            await connection.end();
        } catch (error) {
            console.error('Failed! Habits DB does not exist:', error.message);
            throw error;
        }
    }

    /**
     * Insert a new user into the habits.users table
     * @param {string} username - username (max 32 chars)
     * @param {string} hashedPassword - SHA512 hashed password
     * @returns {number} userid
     */
    async addUser(username, hashedPassword) {
        try {
            const [result] = await this.connection.execute(
                `INSERT INTO users (username, password) VALUES (?, ?)`,
                [username, hashedPassword]
            );

            console.log(`User "${username}" added with id ${result.insertId}`);
            return result.insertId;
        } catch (error) {
            console.error('Failed to add user:', error.message);
            throw error;
        }
    }

    static async create() {
        const db = new HabitDatabase();
        await db.checkDatabaseExists();
        await db.connect();
        return db;
    }
}

export default HabitDatabase;