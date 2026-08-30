const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');
require('dotenv').config();
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { getFirebaseAdmin } = require('./config/firebaseAdmin');
const firebaseAuth = require('./middleware/firebaseAuth');
const { setupSwagger } = require('./config/swagger');
const { buildDashboard } = require('./lib/dashboardStats');

console.log('SERVER: env loaded');

const app = express();
console.log('SERVER: express app created');

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction) {
  app.set('trust proxy', 1);
}

function normalizeOrigin(value) {
  return String(value || '').trim().replace(/\/$/, '');
}

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

// CORS: wildcard is for local dev only. Render sets RENDER_EXTERNAL_URL automatically.
const renderOrigin = process.env.RENDER_EXTERNAL_URL
  ? normalizeOrigin(process.env.RENDER_EXTERNAL_URL)
  : (process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : '');
let allowedOrigin = normalizeOrigin(process.env.FRONTEND_ORIGIN);
if (!allowedOrigin) {
  allowedOrigin = renderOrigin || (isProduction ? '' : '*');
}
if (isProduction && allowedOrigin === '*') {
  console.warn('⚠️ FRONTEND_ORIGIN=* is not allowed in production. Set FRONTEND_ORIGIN to your public URL.');
  allowedOrigin = renderOrigin || '';
}
if (isProduction && !allowedOrigin) {
  console.warn('⚠️ FRONTEND_ORIGIN is not set. Browser calls from another origin will be blocked.');
}
console.log('SERVER: allowedOrigin=', allowedOrigin || '(none)');

console.log('SERVER: registering cors middleware');
let corsMiddleware;
try {
  corsMiddleware = cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const incoming = normalizeOrigin(origin);
    const allowed = new Set(
      [allowedOrigin, renderOrigin]
        .filter(Boolean)
        .flatMap((item) => item.split(',').map((part) => normalizeOrigin(part)))
    );
    if (allowed.has('*') || allowed.has(incoming)) {
      return callback(null, true);
    }
    callback(new Error('CORS policy: Origin not allowed'), false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  });
  console.log('SERVER: cors middleware created');
} catch (e) {
  console.error('CORS creation error:', e && e.stack ? e.stack : e);
  throw e;
}
app.use(corsMiddleware);

app.options(/.*/, cors());
app.use(bodyParser.json({ limit: '1mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login or register attempts. Try again in 15 minutes.' },
});

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests. Please wait a moment.' },
});

app.use('/api', apiLimiter);
app.use('/api/register', authLimiter);
app.use('/api/login', authLimiter);
app.use('/api/auth/sync', authLimiter);
app.use('/api/change-password', authLimiter);
app.use('/api/delete-account', authLimiter);
app.use('/api/chat', chatLimiter);
app.use('/api/diary', chatLimiter);
app.use('/api/sentiment', chatLimiter);
app.use('/api/gemini', chatLimiter);

// Never serve secrets even if someone copies them into public/
app.use((req, res, next) => {
  const raw = decodeURIComponent(req.path || '').toLowerCase();
  const blocked =
    raw === '/.env' ||
    raw.startsWith('/.env.') ||
    raw.includes('firebase-adminsdk') ||
    raw.includes('service-account') ||
    raw.endsWith('.pem') ||
    raw.endsWith('.key');
  if (blocked) return res.status(404).end();
  next();
});

const swaggerEnabled = setupSwagger(app);

const legacyRedirects = {
  '/landingpage.html': '/',
  '/landingpage.js': '/home/landingpage.js',
  '/landingpage.css': '/assets/css/landingpage.css',
  '/css/header.css': '/assets/css/header.css',
  '/articles.html': '/articles/',
  '/resources.html': '/resources/',
  '/dashboard.html': '/dashboard/',
  '/services.html': '/services/',
  '/community.html': '/community/',
  '/about.html': '/about/',
  '/settings.html': '/settings/',
  '/diary.html': '/diary/',
  '/mood.html': '/mood/',
  '/chatbot.html': '/chatbot/',
  '/privacy.html': '/privacy/',
  '/terms.html': '/terms/',
  '/contact.html': '/contact/',
  '/quiz.html': '/quiz/',
  '/report.html': '/report/',
  '/tasks.html': '/tasks/',
  '/game.html': '/game/',
  '/analysis.html': '/analysis/',
  '/login.html': '/',
  '/notifications-settings.html': '/settings/notifications.html',
  '/privacy-settings.html': '/settings/privacy.html',
  '/appearance-settings.html': '/settings/appearance.html',
  '/demo-data.js': '/assets/js/demo-data.js',
  '/tasks.js': '/assets/js/tasks.js',
};

Object.entries(legacyRedirects).forEach(([from, to]) => {
  app.get(from, (req, res) => res.redirect(301, to));
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'home', 'index.html'));
});

app.use('/models', express.static(path.join(__dirname, 'public', 'chatbot', 'models')));
app.use(express.static(path.join(__dirname, 'public')));

// Test route
app.get('/test', (req, res) => {
    res.json({ message: 'Server is working!' });
});

// Articles API endpoint
app.get('/api/articles', (req, res) => {
    // Sample articles data
    const articles = [
        {
            id: '1',
            title: 'Understanding Anxiety Disorders',
            category: 'Anxiety',
            excerpt: 'Learn about the different types of anxiety disorders and their symptoms.',
            content: 'Anxiety disorders are a group of mental health conditions characterized by feelings of worry, anxiety, or fear that are strong enough to interfere with one\'s daily activities.\n\nTypes of anxiety disorders include generalized anxiety disorder, panic disorder, phobias, social anxiety disorder, obsessive-compulsive disorder, and post-traumatic stress disorder.\n\nSymptoms can include restlessness, increased heart rate, rapid breathing, difficulty sleeping, and trouble concentrating.\n\nTreatment typically includes therapy, medication, or a combination of both. Cognitive-behavioral therapy (CBT) is particularly effective for anxiety disorders.',
            image: 'https://images.unsplash.com/photo-1493836512294-502baa1986e2?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1780&q=80',
            readTime: '5 min'
        },
        {
            id: '2',
            title: 'The Power of Mindfulness Meditation',
            category: 'Mindfulness',
            excerpt: 'Discover how mindfulness meditation can reduce stress and improve mental well-being.',
            content: 'Mindfulness meditation is a mental training practice that teaches you to slow down racing thoughts, let go of negativity, and calm both your mind and body.\n\nIt combines meditation with the practice of mindfulness, which is being aware of your body, mind, and feelings in the present moment.\n\nRegular practice has been shown to reduce stress, anxiety, and depression, improve focus and concentration, and even boost the immune system.\n\nTo practice mindfulness meditation, find a quiet place, sit comfortably, focus on your breath, and when your mind wanders, gently bring your attention back to your breath.',
            image: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1702&q=80',
            readTime: '7 min'
        },
        {
            id: '3',
            title: 'Coping with Depression: Strategies That Work',
            category: 'Depression',
            excerpt: 'Effective strategies to manage depression symptoms and improve quality of life.',
            content: 'Depression is more than just feeling sad. It\'s a serious mental health condition that affects how you feel, think, and handle daily activities.\n\nCoping strategies include establishing routines, setting realistic goals, exercising regularly, maintaining a healthy diet, getting enough sleep, and staying connected with others.\n\nChallenging negative thoughts is also important. This involves identifying negative patterns of thinking and replacing them with more balanced thoughts.\n\nSeeking professional help is crucial for managing depression. This can include therapy, medication, or a combination of both.',
            image: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1674&q=80',
            readTime: '6 min'
        },
        {
            id: '4',
            title: 'Building Resilience in Challenging Times',
            category: 'Resilience',
            excerpt: 'Learn how to develop resilience to better cope with life\'s challenges.',
            content: 'Resilience is the ability to adapt and bounce back when things don\'t go as planned. It\'s a quality that helps us face challenges, cope with adversity, and rebuild our lives after a setback.\n\nBuilding resilience involves developing a positive attitude, practicing self-compassion, building a strong support network, taking care of your physical health, and finding purpose in your experiences.\n\nIt\'s also important to accept change as a part of life, maintain perspective, and learn from your past experiences.\n\nRemember that building resilience is a journey, not a destination. It requires time, effort, and practice.',
            image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1746&q=80',
            readTime: '8 min'
        },
        {
            id: '5',
            title: 'The Connection Between Physical and Mental Health',
            category: 'Wellness',
            excerpt: 'Explore the important relationship between physical health and mental well-being.',
            content: 'The mind and body are intrinsically connected. Physical health problems can lead to increased risk of developing mental health problems, and vice versa.\n\nRegular physical activity has been shown to reduce symptoms of depression and anxiety, improve mood, boost energy levels, and promote better sleep.\n\nA balanced diet rich in fruits, vegetables, lean proteins, and whole grains provides the nutrients your brain needs to function optimally.\n\nAdequate sleep is also crucial for mental health. Poor sleep can contribute to the development of mental health problems, while good sleep can help improve resilience and overall well-being.',
            image: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1740&q=80',
            readTime: '5 min'
        },
        {
            id: '6',
            title: 'Supporting a Loved One with Mental Health Issues',
            category: 'Support',
            excerpt: 'How to effectively support someone you care about who is struggling with mental health.',
            content: 'Supporting a loved one with mental health issues can be challenging, but your support can make a significant difference in their recovery.\n\nStart by educating yourself about their condition. Understanding what they\'re going through can help you provide better support.\n\nListen without judgment. Sometimes, the most helpful thing you can do is simply be there and listen.\n\nEncourage them to seek professional help, but respect their decisions. Offer to help them find resources or accompany them to appointments if they\'re comfortable with that.\n\nTake care of your own mental health too. Supporting someone with mental health issues can be emotionally taxing, so make sure to practice self-care.',
            image: 'https://images.unsplash.com/photo-1516156008625-3a9d6067fab5?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1740&q=80',
            readTime: '6 min'
        },
        {
            id: '7',
            title: 'Managing Stress in a Fast-Paced World',
            category: 'Stress Management',
            excerpt: 'Practical techniques for managing stress in today\'s busy world.',
            content: 'Stress is a natural response to challenging situations, but chronic stress can have negative effects on both physical and mental health.\n\nEffective stress management techniques include identifying your stress triggers, practicing relaxation techniques like deep breathing or progressive muscle relaxation, maintaining a healthy lifestyle, and setting boundaries.\n\nTime management is also crucial. Prioritize tasks, break large projects into smaller steps, and don\'t be afraid to ask for help when needed.\n\nMindfulness can help you stay grounded in the present moment rather than worrying about the future or dwelling on the past.\n\nRemember that it\'s okay to take breaks and engage in activities you enjoy. Self-care is not selfish; it\'s necessary for your well-being.',
            image: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1702&q=80',
            readTime: '7 min'
        }
    ];
    
    res.json(articles);
});

// MongoDB: local Compass/Community OR Atlas. Set MONGODB_URI in .env.
const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error('❌ MONGODB_URI is missing. Copy .env.example to .env and add your Atlas or local URI.');
} else {
  mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 15000,
  })
  .then(() => {
    const { host, name } = mongoose.connection;
    const viaAtlas = /mongodb\.net/i.test(mongoUri);
    console.log(`✅ MongoDB connected (${viaAtlas ? 'Atlas' : 'local'}) db=${name} host=${host}`);
  })
  .catch((err) => {
    console.error('❌ MongoDB connection error:', err.message);
    console.error('If you are using Atlas: Network Access must allow your IP (or 0.0.0.0/0 for student deploys), and the password in MONGODB_URI must be URL-encoded.');
  });
}

// Gemini AI Init — use env only (never hardcode keys in source)
const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;
if (!GOOGLE_API_KEY) {
  console.warn('⚠️ GOOGLE_API_KEY is not set in .env — AI features will fail');
}
const genAI = GOOGLE_API_KEY ? new GoogleGenerativeAI(GOOGLE_API_KEY) : null;
const model = genAI ? genAI.getGenerativeModel({ model: 'gemini-2.5-flash' }) : null;

// Define helper functions
function getDepressionLevel(score, maxScore = 60) {
  const max = Number(maxScore) > 0 ? Number(maxScore) : 60;
  const pct = Number(score) / max;
  if (pct <= 10 / 60) return 'Minimal';
  if (pct <= 20 / 60) return 'Mild';
  if (pct <= 30 / 60) return 'Moderate';
  if (pct <= 40 / 60) return 'Moderately Severe';
  return 'Severe';
}

function generateSummary(score, level) {
  const summaries = {
    'Minimal': 'This screening snapshot suggests few current symptoms. It is not a diagnosis. Continue maintaining your healthy lifestyle and self-care practices.',
    'Mild': 'This screening snapshot suggests mild symptoms. It is not a diagnosis. Consider self-care strategies and reaching out to your support network.',
    'Moderate': 'This screening snapshot suggests moderate symptoms. It is not a diagnosis. Professional support would be beneficial.',
    'Moderately Severe': 'This screening snapshot suggests moderately severe symptoms. It is not a diagnosis. Professional help is strongly recommended.',
    'Severe': 'This screening snapshot suggests severe symptoms. It is not a diagnosis. Please contact a mental health professional or crisis hotline right away.'
  };
  return summaries[level] || 'Please consult with a mental health professional for personalized guidance.';
}

function getRecommendations(level) {
  const recommendations = {
    'Minimal': [
      'Continue your current healthy lifestyle practices',
      'Maintain regular exercise routine (20-30 minutes daily)',
      'Keep nurturing your social relationships',
      'Practice gratitude daily',
      'Prioritize quality sleep (7-9 hours)',
      'Engage in hobbies and activities you enjoy',
      'Consider mindfulness or meditation'
    ],
    'Mild': [
      'Start each day with one small positive action',
      'Create a simple daily routine',
      'Practice the "5-4-3-2-1" grounding technique',
      'Try journaling for 5-10 minutes daily',
      'Engage in regular physical activity',
      'Connect with supportive friends or family',
      'Consider self-help resources',
      'Limit alcohol and caffeine',
      'Practice deep breathing exercises',
      'Set small, achievable goals each day'
    ],
    'Moderate': [
      'Reach out to a mental health professional',
      'Consider joining a depression support group',
      'Establish a structured daily routine',
      'Practice "behavioral activation"',
      'Use the "HALT" check-in technique',
      'Try cognitive restructuring',
      'Maintain social connections',
      'Create a "mood toolkit"',
      'Practice relaxation techniques',
      'Keep a mood diary'
    ],
    'Moderately Severe': [
      'Schedule an appointment with a psychiatrist',
      'Consider intensive outpatient programs',
      'Discuss medication options with a healthcare provider',
      'Engage in evidence-based therapy',
      'Create a safety plan with your therapist',
      'Involve trusted family members or friends',
      'Maintain basic self-care routines',
      'Use crisis resources when needed',
      'Try to maintain some social contact',
      'Focus on very small, manageable goals'
    ],
    'Severe': [
      'Seek immediate professional help',
      'Contact crisis hotline if needed',
      'Reach out to trusted support system',
      'Consider psychiatric hospitalization if necessary',
      'Work with a psychiatrist for medication',
      'Engage in intensive therapy',
      'Accept help with basic needs',
      'Remove potentially harmful items',
      'Create a detailed safety plan',
      'Focus on surviving each day'
    ]
  };
  return recommendations[level] || ['Please consult with a mental health professional for personalized guidance.'];
}

function getRiskLevel(score, maxScore = 60) {
  const max = Number(maxScore) > 0 ? Number(maxScore) : 60;
  const pct = Number(score) / max;
  if (pct <= 20 / 60) return 'Low Risk';
  if (pct <= 35 / 60) return 'Moderate Risk';
  return 'High Risk';
}

// User Schema
const UserSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  password: String,
  firebaseUid: { type: String, unique: true, sparse: true, index: true },
  emailVerified: { type: Boolean, default: false },
  authProvider: { type: String },
  age: Number,
  gender: String,
  medicalHistory: String,
  bio: String,
  currentMedications: String,
  preferences: {
    notificationFrequency: String,
    therapyPreference: String,
    activityReminders: Boolean,
    profileVisibility: String,
    activityStatus: Boolean,
    dataUsage: Boolean,
    notifications: mongoose.Schema.Types.Mixed,
    privacy: mongoose.Schema.Types.Mixed,
    appearance: mongoose.Schema.Types.Mixed,
  },
  quizCompleted: Boolean,
  quizScore: Number,
  // Latest generated depression assessment report
  report: {
    timestamp: Date,
    quizScore: Number,
    level: String,
    summary: String,
    riskLevel: String,
    maxScore: Number,
    recommendations: [String],
    responses: mongoose.Schema.Types.Mixed,
  },
  registrationDate: { type: Date, default: Date.now },
  moodEntries: {
    type: [
    {
      value: Number,
      label: String,
      emoji: String,
      notes: String,
      date: { type: Date, default: Date.now },
    }
    ],
    default: []
  },
  diaryEntries: {
    type: [
    {
      original: String,
      reframed: String,
      date: { type: Date, default: Date.now },
    }
    ],
    default: []
  },
  dailyTasks: {
    type: [
    {
      task: String,
      time: String,
      completed: { type: Boolean, default: false },
      date: { type: Date, default: () => new Date(new Date().setHours(0, 0, 0, 0)) },
    }
    ],
    default: []
  },
  cbtReports: {
    type: [{
      initialMood: String,
      currentMood: String,
      situation: String,
      automaticThought: String,
      emotions: String,
      cognitiveDistortion: String,
      reframedThought: String,
      createdAt: { type: Date, default: Date.now }
    }],
    default: []
  }
});

const User = mongoose.model('User', UserSchema);

app.get('/healthz', (_req, res) => {
  res.status(200).send('ok');
});

app.get('/api/health', (req, res) => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const readyState = mongoose.connection.readyState;
  res.json({
    ok: readyState === 1,
    mongo: states[readyState] || String(readyState),
    db: mongoose.connection.name || null,
    atlas: /mongodb\.net/i.test(process.env.MONGODB_URI || ''),
    firebaseWeb: !!(process.env.FIREBASE_WEB_API_KEY && process.env.FIREBASE_PROJECT_ID),
    firebaseAdmin: !!getFirebaseAdmin(),
  });
});

app.get('/api/dashboard/:email', async (req, res) => {
  const { email } = req.params;
  const days = Number(req.query.days) || 7;
  if (!email) return res.status(400).json({ error: 'Email is required' });

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(buildDashboard(user, days));
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});



app.post('/api/chat', async (req, res) => {
    const { message, email, history, language } = req.body;
    if (!message) {
        return res.status(400).json({ error: 'Message is required' });
    }

    if (!process.env.GOOGLE_API_KEY || !model) {
        console.error('Google API key is missing');
        return res.status(500).json({ error: 'Google API key is not configured' });
    }

    try {
        console.log('Sending request to Gemini...');

        // Load user for personalization (optional)
        let userProfileSummary = 'unknown user';
        let recentMoodSummary = 'no recent mood entries';
        if (email) {
            try {
                const user = await User.findOne({ email });
                if (user) {
                    const prefs = user.preferences || {};
                    userProfileSummary = `Name: ${user.name || 'N/A'}; Age: ${user.age || 'N/A'}; Gender: ${user.gender || 'N/A'}; MedicalHistory: ${user.medicalHistory || 'none'}; CurrentMedications: ${user.currentMedications || 'none'}; Preferences: therapy=${prefs.therapyPreference || 'N/A'}, reminders=${prefs.activityReminders ? 'on' : 'off'}, notificationFrequency=${prefs.notificationFrequency || 'N/A'}`;
                    const recent = (user.moodEntries || [])
                        .slice(-5)
                        .map(e => `${new Date(e.date).toISOString().split('T')[0]}: ${e.label || e.value} ${e.emoji || ''}${e.notes ? ` (${e.notes})` : ''}`)
                        .join('; ');
                    if (recent && recent.length > 0) recentMoodSummary = recent;
                }
            } catch (e) {
                console.warn('Personalization lookup failed:', e?.message);
            }
        }

        // Extract mood rating if available in history
        let moodRating = 'unknown';
        if (history && history.length > 0) {
            const firstUserMessage = history.find(msg => msg.role === 'user');
            if (firstUserMessage && !isNaN(firstUserMessage.content) && firstUserMessage.content >= 1 && firstUserMessage.content <= 10) {
                moodRating = firstUserMessage.content;
            }
        }

        // Create a context-aware prompt
        const targetLanguageLine = language && language !== 'auto' ? `Respond in ${language}.` : 'Respond in the same language as the user message.';
        const prompt = {
            contents: [{
                parts: [{
                    text: `You are a concise CBT therapist. ${targetLanguageLine}

Personalization:
- User: ${userProfileSummary}
- Recent mood entries: ${recentMoodSummary}
- Current mood (from conversation): ${moodRating}/10

User message:
${message}

Your response must be under 120 words and structured as:
1) Validation (1 sentence)
2) Cognitive distortion (if applicable, 1 sentence)
3) Reframe (1-2 sentences)
4) One personalized, practical recommendation (consider medical history, medications, preferences, and recent moods; 1 sentence)
` 
                }]
            }]
        };

        // Generate response with proper error handling
        const result = await model.generateContent(prompt);
        const response = await result.response;
        
        if (!response || !response.text) {
            throw new Error('Invalid response format from AI');
        }

        let reply = response.text();

        // Ensure we have a valid response
        if (!reply || reply.trim().length === 0) {
            throw new Error('Empty response from AI');
        }

        // Trim response if it's too long
        if (reply.length > 500) {
            reply = reply.substring(0, 500) + '...';
        }

        console.log('Gemini response received:', reply.substring(0, 100) + '...');
        res.json({ reply });
    } catch (error) {
        console.error('Detailed error:', error);
        
        // Send a more user-friendly error message
        let errorMessage;
        if (error.message.includes('Empty response')) {
            errorMessage = 'The AI system is currently having trouble generating a response. Please try again.';
        } else if (error.message.includes('Invalid response format')) {
            errorMessage = 'Received an unexpected response format. Please try again.';
        } else {
            errorMessage = 'There was an issue processing your message. Please try again in a moment.';
        }
            
        res.status(500).json({ 
            error: errorMessage,
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
});

// Save CBT Report endpoint
app.post('/api/cbt-report', async (req, res) => {
    const { email, report } = req.body;
    if (!email || !report) {
        return res.status(400).json({ error: 'Email and report data are required' });
    }

    try {
        const user = await User.findOneAndUpdate(
            { email },
            { $push: { cbtReports: report } },
            { new: true }
        );

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({ message: 'CBT report saved successfully' });
    } catch (error) {
        console.error('Error saving CBT report:', error);
        res.status(500).json({ error: 'Failed to save CBT report' });
    }
});

// Get CBT Reports endpoint
app.get('/api/cbt-reports/:email', async (req, res) => {
    try {
        const user = await User.findOne({ email: req.params.email });
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const reports = user.cbtReports.sort((a, b) => b.createdAt - a.createdAt);
        res.json(reports);
    } catch (error) {
        console.error('Error fetching CBT reports:', error);
        res.status(500).json({ error: 'Failed to fetch CBT reports' });
    }
});

// ---------------- AUTH ----------------

app.post('/api/register', async (req, res) => {
  try {
    const { password, ...rest } = req.body;
    if (!password) return res.status(400).json({ error: 'Password is required' });

    // Hash the password before saving
    const hashed = bcrypt.hashSync(password, 10);

    const newUser = new User({
      ...rest,
      password: hashed,
      registrationDate: new Date(),
      quizCompleted: false,
      quizScore: 0,
    });
    await newUser.save();
    res.status(201).json({ message: 'User registered successfully' });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Email already exists' });
    console.error('Register error:', error);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user || !user.password || !bcrypt.compareSync(password, user.password))
      return res.status(401).json({ error: 'Invalid credentials' });

    res.json({
      message: 'Login successful',
      user: {
        name: user.name,
        email: user.email,
        quizCompleted: !!(user.quizCompleted || (user.report && user.report.quizScore != null)),
        quizScore: user.quizScore,
        preferences: user.preferences,
        moodEntries: (user.moodEntries || []).slice(-7),
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error during login' });
  }
});

// ---------------- FIREBASE AUTH (Phase B — additive; bcrypt login/register unchanged) ----------------

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function findUserByEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return User.findOne({
    email: { $regex: new RegExp(`^${escapeRegex(normalized)}$`, 'i') },
  });
}

async function ensureUserByEmail(email, extras) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const existing = await findUserByEmail(normalized);
  if (existing) return existing;
  const extra = extras || {};
  return User.create({
    email: normalized,
    name: extra.name || normalized.split('@')[0],
    bio: extra.bio || '',
    quizCompleted: false,
    quizScore: 0,
    registrationDate: new Date(),
  });
}

function authProviderFromToken(decoded) {
  const provider = decoded.firebase && decoded.firebase.sign_in_provider;
  if (provider === 'google.com') return 'google';
  if (provider === 'password') return 'password';
  return provider || 'password';
}

function toPublicProfile(user) {
  return {
    id: user._id,
    firebaseUid: user.firebaseUid || null,
    name: user.name,
    email: user.email,
    emailVerified: !!user.emailVerified,
    authProvider: user.authProvider || null,
    age: user.age,
    gender: user.gender,
    quizCompleted: !!(user.quizCompleted || (user.report && user.report.quizScore != null)),
    quizScore: user.quizScore,
    preferences: user.preferences,
    moodEntries: (user.moodEntries || []).slice(-7),
    registrationDate: user.registrationDate,
  };
}

app.get('/api/firebase-config', (req, res) => {
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!apiKey || !projectId) {
    return res.status(503).json({ error: 'Firebase web config is not set on the server' });
  }
  res.json({
    apiKey,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.FIREBASE_WEB_APP_ID || '',
  });
});

app.post('/api/auth/sync', firebaseAuth, async (req, res) => {
  try {
    const uid = req.firebaseUser.uid;
    const tokenEmail = normalizeEmail(req.firebaseUser.email);

    if (!uid) {
      return res.status(401).json({ error: 'Invalid token: missing uid' });
    }
    if (!tokenEmail) {
      return res.status(400).json({ error: 'Firebase token has no email' });
    }

    const emailVerified = !!req.firebaseUser.email_verified;
    const authProvider = authProviderFromToken(req.firebaseUser);

    let user = await User.findOne({ firebaseUid: uid });

    if (!user) {
      user = await User.findOne({
        email: { $regex: new RegExp(`^${escapeRegex(tokenEmail)}$`, 'i') },
      });

      if (user) {
        if (user.firebaseUid && user.firebaseUid !== uid) {
          return res.status(409).json({
            error: 'This email is already linked to a different Firebase account',
          });
        }
        user.firebaseUid = uid;
        user.emailVerified = emailVerified;
        user.authProvider = authProvider;
        await user.save();
      }
    } else {
      user.emailVerified = emailVerified;
      user.authProvider = authProvider;
      await user.save();
    }

    if (!user) {
      const {
        name,
        age,
        gender,
        medicalHistory,
        currentMedications,
        preferences,
      } = req.body || {};

      user = new User({
        name: name || req.firebaseUser.name || tokenEmail.split('@')[0],
        email: tokenEmail,
        firebaseUid: uid,
        emailVerified,
        authProvider,
        age,
        gender,
        medicalHistory,
        currentMedications,
        preferences,
        registrationDate: new Date(),
      });
      await user.save();
    }

    res.json({
      message: 'User synced',
      user: toPublicProfile(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'Email or Firebase UID already exists' });
    }
    console.error('Auth sync error:', error);
    res.status(500).json({ error: 'Failed to sync user' });
  }
});

app.get('/api/auth/me', firebaseAuth, async (req, res) => {
  try {
    const user = await User.findOne({ firebaseUid: req.firebaseUser.uid });
    if (!user) {
      return res.status(404).json({ error: 'User not found. Call POST /api/auth/sync first.' });
    }
    res.json({ user: toPublicProfile(user) });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Failed to load user' });
  }
});

// ================== SETTINGS ==================

app.get('/api/settings/:email', async (req, res) => {
  try {
    const user = await findUserByEmail(req.params.email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      name: user.name || '',
      email: user.email,
      bio: user.bio || '',
      hasPassword: Boolean(user.password),
      quizCompleted: !!user.quizCompleted,
      preferences: user.preferences || {},
    });
  } catch (error) {
    console.error('Settings load error:', error);
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

app.post('/api/update-profile', async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  const name = String((req.body && req.body.name) || '').trim();
  const bio = String((req.body && req.body.bio) || '').trim();

  if (!email) return res.status(400).json({ error: 'Email is required' });
  if (!name) return res.status(400).json({ error: 'Full name is required' });

  try {
    const user = await ensureUserByEmail(email, { name, bio });
    user.name = name;
    user.bio = bio;
    await user.save();
    res.json({ message: 'Profile updated successfully', name: user.name, bio: user.bio, email: user.email });
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

app.post('/api/change-password', async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  const { currentPassword, newPassword } = req.body || {};

  if (!email || !currentPassword || !newPassword) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }

  try {
    const user = await findUserByEmail(email);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!user.password) {
      return res.status(400).json({
        error: 'This account uses Firebase sign-in, so password cannot be changed here.',
      });
    }
    if (!bcrypt.compareSync(currentPassword, user.password)) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }
    user.password = bcrypt.hashSync(newPassword, 10);
    await user.save();
    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Password change error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

app.post('/api/preferences/notifications', async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  if (!email) return res.status(400).json({ error: 'Email is required' });

  const notifications = (req.body && req.body.notifications) || {};
  const frequency = (req.body && (req.body.frequency || req.body.notificationFrequency)) || '';

    try {
    const user = await ensureUserByEmail(email);
    if (!user) return res.status(400).json({ error: 'Email is required' });
    user.preferences = user.preferences || {};
    user.preferences.notifications = notifications;
    if (frequency) user.preferences.notificationFrequency = frequency;
    if (typeof notifications.moodReminders === 'boolean') {
      user.preferences.activityReminders = notifications.moodReminders;
    }
    user.markModified('preferences');
    await user.save();
    res.json({ message: 'Notification preferences updated' });
  } catch (error) {
    console.error('Notification update error:', error);
    res.status(500).json({ error: 'Failed to update preferences' });
  }
});

app.post('/api/preferences/privacy', async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  if (!email) return res.status(400).json({ error: 'Email is required' });

  const body = req.body || {};
  const privacy = body.privacy && typeof body.privacy === 'object' ? body.privacy : null;
  const profileVisibility = (privacy && privacy.profileVisibility) || body.profileVisibility;
  const activityStatus = privacy
    ? Boolean(privacy.onlineStatus)
    : body.activityStatus;
  const dataUsage = privacy
    ? Boolean(privacy.analytics)
    : body.dataUsage;

    try {
    const user = await ensureUserByEmail(email);
    if (!user) return res.status(400).json({ error: 'Email is required' });
    user.preferences = user.preferences || {};
    if (privacy) user.preferences.privacy = privacy;
    if (profileVisibility != null) user.preferences.profileVisibility = profileVisibility;
    if (activityStatus != null) user.preferences.activityStatus = activityStatus;
    if (dataUsage != null) user.preferences.dataUsage = dataUsage;
    user.markModified('preferences');
    await user.save();
    res.json({ message: 'Privacy settings updated' });
  } catch (error) {
    console.error('Privacy update error:', error);
    res.status(500).json({ error: 'Failed to update privacy settings' });
  }
});

app.post('/api/delete-account', async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  const password = req.body && req.body.password;
  const confirm = String((req.body && req.body.confirm) || '').trim();

  if (!email) return res.status(400).json({ error: 'Email is required' });
  if (confirm !== 'DELETE') {
    return res.status(400).json({ error: 'Type DELETE to confirm account deletion' });
  }

  try {
    const user = await findUserByEmail(email);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (user.password) {
      if (!password) {
        return res.status(400).json({ error: 'Password is required to delete this account' });
      }
      if (!bcrypt.compareSync(password, user.password)) {
        return res.status(401).json({ error: 'Password is incorrect' });
      }
    }

    await User.deleteOne({ _id: user._id });
    res.json({ message: 'Account deleted successfully' });
  } catch (error) {
    console.error('Account deletion error:', error);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

// ================== END SETTINGS ==================

// ---------------- QUIZ ----------------

app.post('/api/submit-quiz', async (req, res) => {
  const email = normalizeEmail(req.body && req.body.email);
  const responses = (req.body && req.body.responses) || {};
  if (!email) {
    return res.status(400).json({ error: 'Please log in first.' });
  }

  const scored = {};
  Object.entries(responses).forEach(([key, val]) => {
    if (!/^q\d+$/i.test(key)) return;
    if (String(key).toLowerCase() === 'q26') return;
    const n = parseInt(val, 10);
    if (Number.isFinite(n)) scored[key] = n;
  });

  const questionCount = Object.keys(scored).length;
  if (!questionCount) {
    return res.status(400).json({ error: 'Please answer the check-in questions.' });
  }

  const totalScore = Object.values(scored).reduce((sum, val) => sum + val, 0);
  const maxScore = questionCount * 3;
  const level = getDepressionLevel(totalScore, maxScore);

  const report = {
    timestamp: new Date(),
    quizScore: totalScore,
    maxScore,
    level,
    summary: generateSummary(totalScore, level),
    riskLevel: getRiskLevel(totalScore, maxScore),
    recommendations: getRecommendations(level),
    responses: scored,
  };

  try {
    let user = await findUserByEmail(email);
    if (!user) {
      user = await User.create({
        name: email.split('@')[0],
        email,
        quizCompleted: true,
        quizScore: totalScore,
        report,
        registrationDate: new Date(),
      });
    } else {
      user.quizCompleted = true;
      user.quizScore = totalScore;
      user.report = report;
      await user.save();
    }

    res.json({
      message: 'Report generated successfully',
      report,
    });
  } catch (err) {
    console.error('Error saving report:', err);
    res.status(500).json({ error: 'Failed to save report' });
  }
});


// ---------------- MOOD TRACKER ----------------

app.post('/api/mood', async (req, res) => {
  const { email, mood } = req.body;
  if (!email || !mood) return res.status(400).json({ error: 'Missing email or mood data' });

  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const existingEntry = (user.moodEntries || []).find(entry => {
      const entryDate = new Date(entry.date);
      return entryDate >= today && entryDate < tomorrow;
    });

    if (existingEntry) {
      await User.updateOne(
        { email, 'moodEntries._id': existingEntry._id },
        {
          $set: {
            'moodEntries.$.value': mood.value,
            'moodEntries.$.label': mood.label,
            'moodEntries.$.emoji': mood.emoji,
            'moodEntries.$.notes': mood.notes,
            'moodEntries.$.date': new Date(),
          },
        }
      );
    } else {
      await User.updateOne({ email }, { $push: { moodEntries: mood } });
    }

    res.json({ message: 'Mood logged successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save mood' });
  }
});

app.get('/api/mood-history/:email', async (req, res) => {
  const { email } = req.params;
  try {
    const user = await User.findOne({ email }, { moodEntries: 1 });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const sortedEntries = user.moodEntries.sort((a, b) => new Date(b.date) - new Date(a.date));
    res.json({ moodEntries: sortedEntries });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch mood history' });
  }
});

// ---------------- DIARY ----------------

app.post('/api/diary', async (req, res) => {
  const { email, text } = req.body;
  if (!email || !text) return res.status(400).json({ error: 'Missing diary or email' });
  if (!model) return res.status(500).json({ error: 'AI is not configured' });

  try {
    const prompt = `Reframe this diary entry positively but keep its meaning and tone similar:\n"${text}"`;
    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });

    const response = result.response.text().trim();
    const reframed = response || "You're doing your best. Keep going!";

    const updateResult = await User.updateOne(
      { email },
      { $push: { diaryEntries: { original: text, reframed, date: new Date() } } }
    );

    if (updateResult.modifiedCount === 0)
      return res.status(404).json({ error: 'User not found' });

    res.json({ reframed });
  } catch (error) {
    res.status(500).json({ error: 'Failed to reframe diary entry' });
  }
});

// Sentiment analysis for diary page
app.post('/api/sentiment', async (req, res) => {
  const { text } = req.body;
  if (!text || !String(text).trim()) {
    return res.status(400).json({ error: 'Text is required' });
  }
  if (!model) return res.status(500).json({ error: 'AI is not configured' });

  try {
    const prompt = `Analyze the emotional tone of this diary entry. Reply in 2-4 short sentences: overall mood, key emotions, and one gentle supportive suggestion. Do not use bullet lists.\n\nEntry:\n"${text}"`;
    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });
    const sentiment = (result.response.text() || '').trim();
    if (!sentiment) return res.status(500).json({ error: 'Empty sentiment response' });
    res.json({ sentiment });
  } catch (error) {
    console.error('Sentiment error:', error);
    res.status(500).json({ error: 'Failed to analyze sentiment' });
  }
});

// CBT session summary (used by chatbot CBT report form)
app.post('/api/gemini/summary', async (req, res) => {
  const { chatHistory } = req.body;
  if (!Array.isArray(chatHistory) || chatHistory.length === 0) {
    return res.status(400).json({ error: 'chatHistory is required' });
  }
  if (!model) return res.status(500).json({ error: 'AI is not configured' });

  try {
    const transcript = chatHistory
      .map((m) => `${m.role || 'user'}: ${m.content || m.text || ''}`)
      .join('\n')
      .slice(0, 6000);

    const prompt = `From this CBT chat transcript, extract a JSON object with exactly these string fields:
initialMood, situation, automaticThought, emotions, cognitiveDistortion, reframedThought, currentMood.
Use concise values. If unknown, use "". Return ONLY valid JSON, no markdown.

Transcript:
${transcript}`;

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });
    let raw = (result.response.text() || '').trim();
    raw = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');
    const summary = JSON.parse(raw);
    res.json(summary);
  } catch (error) {
    console.error('CBT summary error:', error);
    res.status(500).json({ error: 'Failed to generate CBT summary' });
  }
});

async function updateAppearancePreferences(req, res) {
  const email = normalizeEmail(req.body && req.body.email);
  const appearance = (req.body && req.body.appearance) || {};
  if (!email) return res.status(400).json({ error: 'Email is required' });

    try {
    const user = await ensureUserByEmail(email);
    if (!user) return res.status(400).json({ error: 'Email is required' });
    user.preferences = user.preferences || {};
    user.preferences.appearance = appearance;
    user.markModified('preferences');
    await user.save();
    res.json({ message: 'Appearance preferences updated' });
  } catch (error) {
    console.error('Appearance update error:', error);
    res.status(500).json({ error: 'Failed to update appearance preferences' });
  }
}

app.put('/api/preferences/appearance', updateAppearancePreferences);
app.post('/api/preferences/appearance', updateAppearancePreferences);

app.get('/api/diary/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const sorted = user.diaryEntries.sort((a, b) => new Date(b.date) - new Date(a.date));
    res.json({ entries: sorted });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch diary entries' });
  }
});

// ---------------- REPORT ----------------
// Get latest generated depression report for a user
app.get('/api/report/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email }, { report: 1 });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!user.report) return res.status(404).json({ error: 'No report found for this user' });
    res.json({ report: user.report });
  } catch (error) {
    console.error('Error fetching report:', error);
    res.status(500).json({ error: 'Failed to fetch report' });
  }
});

// ---------------- DAILY TASKS ----------------

app.post('/api/tasks', async (req, res) => {
  const { email, task, time, date, completed } = req.body;
  if (!email || !task || !date) return res.status(400).json({ error: 'Missing task data' });

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const taskDate = new Date(date);
    taskDate.setHours(0, 0, 0, 0);

    const existing = user.dailyTasks.find(t =>
      t.task === task && t.date.getTime() === taskDate.getTime()
    );

    if (existing) {
      await User.updateOne(
        { email, 'dailyTasks._id': existing._id },
        {
          $set: {
            'dailyTasks.$.completed': completed,
            'dailyTasks.$.time': time,
          },
        }
      );
    } else {
      await User.updateOne(
        { email },
        {
          $push: {
            dailyTasks: { task, time, completed, date: taskDate },
          },
        }
      );
    }

    res.json({ message: 'Task saved' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save task' });
  }
});

// Get grouped completed tasks by date
app.get('/api/tasks/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const grouped = {};
    let xp = 0;
    let streak = 0;

    // Group tasks by date
    user.dailyTasks
      .filter(t => t.completed)
      .forEach(task => {
        const dateKey = task.date.toISOString().split("T")[0];
        if (!grouped[dateKey]) grouped[dateKey] = [];
        grouped[dateKey].push({
          task: task.task,
          time: task.time,
          completed: task.completed,
        });
        xp += 10; // 10 XP per completed task
      });

    // Calculate streak (consecutive days with completed tasks)
    const sortedDates = Object.keys(grouped).sort();
    for (let i = sortedDates.length - 1; i >= 1; i--) {
      const today = new Date(sortedDates[i]);
      const prev = new Date(sortedDates[i - 1]);
      const diff = (today - prev) / (1000 * 60 * 60 * 24);
      if (diff === 1) {
        streak++;
      } else {
        break;
      }
    }

    if (sortedDates.length > 0) streak += 1; // at least today counts

    res.json({
      groupedTasks: grouped,
      xp,
      streak,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// Delete task endpoint (moved out of GET route)
app.delete('/api/tasks', async (req, res) => {
  const { email, task, date } = req.body;
  if (!email || !task || !date) return res.status(400).json({ error: 'Missing task data' });

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const taskDate = new Date(date);
    taskDate.setHours(0, 0, 0, 0);

    // Find and remove the task
    const taskIndex = user.dailyTasks.findIndex(t =>
      t.task === task && t.date.getTime() === taskDate.getTime()
    );

    if (taskIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }

    user.dailyTasks.splice(taskIndex, 1);
    await user.save();

    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    console.error('Delete task error:', err);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

const PORT = process.env.PORT || 3000;

// Error handling for server
const server = app.listen(PORT, '0.0.0.0', (error) => {
    if (error) {
        console.error('Error starting server:', error);
        return;
    }
    console.log(`Server running on http://localhost:${PORT}`);
    if (swaggerEnabled) {
      console.log(`Swagger UI: http://localhost:${PORT}/api-docs`);
    } else {
      console.log('Swagger UI: disabled (production). Set ENABLE_SWAGGER=true to turn on.');
    }
    console.log('Environment check:');
    console.log('- Google API Key present:', !!process.env.GOOGLE_API_KEY);
    console.log('- MongoDB URI configured:', !!process.env.MONGODB_URI);
    console.log('- Firebase Admin configured:', !!getFirebaseAdmin());
});

server.on('error', (error) => {
    console.error('Server error:', error);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});