const PORT = process.env.PORT || 5000;

const bearerSecurity = [{ bearerAuth: [] }];

const standardErrorResponses = {
  400: { $ref: '#/components/responses/BadRequest' },
  401: { $ref: '#/components/responses/Unauthorized' },
  403: { $ref: '#/components/responses/Forbidden' },
  404: { $ref: '#/components/responses/NotFound' },
};

const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'FlowFits Backend API',
    version: '1.0.0',
    description:
      'REST API documentation for FlowFits backend (Auth, AI Weekly Plan & Evaluation Generator, Trainer/Client Management, Health Profile, Weekly Plans, Daily Logs, Foods & Exercises Catalog).',
  },
  servers: [
    {
      url: process.env.SWAGGER_SERVER_URL || `http://localhost:${PORT}`,
      description: 'Backend API Server',
    },
  ],
  tags: [
    { name: 'Health', description: 'Server health check' },
    { name: 'Auth', description: 'Authentication, OTP, and session endpoints' },
    { name: 'AI', description: 'AI onboarding, weekly plan generation, status, and jobs' },
    { name: 'Users', description: 'User management and avatars' },
    { name: 'Health Profile', description: 'Client health profile and metrics' },
    { name: 'Client Preferences', description: 'Dietary, allergy, equipment, and workout schedule preferences' },
    { name: 'Weekly Plans', description: 'Weekly plan lifecycle, publish, lock, override, and versions' },
    { name: 'Weekly Reports', description: 'Weekly compliance reports and AI evaluations' },
    { name: 'Daily Step Targets', description: 'Server-authoritative daily step targets and trainer overrides' },
    { name: 'Trainer & Invites', description: 'Trainer-client relationships and invite workflow' },
    { name: 'Workout Plans & Items', description: 'Daily workout plans and exercise items' },
    { name: 'Meal Plans & Items', description: 'Daily meal plans and meal items' },
    { name: 'Daily Logs & Today', description: 'Daily workout/meal logging, stats, and today overview' },
    { name: 'Catalog', description: 'Foods, AI food calorie estimation, and exercises catalog' },
    { name: 'Custom Meals', description: 'Client custom meal logs and substitutions' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT token obtained from POST /api/v1/auth/login or /register',
      },
    },
    schemas: {
      SuccessResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          message: { type: 'string', example: 'Berhasil' },
          data: { type: 'object', nullable: true },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'error' },
          message: { type: 'string', example: 'Terjadi kesalahan' },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['email', 'password', 'fullName'],
        properties: {
          email: { type: 'string', format: 'email', example: 'client@flowfits.test' },
          password: { type: 'string', minLength: 6, example: 'password123' },
          fullName: { type: 'string', example: 'Bima Pratama' },
          role: { type: 'string', enum: ['CLIENT', 'TRAINER'], default: 'CLIENT' },
          emailVerification: { type: 'boolean', default: false },
          trainerCode: { type: 'string', nullable: true, example: 'TRN-ABC123' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'trainer@flowfits.test' },
          password: { type: 'string', example: 'password123' },
        },
      },
      GenerateAiWeeklyPlanRequest: {
        type: 'object',
        required: ['clientId'],
        properties: {
          clientId: { type: 'string', format: 'uuid' },
          weekStart: { type: 'string', format: 'date', nullable: true, example: '2026-12-21' },
          weekNumber: { type: 'integer', nullable: true, example: 2 },
          notes: { type: 'string', nullable: true, example: 'Fokus kardio ringan dan protein tinggi' },
          publishMode: {
            type: 'string',
            enum: ['auto', 'schedule', 'now'],
            default: 'auto',
          },
        },
      },
      HealthProfileRequest: {
        type: 'object',
        properties: {
          userId: { type: 'string', format: 'uuid', description: 'Optional for CLIENT (defaults to self)' },
          currentWeight: { type: 'number', example: 75 },
          height: { type: 'number', example: 172 },
          age: { type: 'integer', example: 27 },
          gender: { type: 'string', enum: ['MALE', 'FEMALE'], example: 'MALE' },
          goal: {
            type: 'string',
            enum: ['WEIGHT_LOSS', 'MUSCLE_GAIN', 'MAINTENANCE'],
            example: 'WEIGHT_LOSS',
          },
          activityLevel: {
            type: 'string',
            enum: ['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE'],
            example: 'MODERATE',
          },
          experienceLevel: {
            type: 'string',
            enum: ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'],
            example: 'INTERMEDIATE',
          },
          injuries: { type: 'array', items: { type: 'string' }, example: [] },
          allergies: { type: 'array', items: { type: 'string' }, example: ['peanut'] },
        },
      },
      ClientPreferencesRequest: {
        type: 'object',
        properties: {
          userId: { type: 'string', format: 'uuid' },
          dietaryPattern: {
            type: 'string',
            enum: ['OMNIVORE', 'VEGETARIAN', 'VEGAN', 'PESCATARIAN'],
            example: 'OMNIVORE',
          },
          halalRequired: { type: 'boolean', example: true },
          foodDislikes: { type: 'array', items: { type: 'string' }, example: [] },
          foodIntolerances: { type: 'array', items: { type: 'string' }, example: [] },
          equipmentAccess: {
            type: 'string',
            enum: ['BODYWEIGHT', 'HOME_DUMBBELL', 'FULL_GYM'],
            example: 'FULL_GYM',
          },
          workoutFrequency: { type: 'string', example: '4 Hari / Minggu' },
          workoutDays: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'],
            },
            example: ['MONDAY', 'TUESDAY', 'THURSDAY', 'SATURDAY'],
          },
          mealFrequency: { type: 'integer', example: 3 },
        },
      },
      FoodEstimateRequest: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', example: '1 piring nasi goreng ayam' },
        },
      },
    },
    responses: {
      BadRequest: {
        description: 'Bad Request / Validation Error',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      Unauthorized: {
        description: 'Unauthorized (missing or invalid JWT)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      Forbidden: {
        description: 'Forbidden (insufficient role or access)',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
      NotFound: {
        description: 'Resource not found',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
    },
  },
  paths: {
    // ============================================================
    // HEALTH
    // ============================================================
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check endpoint',
        responses: {
          200: {
            description: 'Server is running',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    message: { type: 'string', example: 'Server is running' },
                  },
                },
              },
            },
          },
        },
      },
    },

    // ============================================================
    // AUTH
    // ============================================================
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register new CLIENT or TRAINER account',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } } },
        },
        responses: {
          201: { description: 'User registered', content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } } },
          400: standardErrorResponses[400],
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login and obtain JWT token',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } },
        },
        responses: {
          200: { description: 'Login successful', content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } } },
          401: standardErrorResponses[401],
        },
      },
    },
    '/api/v1/auth/otp/send': {
      post: {
        tags: ['Auth'],
        summary: 'Send OTP code to email',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  type: { type: 'string', enum: ['forget-password', 'register'], default: 'forget-password' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'OTP sent' }, 400: standardErrorResponses[400] },
      },
    },
    '/api/v1/auth/otp/verify': {
      post: {
        tags: ['Auth'],
        summary: 'Verify OTP code',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'otp'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  otp: { type: 'string', example: '123456' },
                  type: { type: 'string', enum: ['forget-password', 'register'], default: 'forget-password' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'OTP valid' }, 400: standardErrorResponses[400] },
      },
    },
    '/api/v1/auth/reset-password': {
      post: {
        tags: ['Auth'],
        summary: 'Reset password using verified OTP',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'otp', 'newPassword'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  otp: { type: 'string' },
                  newPassword: { type: 'string', minLength: 6 },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Password reset successful' }, 400: standardErrorResponses[400] },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get current authenticated user profile',
        security: bearerSecurity,
        responses: { 200: { description: 'Current user data' }, 401: standardErrorResponses[401] },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Logout current session',
        responses: { 200: { description: 'Logged out' } },
      },
    },

    // ============================================================
    // AI
    // ============================================================
    '/api/v1/ai/onboarding/first-plan': {
      post: {
        tags: ['AI'],
        summary: 'Generate Week 1 AI weekly plan for CLIENT onboarding (idempotent)',
        security: bearerSecurity,
        responses: {
          201: { description: 'Week 1 AI plan generated and auto-published' },
          200: { description: 'Week 1 plan already exists' },
          403: standardErrorResponses[403],
        },
      },
    },
    '/api/v1/ai/status': {
      get: {
        tags: ['AI'],
        summary: 'Check AI provider configuration status (TRAINER)',
        security: bearerSecurity,
        responses: { 200: { description: 'AI provider status' }, 403: standardErrorResponses[403] },
      },
    },
    '/api/v1/ai/weekly-plans/generate': {
      post: {
        tags: ['AI'],
        summary: 'Generate AI weekly plan (workout, meal, coach overview) for a client (TRAINER)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/GenerateAiWeeklyPlanRequest' },
            },
          },
        },
        responses: {
          201: { description: 'Weekly plan generated successfully' },
          400: standardErrorResponses[400],
          403: standardErrorResponses[403],
          409: { description: 'Weekly plan already exists for that weekStart' },
          422: { description: 'AI output validation error' },
        },
      },
    },
    '/api/v1/ai/jobs': {
      get: {
        tags: ['AI'],
        summary: 'List AI generation jobs for a client (TRAINER)',
        security: bearerSecurity,
        parameters: [
          { name: 'clientId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'limit', in: 'query', required: false, schema: { type: 'integer', default: 20 } },
        ],
        responses: { 200: { description: 'List of AI generation jobs' }, 400: standardErrorResponses[400] },
      },
    },
    '/api/v1/ai/jobs/{id}': {
      get: {
        tags: ['AI'],
        summary: 'Get AI generation job detail and linked weekly plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Job detail' }, 404: standardErrorResponses[404] },
      },
    },

    // ============================================================
    // USERS
    // ============================================================
    '/api/v1/users': {
      get: {
        tags: ['Users'],
        summary: 'List all users (ADMIN)',
        security: bearerSecurity,
        responses: { 200: { description: 'User list' } },
      },
      post: {
        tags: ['Users'],
        summary: 'Create user (ADMIN)',
        security: bearerSecurity,
        responses: { 201: { description: 'User created' } },
      },
    },
    '/api/v1/users/{id}': {
      get: {
        tags: ['Users'],
        summary: 'Get user by ID',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'User detail' }, 404: standardErrorResponses[404] },
      },
      put: {
        tags: ['Users'],
        summary: 'Update user profile',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'User updated' } },
      },
      delete: {
        tags: ['Users'],
        summary: 'Delete user (ADMIN)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'User deleted' } },
      },
    },
    '/api/v1/users/{id}/avatar': {
      post: {
        tags: ['Users'],
        summary: 'Upload user avatar (multipart/form-data)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          content: {
            'multipart/form-data': {
              schema: { type: 'object', properties: { avatar: { type: 'string', format: 'binary' } } },
            },
          },
        },
        responses: { 200: { description: 'Avatar uploaded' } },
      },
      delete: {
        tags: ['Users'],
        summary: 'Delete user avatar',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Avatar deleted' } },
      },
    },

    // ============================================================
    // HEALTH PROFILE & CLIENT PREFERENCES
    // ============================================================
    '/api/v1/health-profile': {
      get: {
        tags: ['Health Profile'],
        summary: 'Get client health profile',
        security: bearerSecurity,
        parameters: [{ name: 'userId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Health profile data' } },
      },
      post: {
        tags: ['Health Profile'],
        summary: 'Create client health profile',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthProfileRequest' } } },
        },
        responses: { 201: { description: 'Health profile created' } },
      },
      put: {
        tags: ['Health Profile'],
        summary: 'Update client health profile',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthProfileRequest' } } },
        },
        responses: { 200: { description: 'Health profile updated' } },
      },
      delete: {
        tags: ['Health Profile'],
        summary: 'Delete client health profile',
        security: bearerSecurity,
        parameters: [{ name: 'userId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Health profile deleted' } },
      },
    },
    '/api/v1/client-preferences': {
      get: {
        tags: ['Client Preferences'],
        summary: 'Get client dietary & workout preferences',
        security: bearerSecurity,
        parameters: [{ name: 'userId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Client preferences' } },
      },
      put: {
        tags: ['Client Preferences'],
        summary: 'Upsert client preferences',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ClientPreferencesRequest' } } },
        },
        responses: { 200: { description: 'Client preferences saved' } },
      },
    },

    // ============================================================
    // WEEKLY PLANS & REPORTS
    // ============================================================
    '/api/v1/weekly-plans': {
      get: {
        tags: ['Weekly Plans'],
        summary: 'List weekly plans for client',
        security: bearerSecurity,
        parameters: [{ name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plans list' } },
      },
      post: {
        tags: ['Weekly Plans'],
        summary: 'Create weekly plan manually (TRAINER)',
        security: bearerSecurity,
        responses: { 201: { description: 'Weekly plan created' } },
      },
    },
    '/api/v1/weekly-plans/{id}': {
      get: {
        tags: ['Weekly Plans'],
        summary: 'Get weekly plan detail (includes workoutPlans & mealPlans)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plan detail' }, 404: standardErrorResponses[404] },
      },
      delete: {
        tags: ['Weekly Plans'],
        summary: 'Delete weekly plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plan deleted' } },
      },
    },
    '/api/v1/weekly-plans/{id}/override': {
      put: {
        tags: ['Weekly Plans'],
        summary: 'Override weekly plan details (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plan overridden' } },
      },
    },
    '/api/v1/weekly-plans/{id}/approve': {
      patch: {
        tags: ['Weekly Plans'],
        summary: 'Approve weekly plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plan approved' } },
      },
    },
    '/api/v1/weekly-plans/{id}/publish': {
      post: {
        tags: ['Weekly Plans'],
        summary: 'Publish weekly plan to client (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plan published' } },
      },
    },
    '/api/v1/weekly-plans/{id}/lock': {
      post: {
        tags: ['Weekly Plans'],
        summary: 'Lock weekly plan against edits (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly plan locked' } },
      },
    },
    '/api/v1/weekly-plans/{id}/versions': {
      get: {
        tags: ['Weekly Plans'],
        summary: 'List revision versions of a weekly plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Plan versions' } },
      },
    },
    '/api/v1/weekly-plans/{id}/reports': {
      get: {
        tags: ['Weekly Reports'],
        summary: 'Get weekly report for a specific weekly plan',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly report' } },
      },
    },
    '/api/v1/weekly-reports': {
      get: {
        tags: ['Weekly Reports'],
        summary: 'List weekly reports for client',
        security: bearerSecurity,
        parameters: [{ name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Weekly reports list' } },
      },
    },
    '/api/v1/weekly-reports/generate': {
      post: {
        tags: ['Weekly Reports'],
        summary: 'Generate compliance report & overview for a weekly plan (TRAINER)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['weeklyPlanId'],
                properties: { weeklyPlanId: { type: 'string', format: 'uuid' } },
              },
            },
          },
        },
        responses: { 201: { description: 'Weekly report generated' } },
      },
    },

    // ============================================================
    // DAILY STEP TARGETS
    // ============================================================
    '/api/v1/daily-step-targets': {
      get: {
        tags: ['Daily Step Targets'],
        summary: 'List daily step targets for a client within date range',
        security: bearerSecurity,
        parameters: [
          { name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: { description: 'Step targets list' } },
      },
      put: {
        tags: ['Daily Step Targets'],
        summary: 'Override daily step target for today or future date (TRAINER)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['clientId', 'targetDate', 'targetSteps'],
                properties: {
                  clientId: { type: 'string', format: 'uuid' },
                  targetDate: { type: 'string', format: 'date' },
                  targetSteps: { type: 'integer', example: 8500 },
                  reason: { type: 'string', example: 'Recovery day adjustment' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Step target overridden' }, 400: standardErrorResponses[400] },
      },
    },

    // ============================================================
    // TRAINER & INVITES
    // ============================================================
    '/api/v1/trainer/clients': {
      get: {
        tags: ['Trainer & Invites'],
        summary: 'List trainer clients (TRAINER)',
        security: bearerSecurity,
        responses: { 200: { description: 'Trainer clients list' } },
      },
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Link client to trainer (TRAINER)',
        security: bearerSecurity,
        responses: { 201: { description: 'Client linked' } },
      },
    },
    '/api/v1/trainer/clients/{clientId}': {
      delete: {
        tags: ['Trainer & Invites'],
        summary: 'Unlink client from trainer (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'clientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Client unlinked' } },
      },
    },
    '/api/v1/trainer/invites': {
      get: {
        tags: ['Trainer & Invites'],
        summary: 'List invites sent/received by trainer (TRAINER)',
        security: bearerSecurity,
        responses: { 200: { description: 'Invites list' } },
      },
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Create invite for a client by email (TRAINER)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['clientEmail'],
                properties: { clientEmail: { type: 'string', format: 'email' } },
              },
            },
          },
        },
        responses: { 201: { description: 'Invite created' } },
      },
    },
    '/api/v1/trainer/invites/{inviteId}/approve': {
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Approve client trainer-request invite (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'inviteId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Invite approved' } },
      },
    },
    '/api/v1/trainer/invites/{inviteId}/reject': {
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Reject client trainer-request invite (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'inviteId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Invite rejected' } },
      },
    },
    '/api/v1/invites/pending': {
      get: {
        tags: ['Trainer & Invites'],
        summary: 'List pending invites for current client',
        security: bearerSecurity,
        responses: { 200: { description: 'Pending invites' } },
      },
    },
    '/api/v1/invites/accept': {
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Accept trainer invite using invite code',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['inviteCode'],
                properties: { inviteCode: { type: 'string' } },
              },
            },
          },
        },
        responses: { 200: { description: 'Invite accepted' } },
      },
    },
    '/api/v1/invites/{inviteId}/reject': {
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Reject trainer invite',
        security: bearerSecurity,
        parameters: [{ name: 'inviteId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Invite rejected' } },
      },
    },
    '/api/v1/invites/request-trainer': {
      post: {
        tags: ['Trainer & Invites'],
        summary: 'Client requests to pair with a trainer using trainer code',
        security: bearerSecurity,
        responses: { 201: { description: 'Request submitted' } },
      },
    },

    // ============================================================
    // WORKOUT PLANS & ITEMS
    // ============================================================
    '/api/v1/workout-plans': {
      get: {
        tags: ['Workout Plans & Items'],
        summary: 'List workout plans by weeklyPlanId',
        security: bearerSecurity,
        parameters: [{ name: 'weeklyPlanId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout plans' } },
      },
      post: {
        tags: ['Workout Plans & Items'],
        summary: 'Create workout plan (TRAINER)',
        security: bearerSecurity,
        responses: { 201: { description: 'Workout plan created' } },
      },
    },
    '/api/v1/workout-plans/{id}': {
      get: {
        tags: ['Workout Plans & Items'],
        summary: 'Get workout plan detail',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout plan detail' } },
      },
      delete: {
        tags: ['Workout Plans & Items'],
        summary: 'Delete workout plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout plan deleted' } },
      },
    },
    '/api/v1/workout-plans/{id}/items': {
      put: {
        tags: ['Workout Plans & Items'],
        summary: 'Replace workout items in a workout plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout items updated' } },
      },
    },
    '/api/v1/workout-items': {
      get: {
        tags: ['Workout Plans & Items'],
        summary: 'List workout items',
        security: bearerSecurity,
        responses: { 200: { description: 'Workout items' } },
      },
      post: {
        tags: ['Workout Plans & Items'],
        summary: 'Add workout item (TRAINER)',
        security: bearerSecurity,
        responses: { 201: { description: 'Workout item created' } },
      },
    },
    '/api/v1/workout-items/{id}': {
      get: {
        tags: ['Workout Plans & Items'],
        summary: 'Get workout item by ID',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout item detail' } },
      },
      delete: {
        tags: ['Workout Plans & Items'],
        summary: 'Delete workout item (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout item deleted' } },
      },
    },

    // ============================================================
    // MEAL PLANS & ITEMS
    // ============================================================
    '/api/v1/meal-plans': {
      get: {
        tags: ['Meal Plans & Items'],
        summary: 'List meal plans by weeklyPlanId',
        security: bearerSecurity,
        parameters: [{ name: 'weeklyPlanId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal plans' } },
      },
      post: {
        tags: ['Meal Plans & Items'],
        summary: 'Create meal plan (TRAINER)',
        security: bearerSecurity,
        responses: { 201: { description: 'Meal plan created' } },
      },
    },
    '/api/v1/meal-plans/{id}': {
      get: {
        tags: ['Meal Plans & Items'],
        summary: 'Get meal plan detail',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal plan detail' } },
      },
      delete: {
        tags: ['Meal Plans & Items'],
        summary: 'Delete meal plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal plan deleted' } },
      },
    },
    '/api/v1/meal-plans/{id}/items': {
      put: {
        tags: ['Meal Plans & Items'],
        summary: 'Replace meal items in a meal plan (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal items updated' } },
      },
    },
    '/api/v1/meal-items': {
      get: {
        tags: ['Meal Plans & Items'],
        summary: 'List meal items',
        security: bearerSecurity,
        responses: { 200: { description: 'Meal items' } },
      },
      post: {
        tags: ['Meal Plans & Items'],
        summary: 'Add meal item (TRAINER)',
        security: bearerSecurity,
        responses: { 201: { description: 'Meal item created' } },
      },
    },
    '/api/v1/meal-items/{id}': {
      get: {
        tags: ['Meal Plans & Items'],
        summary: 'Get meal item by ID',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal item detail' } },
      },
      delete: {
        tags: ['Meal Plans & Items'],
        summary: 'Delete meal item (TRAINER)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal item deleted' } },
      },
    },

    // ============================================================
    // DAILY LOGS, STATS & TODAY
    // ============================================================
    '/api/v1/daily-logs': {
      get: {
        tags: ['Daily Logs & Today'],
        summary: 'List daily logs for a client',
        security: bearerSecurity,
        parameters: [{ name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Daily logs list' } },
      },
      post: {
        tags: ['Daily Logs & Today'],
        summary: 'Create or update daily log (steps, weight, notes)',
        security: bearerSecurity,
        responses: { 201: { description: 'Daily log saved' } },
      },
    },
    '/api/v1/daily-logs/workout': {
      post: {
        tags: ['Daily Logs & Today'],
        summary: 'Toggle workout item completion in daily log',
        security: bearerSecurity,
        responses: { 200: { description: 'Workout completion updated' } },
      },
    },
    '/api/v1/daily-logs/meal': {
      post: {
        tags: ['Daily Logs & Today'],
        summary: 'Toggle meal item completion in daily log',
        security: bearerSecurity,
        responses: { 200: { description: 'Meal completion updated' } },
      },
    },
    '/api/v1/daily-logs/{id}/workout-progress': {
      get: {
        tags: ['Daily Logs & Today'],
        summary: 'Get workout progress for a daily log',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Workout progress' } },
      },
    },
    '/api/v1/daily-logs/{id}/meal-progress': {
      get: {
        tags: ['Daily Logs & Today'],
        summary: 'Get meal progress for a daily log',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal progress' } },
      },
    },
    '/api/v1/clients/{clientId}/stats': {
      get: {
        tags: ['Daily Logs & Today'],
        summary: 'Get client progress statistics',
        security: bearerSecurity,
        parameters: [{ name: 'clientId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Client stats' } },
      },
    },
    '/api/v1/today': {
      get: {
        tags: ['Daily Logs & Today'],
        summary: 'Get daily overview (workout, meal, step target, macro summary, weekly summary)',
        security: bearerSecurity,
        parameters: [
          { name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: { description: 'Today overview data' } },
      },
    },

    // ============================================================
    // CATALOG (FOODS & EXERCISES)
    // ============================================================
    '/api/v1/foods': {
      get: {
        tags: ['Catalog'],
        summary: 'Search foods catalog',
        security: bearerSecurity,
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: { 200: { description: 'Foods list' } },
      },
    },
    '/api/v1/foods/{foodId}': {
      get: {
        tags: ['Catalog'],
        summary: 'Get food detail by foodId',
        security: bearerSecurity,
        parameters: [{ name: 'foodId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Food detail' }, 404: standardErrorResponses[404] },
      },
    },
    '/api/v1/foods/estimate': {
      post: {
        tags: ['Catalog'],
        summary: 'Estimate food calories and macros (Catalog -> History -> Cache -> AI -> Heuristic)',
        security: bearerSecurity,
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/FoodEstimateRequest' } } },
        },
        responses: { 200: { description: 'Estimated food nutrition' } },
      },
    },
    '/api/v1/exercises': {
      get: {
        tags: ['Catalog'],
        summary: 'Search exercises catalog',
        security: bearerSecurity,
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: { 200: { description: 'Exercises list' } },
      },
    },
    '/api/v1/exercises/{exerciseId}': {
      get: {
        tags: ['Catalog'],
        summary: 'Get exercise detail by exerciseId',
        security: bearerSecurity,
        parameters: [{ name: 'exerciseId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Exercise detail' }, 404: standardErrorResponses[404] },
      },
    },

    // ============================================================
    // CUSTOM MEALS
    // ============================================================
    '/api/v1/custom-meals/recent': {
      get: {
        tags: ['Custom Meals'],
        summary: 'List recent custom meals for quick re-logging',
        security: bearerSecurity,
        parameters: [{ name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Recent custom meals' } },
      },
    },
    '/api/v1/custom-meals': {
      get: {
        tags: ['Custom Meals'],
        summary: 'List custom meals by date',
        security: bearerSecurity,
        parameters: [
          { name: 'clientId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'date', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: { description: 'Custom meals list' } },
      },
      post: {
        tags: ['Custom Meals'],
        summary: 'Log a custom meal (optionally as a substitution)',
        security: bearerSecurity,
        responses: { 201: { description: 'Custom meal created' } },
      },
    },
    '/api/v1/custom-meals/{id}': {
      patch: {
        tags: ['Custom Meals'],
        summary: 'Update custom meal (e.g. toggle isSubstitute)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Custom meal updated' } },
      },
      delete: {
        tags: ['Custom Meals'],
        summary: 'Delete custom meal',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Custom meal deleted' } },
      },
    },
  },
};

module.exports = swaggerSpec;
