const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const router = express.Router();

// JWT secret sementara
const JWT_SECRET = 'flowfits-secret-key';

// Demo user sementara karena database belum terhubung
const demoUser = {
  id: 'demo-user-001',
  email: 'demo@flowfits.com',
  fullName: 'FlowFits Demo User',
  role: 'CLIENT',
};

// Password demo: flowfits123
const demoPasswordHash = bcrypt.hashSync('flowfits123', 10);

// LOGIN
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validasi input
    if (!email || !password) {
      return res.status(400).json({
        status: 'fail',
        message: 'Email dan password wajib diisi',
      });
    }

    // Cek email
    if (email !== demoUser.email) {
      return res.status(401).json({
        status: 'fail',
        message: 'Email atau password salah',
      });
    }

    // Cek password
    const passwordMatch = await bcrypt.compare(
      password,
      demoPasswordHash
    );

    if (!passwordMatch) {
      return res.status(401).json({
        status: 'fail',
        message: 'Email atau password salah',
      });
    }

    // Buat JWT token
    const token = jwt.sign(
      {
        id: demoUser.id,
        email: demoUser.email,
        role: demoUser.role,
      },
      JWT_SECRET,
      {
        expiresIn: '1d',
      }
    );

    return res.status(200).json({
      status: 'success',
      message: 'Login berhasil',
      data: {
        token,
        user: demoUser,
      },
    });

  } catch (error) {
    console.error(error);

    return res.status(500).json({
      status: 'error',
      message: 'Terjadi kesalahan pada server',
    });
  }
});

// GET CURRENT USER
router.get('/me', (req, res) => {
  try {
    const authHeader = req.headers.authorization;

    // Cek token
    if (!authHeader) {
      return res.status(401).json({
        status: 'fail',
        message: 'Token tidak ditemukan',
      });
    }

    const parts = authHeader.split(' ');

    // Cek format Bearer token
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return res.status(401).json({
        status: 'fail',
        message: 'Format token tidak valid',
      });
    }

    const token = parts[1];

    // Verifikasi token
    const decoded = jwt.verify(token, JWT_SECRET);

    return res.status(200).json({
      status: 'success',
      message: 'User data berhasil diambil',
      data: {
        user: {
          id: decoded.id,
          email: decoded.email,
          role: decoded.role,
        },
      },
    });

  } catch (error) {
    return res.status(401).json({
      status: 'fail',
      message: 'Token tidak valid atau sudah expired',
    });
  }
});

// LOGOUT
router.post('/logout', (req, res) => {
  return res.status(200).json({
    status: 'success',
    message: 'Logout berhasil',
  });
});

module.exports = router;