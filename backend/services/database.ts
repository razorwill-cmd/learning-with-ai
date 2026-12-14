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

export const connectToDatabase = async (maxAttempts = 15) => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            await pool.query('SELECT 1');
            console.log(`Successfully connected to MySQL${attempt > 1 ? ` (attempt ${attempt}/${maxAttempts})` : ''}.`);
            return;
        } catch (error: any) {
            lastError = error;
            const delayMs = Math.min(5000, attempt * 1000);
            console.warn(`[db] MySQL connection attempt ${attempt}/${maxAttempts} failed (${error?.code || error?.message || 'unknown'}). Retrying in ${delayMs}ms...`);
            if (attempt < maxAttempts) {
                await new Promise(resolve => setTimeout(resolve, delayMs));
            }
        }
    }
    console.error("Failed to connect to MySQL after retries:", lastError);
    throw lastError;
};
