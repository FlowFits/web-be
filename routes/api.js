const express = require('express');
const router = express.Router();

// Users routes
router.get('/users', (req, res) => {
  res.json({ message: 'Get all users' });
});

router.post('/users', (req, res) => {
  res.status(201).json({ message: 'Create user' });
});

router.get('/users/:id', (req, res) => {
  res.json({ message: 'Get user by ID' });
});

router.put('/users/:id', (req, res) => {
  res.json({ message: 'Update user' });
});

router.delete('/users/:id', (req, res) => {
  res.json({ message: 'Delete user' });
});

// Health profile routes

// GET health profile
router.get('/health-profile', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Health profile berhasil diambil',
    data: {
      healthProfile: null,
    },
  });
});

// POST health profile
router.post('/health-profile', (req, res) => {
  const {
    currentWeight,
    height,
    goal,
    injuries,
    allergies,
  } = req.body;

  // Validation
  if (!currentWeight || !height || !goal) {
    return res.status(400).json({
      status: 'fail',
      message: 'currentWeight, height, dan goal wajib diisi',
    });
  }

  res.status(201).json({
    status: 'success',
    message: 'Health profile berhasil dibuat',
    data: {
      healthProfile: {
        currentWeight,
        height,
        goal,
        injuries: injuries || [],
        allergies: allergies || [],
      },
    },
  });
});

// PUT health profile
router.put('/health-profile', (req, res) => {
  const {
    currentWeight,
    height,
    goal,
    injuries,
    allergies,
  } = req.body;

  // Validation
  if (!currentWeight || !height || !goal) {
    return res.status(400).json({
      status: 'fail',
      message: 'currentWeight, height, dan goal wajib diisi',
    });
  }

  res.status(200).json({
    status: 'success',
    message: 'Health profile berhasil diperbarui',
    data: {
      healthProfile: {
        currentWeight,
        height,
        goal,
        injuries: injuries || [],
        allergies: allergies || [],
      },
    },
  });
});

// Weekly plans routes

router.get('/weekly-plans', (req, res) => {
  res.json({ message: 'Get all weekly plans' });
});

router.post('/weekly-plans', (req, res) => {
  res.status(201).json({ message: 'Create weekly plan' });
});

router.get('/weekly-plans/:id', (req, res) => {
  res.json({ message: 'Get weekly plan by ID' });
});

// GET trainer clients
router.get('/trainer/clients', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Get trainer clients',
    data: {
      clients: [],
    },
  });
});

// GET weekly plan detail
router.get('/plans/weekly/:id', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Get weekly plan by ID',
    data: {
      weeklyPlan: null,
    },
  });
});

// PUT weekly plan override
router.put('/plans/weekly/:id/override', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Weekly plan berhasil di-override',
    data: {
      weeklyPlan: req.body,
    },
  });
});

// PATCH weekly plan approve
router.patch('/plans/weekly/:id/approve', (req, res) => {
  const { id } = req.params;

  res.status(200).json({
    status: 'success',
    message: 'Weekly plan berhasil di-approve',
    data: {
      weeklyPlan: {
        id: id,
        status: 'approved',
      },
    },
  });
});

// Workout plans routes

router.get('/workout-plans', (req, res) => {
  res.json({ message: 'Get all workout plans' });
});

router.post('/workout-plans', (req, res) => {
  res.status(201).json({ message: 'Create workout plan' });
});

router.get('/workout-plans/:id', (req, res) => {
  res.json({ message: 'Get workout plan by ID' });
});

// Workout items routes

router.get('/workout-items', (req, res) => {
  res.json({ message: 'Get all workout items' });
});

router.post('/workout-items', (req, res) => {
  res.status(201).json({ message: 'Create workout item' });
});

// Meal plans routes

router.get('/meal-plans', (req, res) => {
  res.json({ message: 'Get all meal plans' });
});

router.post('/meal-plans', (req, res) => {
  res.status(201).json({ message: 'Create meal plan' });
});

// Meal items routes

router.get('/meal-items', (req, res) => {
  res.json({ message: 'Get all meal items' });
});

router.post('/meal-items', (req, res) => {
  res.status(201).json({ message: 'Create meal item' });
});

// Daily logs routes

router.get('/daily-logs', (req, res) => {
  res.json({ message: 'Get all daily logs' });
});

router.post('/daily-logs', (req, res) => {
  res.status(201).json({ message: 'Create daily log' });
});

// Daily workout logs routes

router.get('/daily-workout-logs', (req, res) => {
  res.json({ message: 'Get all daily workout logs' });
});

router.post('/daily-workout-logs', (req, res) => {
  res.status(201).json({ message: 'Create daily workout log' });
});

// Daily meal logs routes

router.get('/daily-meal-logs', (req, res) => {
  res.json({ message: 'Get all daily meal logs' });
});

router.post('/daily-meal-logs', (req, res) => {
  res.status(201).json({ message: 'Create daily meal log' });
});

module.exports = router;
