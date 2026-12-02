import 'dotenv/config';
import mysql from 'mysql2/promise';

// The one database connection. Imports nothing else from the app, so anything may use it.
export const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    port: Number(process.env.DB_PORT) || 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

export const connectToDatabase = async () => {
    try {
        await pool.query('SELECT 1');
        console.log("Successfully connected to MySQL.");
    } catch (error) {
        console.error("Failed to connect to MySQL:", error);
        throw error;
    }
};
