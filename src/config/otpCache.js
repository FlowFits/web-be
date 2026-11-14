// Cache OTP in-memory untuk dev/test.
// Sumber kebenaran tetap tabel verification.
const recentOtps = new Map();

module.exports = { recentOtps };
