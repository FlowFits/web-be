const { betterAuth } = require('better-auth');
const { emailOTP } = require('better-auth/plugins');
const pool = require('./database');

const recentOtps = new Map();

const auth = betterAuth({
  database: pool,
  baseURL: process.env.BASE_URL || 'http://localhost:5000',
  secret: process.env.JWT_SECRET || '0e3cf2f1a128823c7880fb4a7d2caa400958252f1ce0f3112b2a17238b350832c81a69a8fce3a0587ad7e1a37c915300',
  plugins: [
    emailOTP({
      async sendVerificationOTP({ email, otp, type }) {
        console.log(`[Better-Auth OTP] ${type} sent to ${email}: ${otp}`);
        recentOtps.set(email.toLowerCase(), {
          otp,
          type,
          expiresAt: Date.now() + 10 * 60 * 1000,
        });
      },
      expiresIn: 600, // 10 minutes
      otpLength: 6,
    }),
  ],
});

module.exports = {
  auth,
  recentOtps,
};

