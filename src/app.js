const express = require("express");
const cors = require("../middleware/cors");
const { loginLimiter, generalLimiter, harshLimiter } = require("../middleware/rateLimiter");
const { errorHandler, ApiError } = require("../middleware/errorHandler");
const { isTrainer, isClient, verifyRole } = require("../middleware/roleMiddleware");

const app = express();

// Parse JSON body
app.use(express.json({ limit: '10kb' }));

// CORS middleware
app.use(cors);

// Rate limiting
app.use('/api/', generalLimiter);

// Health check route
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// Base API route
app.use('/api/v1', require('../routes/api'));

// Auth routes
app.use('/api/v1/auth', require('../routes/auth'));

// Unknown route handler - 404
app.use((req, res, next) => {
  next(new ApiError(404, `Route ${req.originalUrl} not found`));
});

// Custom error handler (should be placed after all other middleware)
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = app;
