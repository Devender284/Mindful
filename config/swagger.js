const swaggerUi = require('swagger-ui-express');

const errorSchema = {
  type: 'object',
  properties: {
    error: { type: 'string', example: 'User not found' },
  },
};

const messageSchema = {
  type: 'object',
  properties: {
    message: { type: 'string' },
  },
};

const loginUserSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', example: 'Test User' },
    email: { type: 'string', example: 'test@example.com' },
    quizCompleted: { type: 'boolean', example: false },
    quizScore: { type: 'number', example: 0 },
    preferences: { type: 'object' },
    moodEntries: { type: 'array', items: { type: 'object' } },
  },
};

const publicProfileSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    firebaseUid: { type: 'string', nullable: true },
    name: { type: 'string' },
    email: { type: 'string' },
    emailVerified: { type: 'boolean' },
    authProvider: { type: 'string', nullable: true, example: 'password' },
    age: { type: 'number', nullable: true },
    gender: { type: 'string', nullable: true },
    quizCompleted: { type: 'boolean' },
    quizScore: { type: 'number' },
    preferences: { type: 'object' },
    moodEntries: { type: 'array', items: { type: 'object' } },
    registrationDate: { type: 'string', format: 'date-time' },
  },
};

const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Mindful AI API',
    version: '1.0.0',
    description:
      'REST API for the Mindful AI mental health companion. Use **Try it out** to send live requests.\n\n' +
      '- **Auth (bcrypt):** `/api/register` and `/api/login` (current frontend)\n' +
      '- **Firebase:** `/api/auth/sync` and `/api/auth/me` need `Authorization: Bearer <Firebase ID token>`\n' +
      '- Click **Authorize** to paste a Firebase ID token for those two routes.',
  },
  servers: [
    { url: 'http://localhost:3000', description: 'Local development' },
  ],
  tags: [
    { name: 'Health', description: 'Server status' },
    { name: 'Auth', description: 'Email/password register and login' },
    { name: 'Firebase Auth', description: 'Firebase ID token sync (Phase B)' },
    { name: 'Profile', description: 'Account, password, and preferences' },
    { name: 'Quiz', description: 'Assessment and reports' },
    { name: 'Mood', description: 'Daily mood tracking' },
    { name: 'Diary', description: 'Journal entries and sentiment' },
    { name: 'Tasks', description: 'Daily wellness tasks' },
    { name: 'Chat', description: 'CBT chatbot and reports' },
    { name: 'Articles', description: 'Mental health articles' },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Firebase ID token from Firebase Auth. Used only by `/api/auth/*`.',
      },
    },
    schemas: {
      Error: errorSchema,
      Message: messageSchema,
      LoginUser: loginUserSchema,
      PublicProfile: publicProfileSchema,
    },
  },
  paths: {
    '/test': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: {
          200: {
            description: 'Server is running',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { message: { type: 'string', example: 'Server is working!' } },
                },
              },
            },
          },
        },
      },
    },
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'MongoDB connection status',
        responses: {
          200: {
            description: 'Database status (no secrets)',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    ok: { type: 'boolean' },
                    mongo: { type: 'string', example: 'connected' },
                    db: { type: 'string', example: 'mindfulai' },
                    atlas: { type: 'boolean' },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/dashboard/{email}': {
      get: {
        tags: ['Profile'],
        summary: 'Live dashboard stats from MongoDB (mood, tasks, journal)',
        parameters: [
          { name: 'email', in: 'path', required: true, schema: { type: 'string' }, example: 'swagger.user@example.com' },
          { name: 'days', in: 'query', required: false, schema: { type: 'integer', enum: [7, 14, 30] }, example: 7 },
        ],
        responses: {
          200: { description: 'Dashboard payload built from the user document' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register with email and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  name: { type: 'string', example: 'Test User' },
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  password: { type: 'string', example: 'Password123' },
                  age: { type: 'integer', example: 22 },
                  gender: { type: 'string', example: 'female' },
                  medicalHistory: { type: 'string', example: '' },
                  currentMedications: { type: 'string', example: '' },
                  preferences: {
                    type: 'object',
                    properties: {
                      notificationFrequency: { type: 'string', example: 'daily' },
                      therapyPreference: { type: 'string', example: 'self' },
                      activityReminders: { type: 'boolean', example: true },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'User created', content: { 'application/json': { schema: { $ref: '#/components/schemas/Message' } } } },
          400: { description: 'Password missing' },
          409: { description: 'Email already exists' },
        },
      },
    },
    '/api/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login with email and password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  password: { type: 'string', example: 'Password123' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Login successful',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    message: { type: 'string' },
                    user: { $ref: '#/components/schemas/LoginUser' },
                  },
                },
              },
            },
          },
          401: { description: 'Invalid credentials' },
        },
      },
    },
    '/api/auth/sync': {
      post: {
        tags: ['Firebase Auth'],
        summary: 'Sync Firebase user to MongoDB',
        description: 'Requires a valid Firebase ID token. UID and email come from the token, not the body.',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string', example: 'Firebase User' },
                  age: { type: 'integer', example: 24 },
                  gender: { type: 'string', example: 'male' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'User synced',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    message: { type: 'string' },
                    user: { $ref: '#/components/schemas/PublicProfile' },
                  },
                },
              },
            },
          },
          401: { description: 'Missing or invalid token' },
          503: { description: 'Firebase Admin is not configured' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Firebase Auth'],
        summary: 'Get MongoDB profile for the Firebase user',
        security: [{ BearerAuth: [] }],
        responses: {
          200: {
            description: 'Current user',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { user: { $ref: '#/components/schemas/PublicProfile' } },
                },
              },
            },
          },
          401: { description: 'Missing or invalid token' },
          404: { description: 'Call POST /api/auth/sync first' },
        },
      },
    },
    '/api/update-profile': {
      post: {
        tags: ['Profile'],
        summary: 'Update name and bio',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  name: { type: 'string', example: 'Updated Name' },
                  bio: { type: 'string', example: 'Feeling better this week.' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Profile updated' },
          400: { description: 'Email required' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/change-password': {
      post: {
        tags: ['Profile'],
        summary: 'Change bcrypt password',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'currentPassword', 'newPassword'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  currentPassword: { type: 'string', example: 'Password123' },
                  newPassword: { type: 'string', example: 'NewPassword123' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Password changed' },
          401: { description: 'Current password is incorrect' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/preferences/notifications': {
      post: {
        tags: ['Profile'],
        summary: 'Update notification preferences',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  emailNotifications: { type: 'boolean', example: true },
                  newsletter: { type: 'boolean', example: false },
                  communityUpdates: { type: 'boolean', example: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Preferences updated' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/preferences/privacy': {
      post: {
        tags: ['Profile'],
        summary: 'Update privacy preferences',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  profileVisibility: { type: 'string', example: 'members' },
                  activityStatus: { type: 'boolean', example: true },
                  dataUsage: { type: 'boolean', example: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Privacy updated' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/preferences/appearance': {
      post: {
        tags: ['Profile'],
        summary: 'Update appearance preferences (POST)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  appearance: {
                    type: 'object',
                    example: { theme: 'light', fontSize: 'medium' },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Appearance updated' },
          404: { description: 'User not found' },
        },
      },
      put: {
        tags: ['Profile'],
        summary: 'Update appearance preferences (PUT)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  appearance: { type: 'object' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Appearance updated' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/delete-account': {
      post: {
        tags: ['Profile'],
        summary: 'Delete account (requires current password)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  password: { type: 'string', example: 'Password123' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Account deleted' },
          401: { description: 'Password is incorrect' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/submit-quiz': {
      post: {
        tags: ['Quiz'],
        summary: 'Submit assessment answers and generate a report',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'responses'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  responses: {
                    type: 'object',
                    additionalProperties: { type: 'integer' },
                    example: { q1: 1, q2: 2, q3: 1, q4: 0 },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Report generated' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/report/{email}': {
      get: {
        tags: ['Quiz'],
        summary: 'Get latest depression assessment report',
        parameters: [
          { name: 'email', in: 'path', required: true, schema: { type: 'string' }, example: 'swagger.user@example.com' },
        ],
        responses: {
          200: { description: 'Report found' },
          404: { description: 'User or report not found' },
        },
      },
    },
    '/api/mood': {
      post: {
        tags: ['Mood'],
        summary: 'Log or update today\'s mood',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'mood'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  mood: {
                    type: 'object',
                    properties: {
                      value: { type: 'number', example: 4 },
                      label: { type: 'string', example: 'Good' },
                      emoji: { type: 'string', example: '🙂' },
                      notes: { type: 'string', example: 'Walked outside' },
                      date: { type: 'string', format: 'date-time' },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Mood saved' },
          400: { description: 'Missing email or mood' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/mood-history/{email}': {
      get: {
        tags: ['Mood'],
        summary: 'Get mood history for a user',
        parameters: [
          { name: 'email', in: 'path', required: true, schema: { type: 'string' }, example: 'swagger.user@example.com' },
        ],
        responses: {
          200: { description: 'Mood entries' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/diary': {
      post: {
        tags: ['Diary'],
        summary: 'Save a diary entry and get an AI reframe',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'text'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  text: { type: 'string', example: 'I felt overwhelmed today but I still finished my work.' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Reframed text',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { reframed: { type: 'string' } },
                },
              },
            },
          },
          404: { description: 'User not found' },
          500: { description: 'AI is not configured' },
        },
      },
    },
    '/api/diary/{email}': {
      get: {
        tags: ['Diary'],
        summary: 'List diary entries for a user',
        parameters: [
          { name: 'email', in: 'path', required: true, schema: { type: 'string' }, example: 'swagger.user@example.com' },
        ],
        responses: {
          200: { description: 'Diary entries' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/sentiment': {
      post: {
        tags: ['Diary'],
        summary: 'Analyze sentiment of diary text',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string', example: 'I am anxious about tomorrow but hopeful.' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Sentiment summary',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { sentiment: { type: 'string' } },
                },
              },
            },
          },
        },
      },
    },
    '/api/tasks': {
      post: {
        tags: ['Tasks'],
        summary: 'Create or update a daily task',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'task', 'date'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  task: { type: 'string', example: '10-minute walk' },
                  time: { type: 'string', example: '08:00' },
                  date: { type: 'string', example: '2026-08-28' },
                  completed: { type: 'boolean', example: false },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Task saved' },
          404: { description: 'User not found' },
        },
      },
      delete: {
        tags: ['Tasks'],
        summary: 'Delete a daily task',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'task', 'date'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  task: { type: 'string', example: '10-minute walk' },
                  date: { type: 'string', example: '2026-08-28' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Task deleted' },
          404: { description: 'Task or user not found' },
        },
      },
    },
    '/api/tasks/{email}': {
      get: {
        tags: ['Tasks'],
        summary: 'Get completed tasks, XP, and streak',
        parameters: [
          { name: 'email', in: 'path', required: true, schema: { type: 'string' }, example: 'swagger.user@example.com' },
        ],
        responses: {
          200: { description: 'Grouped tasks with XP and streak' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/chat': {
      post: {
        tags: ['Chat'],
        summary: 'Send a message to the CBT chatbot',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  message: { type: 'string', example: 'I keep thinking I will fail my exam.' },
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  language: { type: 'string', example: 'en' },
                  history: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        role: { type: 'string', example: 'user' },
                        content: { type: 'string', example: 'I feel anxious.' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Bot reply',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { reply: { type: 'string' } },
                },
              },
            },
          },
          400: { description: 'Message is required' },
        },
      },
    },
    '/api/cbt-report': {
      post: {
        tags: ['Chat'],
        summary: 'Save a CBT session report',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'report'],
                properties: {
                  email: { type: 'string', example: 'swagger.user@example.com' },
                  report: {
                    type: 'object',
                    properties: {
                      initialMood: { type: 'string', example: 'Anxious' },
                      currentMood: { type: 'string', example: 'Calmer' },
                      situation: { type: 'string', example: 'Upcoming exam' },
                      automaticThought: { type: 'string', example: 'I will fail' },
                      emotions: { type: 'string', example: 'Fear' },
                      cognitiveDistortion: { type: 'string', example: 'Catastrophizing' },
                      reframedThought: { type: 'string', example: 'I can prepare one topic at a time' },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'CBT report saved' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/cbt-reports/{email}': {
      get: {
        tags: ['Chat'],
        summary: 'List saved CBT reports',
        parameters: [
          { name: 'email', in: 'path', required: true, schema: { type: 'string' }, example: 'swagger.user@example.com' },
        ],
        responses: {
          200: { description: 'Array of CBT reports' },
          404: { description: 'User not found' },
        },
      },
    },
    '/api/gemini/summary': {
      post: {
        tags: ['Chat'],
        summary: 'Generate a CBT summary from chat history',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['chatHistory'],
                properties: {
                  chatHistory: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        role: { type: 'string', example: 'user' },
                        content: { type: 'string', example: 'I felt panicked before class.' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'JSON summary fields' },
          400: { description: 'chatHistory is required' },
        },
      },
    },
    '/api/articles': {
      get: {
        tags: ['Articles'],
        summary: 'List sample mental health articles',
        responses: {
          200: {
            description: 'Article list',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      title: { type: 'string' },
                      category: { type: 'string' },
                      excerpt: { type: 'string' },
                      content: { type: 'string' },
                      image: { type: 'string' },
                      readTime: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
};

function setupSwagger(app) {
  const enabled =
    process.env.ENABLE_SWAGGER === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.ENABLE_SWAGGER !== 'false');

  if (!enabled) {
    return false;
  }

  app.get('/api-docs.json', (req, res) => {
    res.json(swaggerSpec);
  });

  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customSiteTitle: 'Mindful AI API Docs',
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        tryItOutEnabled: true,
      },
    })
  );
  return true;
}

module.exports = { setupSwagger, swaggerSpec };
