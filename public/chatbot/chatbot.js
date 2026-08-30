const micButton = document.getElementById("mic-button");
const userInput = document.getElementById("user-input");
const sendButton = document.getElementById("send-button");
const chatMessages = document.getElementById("chat-messages");

document.getElementById("questionnaire-form").onsubmit = function (event) {
  event.preventDefault();

  const moodRating = document.getElementById("mood-rating").value;

  document.getElementById("initial-mood").value = moodRating;

  const modal = document.getElementById("questionnaire-modal");
  modal.classList.add("hiding");
  setTimeout(() => {
    modal.style.display = "none";
    modal.classList.remove("hiding");
  }, 300);
};

// NOTE: Client-side direct use of GoogleGenerativeAI (and exposing API keys)
// has been removed. Use the server-side `/api/chat` proxy instead.
  // Buffer for interim speech so we can show real-time text
  let liveBuffer = "";

const languageData = {
  en: { name: "English", code: "en", placeholder: "Type your message..." },
  hi: { name: "Hindi", code: "hi", placeholder: "अपना संदेश टाइप करें..." },
  te: { name: "Telugu", code: "te", placeholder: "మీ సందేశాన్ని టైప్ చేయండి..." },
  ta: { name: "Tamil", code: "ta", placeholder: "உங்கள் செய்தியை தட்டச்சு செய்யவும்..." },
  bn: { name: "Bengali", code: "bn", placeholder: "আপনার বার্তা টাইপ করুন..." },
  mr: { name: "Marathi", code: "mr", placeholder: "आपला संदेश टाइप करा..." },
  pa: { name: "Punjabi", code: "pa", placeholder: "ਆਪਣਾ ਸੁਨੇਹਾ ਟਾਈਪ ਕਰੋ..." },
  ur: { name: "Urdu", code: "ur", placeholder: "اپنا پیغام ٹائپ کریں..." },
  kn: { name: "Kannada", code: "kn", placeholder: "ನಿಮ್ಮ ಸಂದೇಶವನ್ನು ಟೈಪ್ ಮಾಡಿ..." },
  ml: { name: "Malayalam", code: "ml", placeholder: "നിങ്ങളുടെ സന്ദേശം ടൈപ്പ് ചെയ്യുക..." },
};

// Current language state and optional selector hookup
let currentLang = "en";
const languageSelect = document.getElementById("language-select");
if (languageSelect) {
  languageSelect.addEventListener("change", (e) => {
    currentLang = e.target.value || "en";
    const meta = languageData[currentLang];
    if (meta && meta.placeholder) {
      userInput.placeholder = meta.placeholder;
    }
  });
}
let typingTimeout;
let activeRequest = null;

const translatorStatus = document.createElement("div");
translatorStatus.style.fontSize = "12px";
translatorStatus.style.color = "#888";
translatorStatus.style.marginTop = "3px";
translatorStatus.style.transition = "opacity 0.2s";
translatorStatus.style.opacity = "0";
userInput.insertAdjacentElement("afterend", translatorStatus);

const restrictedWords = [
  "spam",
  "scam",
  "hack",
  "cheat",
  "suicide",
  "self-harm",
  "kill myself",
  "end my life",
  "hurt myself",
  "overdose",
  "cutting",
  "abuse",
  "harass",
  "bully",
  "violent",
  "terror",
  "bomb",
  "weapon",
  "drugs",
  "addiction","illegal",
  "fraud",
  "theft",
  "assault","rape","kill","murder","exploit","child abuse","assassinate",
  // Depression / crisis expressions
  "depressed",
  "depression",
  "hopeless",
  "worthless",
  "empty inside",
  "no way out",
  "give up",
  "i want to die",
  "don’t want to live",
  "dont want to live",
  "can't go on",
  "cannot go on",
  "life is pointless",
  "life is meaningless",
  "tired of living",
  "end it all",
  "end it",
  "nothing matters",
  "feeling numb",
  "despair",
  "severe sadness",
  "crying all the time",
  "alone",
  "lonely"
];

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function detectRestrictedWords(text) {
  if (!text) return [];
  const hits = [];
  for (const w of restrictedWords) {
    const re = new RegExp("\\b" + escapeRegExp(w) + "\\b", "i");
    if (re.test(text)) hits.push(w);
  }
  return hits;
}

function triggerRestrictedAlert(words) {
  alert("Restricted words detected: " + words.join(", "));
}

let lastRestrictedAlertAt = 0;
function maybeAlertRestricted(words) {
  const now = Date.now();
  if (now - lastRestrictedAlertAt > 3000) {
    triggerRestrictedAlert(words);
    lastRestrictedAlertAt = now;
  }
}

// Video / face detection elements and state
const videoToggleButton = document.getElementById("video-toggle-button");
const videoContainer = document.getElementById("video-mode-container");
const userVideo = document.getElementById("user-video");
// Try to find an optional canvas overlay (may not exist) and a simple overlay div
const overlayCanvas = document.getElementById('overlay-canvas') || null;
let overlayCtx = null;
const overlayDiv = document.getElementById('video-overlay') || null;
const stopVideoButton = document.getElementById("stop-video-button");
let videoStream = null;
let detectionInterval = null;
let isVideoMode = false;
let modelsLoaded = false;
let isSpeaking = false; // flag to prevent recognition during bot speech

async function loadFaceModels() {
  if (modelsLoaded) return;
  try {
    await faceapi.nets.tinyFaceDetector.loadFromUri('/chatbot/models');
    await faceapi.nets.faceExpressionNet.loadFromUri('/chatbot/models');
    modelsLoaded = true;
    console.log('Face-api models loaded');
  } catch (err) {
    console.error('Error loading face-api models. Make sure /models exists and contains the models.', err);
  }
}

function updateAnalysisReport(expressions) {
  // expressions is object of probabilities
  if (!expressions) return;
  // find dominant expression
  const entries = Object.entries(expressions);
  entries.sort((a,b) => b[1] - a[1]);
  const dominant = entries[0];
  const emotion = dominant[0];

  // update the CBT report fields on right side
  const emotionsField = document.getElementById('emotions');
  const currentMoodField = document.getElementById('current-mood');
  if (emotionsField) {
    // show top 3 expressions
    const top3 = entries.slice(0,3).map(e => `${e[0]}: ${Math.round(e[1]*100)}%`).join(', ');
    emotionsField.value = top3;
  }
  if (currentMoodField) {
    currentMoodField.value = emotion;
  }
}

// Map emotions to consistent overlay colors
function emotionColor(emotion) {
  switch ((emotion || '').toLowerCase()) {
    case 'happy':
      return 'rgba(76,175,80,0.95)'; // green
    case 'sad':
      return 'rgba(33,150,243,0.95)'; // blue
    case 'angry':
      return 'rgba(244,67,54,0.95)'; // red
    case 'fearful':
      return 'rgba(156,39,176,0.95)'; // purple
    case 'surprised':
      return 'rgba(255,193,7,0.95)'; // amber
    case 'disgusted':
      return 'rgba(121,85,72,0.95)'; // brown
    case 'neutral':
    default:
      return 'rgba(158,158,158,0.95)'; // gray
  }
}

async function startVideoMode() {
  await loadFaceModels();
  if (!modelsLoaded) return;
  try {
    videoStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
    userVideo.srcObject = videoStream;
    // try to play immediately; some browsers require a play() call on video elements
    try {
      await userVideo.play();
    } catch (playErr) {
      console.warn('userVideo.play() error (may be autoplay policy):', playErr);
    }
    videoContainer.style.display = '';
    // // prepare overlay canvas context
    if (overlayCanvas) {
      overlayCtx = overlayCanvas.getContext('2d');
      // set canvas pixel size to match actual video size
      const setCanvasSize = () => {
        const w = userVideo.videoWidth || userVideo.clientWidth || 640;
        const h = userVideo.videoHeight || userVideo.clientHeight || 480;
        overlayCanvas.width = w;
        overlayCanvas.height = h;
        overlayCanvas.style.width = userVideo.clientWidth + 'px';
        overlayCanvas.style.height = userVideo.clientHeight + 'px';
      };
      // if metadata already loaded
      if (userVideo.readyState >= 1) setCanvasSize();
      else userVideo.addEventListener('loadedmetadata', setCanvasSize, { once: true });
    }

  const mainChat = document.getElementById('main-chat-container');
  if (mainChat) mainChat.style.display = 'none';
    isVideoMode = true;

    detectionInterval = setInterval(async () => {
      if (!isVideoMode || userVideo.readyState < 2) return;
      try {
        const detection = await faceapi.detectSingleFace(userVideo, new faceapi.TinyFaceDetectorOptions()).withFaceExpressions();
        if (detection && detection.expressions) {
            updateAnalysisReport(detection.expressions);
            // draw live overlay directly on canvas
            if (overlayCtx && overlayCanvas) {
              overlayCtx.clearRect(0,0,overlayCanvas.width, overlayCanvas.height);

              // Sort expressions and compute dominant
              const entries = Object.entries(detection.expressions).sort((a,b)=>b[1]-a[1]);
              const dominant = entries[0];
              const emotion = dominant[0];
              const confidence = Math.round(dominant[1]*100);
              const color = emotionColor(emotion);

              // Draw face bounding box
              if (detection.detection && detection.detection.box) {
                const { x, y, width, height } = detection.detection.box;
                overlayCtx.lineWidth = 3;
                overlayCtx.strokeStyle = color;
                overlayCtx.strokeRect(x, y, width, height);

                // Label above the box
                const labelPadding = 8;
                const labelText = `${emotion.toUpperCase()} (${confidence}%)`;
                overlayCtx.font = '18px Poppins, Arial';
                overlayCtx.textBaseline = 'bottom';
                const labelMetrics = overlayCtx.measureText(labelText);
                const labelW = Math.ceil(labelMetrics.width) + labelPadding*2;
                const labelH = 28;
                const labelX = Math.max(12, x);
                const labelY = Math.max(12, y - labelH - 6);
                overlayCtx.fillStyle = 'rgba(0,0,0,0.5)';
                overlayCtx.fillRect(labelX, labelY, labelW, labelH);
                overlayCtx.fillStyle = '#fff';
                overlayCtx.fillText(labelText, labelX + labelPadding, labelY + labelH - 8);
              }

              // Right-side compact scores for top 5 emotions
              const rightMargin = 12;
              const barAreaW = Math.min(260, overlayCanvas.width * 0.35);
              const barX = overlayCanvas.width - barAreaW - rightMargin;
              let barY = 12;
              overlayCtx.font = '14px Poppins, Arial';
              entries.slice(0,5).forEach((e) => {
                const name = e[0];
                const val = e[1];
                const pct = Math.round(val*100);
                const barHeight = 16;
                const bg = 'rgba(255,255,255,0.15)';
                overlayCtx.fillStyle = bg;
                overlayCtx.fillRect(barX, barY, barAreaW, barHeight);
                overlayCtx.fillStyle = emotionColor(name);
                overlayCtx.fillRect(barX, barY, Math.round(barAreaW * val), barHeight);
                overlayCtx.fillStyle = '#fff';
                overlayCtx.fillText(`${name} ${pct}%`, barX + 6, barY - 2);
                barY += barHeight + 10;
              });

              // Optional: update small overlay div text if present
              if (overlayDiv) {
                overlayDiv.textContent = `${emotion.toUpperCase()} • ${confidence}%`;
              }
            }
        }
      } catch (err) {
        console.error('Face detection error:', err);
      }
    }, 800);
    // start speech recognition so user can talk while video mode is active
    try {
      if (!isChatActive) startContinuousChat();
    } catch (recErr) {
      console.warn('Could not start continuous speech recognition:', recErr);
    }
  } catch (err) {
    console.error('Could not start camera:', err);
    alert('Unable to access camera. Please allow camera permissions or use a compatible browser (Chrome).');
    stopVideoMode();
  }
}

function stopVideoMode() {
  isVideoMode = false;
  if (detectionInterval) {
    clearInterval(detectionInterval);
    detectionInterval = null;
  }
  if (videoStream) {
    videoStream.getTracks().forEach(t => t.stop());
    videoStream = null;
  }
  if (videoContainer) videoContainer.style.display = 'none';
  const mainChat = document.getElementById('main-chat-container');
  if (mainChat) mainChat.style.display = '';
  // stop continuous speech recognition when leaving video mode
  try {
    if (isChatActive) stopContinuousChat();
  } catch (err) {
    console.warn('Error stopping continuous chat:', err);
  }
}

videoToggleButton?.addEventListener('click', () => {
  if (!isVideoMode) {
    startVideoMode();
    videoToggleButton.textContent = 'Stop Video';
    videoToggleButton.style.background = 'var(--stop-red)';
  } else {
    stopVideoMode();
    videoToggleButton.textContent = 'Video Mode';
    videoToggleButton.style.background = 'var(--pause-blue)';
  }
});

stopVideoButton?.addEventListener('click', () => {
  stopVideoMode();
  videoToggleButton.textContent = 'Video Mode';
  videoToggleButton.style.background = 'var(--pause-blue)';
});

userInput.addEventListener("input", async () => {
  clearTimeout(typingTimeout);
  const text = userInput.value.trim();
  if (!text) {
    translatorStatus.style.opacity = "0";
    return;
  }

  const restricted = detectRestrictedWords(text);
  if (restricted.length) {
    maybeAlertRestricted(restricted);
  }

  translatorStatus.textContent = "Translating...";
  translatorStatus.style.opacity = "0.8";

  typingTimeout = setTimeout(async () => {
    if (currentLang !== "en") {
      try {
        if (activeRequest && typeof activeRequest.abort === "function") {
          activeRequest.abort();
        }
        const controller = new AbortController();
        activeRequest = controller;

        const translated = await translateText(
          text,
          currentLang,
          controller.signal
        );

        if (userInput.value.trim() === text) {
          userInput.value = translated;
          translatorStatus.textContent = "✓ Translated";
          setTimeout(() => (translatorStatus.style.opacity = "0"), 800);
        }
      } catch (err) {
        translatorStatus.textContent = "⚠️ Translation failed";
        console.error("Translation error:", err);
      }
    } else {
      translatorStatus.style.opacity = "0";
    }
  }, 400);
});

async function translateText(text, targetLang, signal) {
  const res = await fetch(
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${targetLang}&dt=t&q=${encodeURIComponent(
      text
    )}`,
    { signal }
  );
  const data = await res.json();
  return data[0].map((item) => item[0]).join("");
}

// aiRequest: send the prompt to the server-side proxy `/api/chat` which
// uses the server GOOGLE_API_KEY securely. Returns the assistant reply text.
async function aiRequest(message, history = [], language = 'auto') {
  try {
    // Normalize history to server format: { role: 'user'|'assistant', content: string }
    let normalizedHistory = [];
    if (Array.isArray(history) && history.length > 0) {
      normalizedHistory = history.map((h) => {
        if (h && typeof h === 'object') {
          if (h.role && h.content) return { role: h.role, content: h.content };
          if (h.sender && h.text) {
            const role = h.sender === 'bot' ? 'assistant' : 'user';
            return { role, content: h.text };
          }
        }
        return { role: 'user', content: String(h) };
      });
    }

    const payload = { message, language };
    if (normalizedHistory.length) payload.history = normalizedHistory;

    // include email if available in localStorage (optional)
    try {
      const savedEmail = localStorage.getItem('userEmail');
      if (savedEmail) payload.email = savedEmail;
    } catch (e) {
      // ignore localStorage errors
    }

    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let errText = `${res.status} ${res.statusText}`;
      try {
        const errBody = await res.json();
        errText = errBody.error || JSON.stringify(errBody);
      } catch (e) {}
      throw new Error('AI request failed: ' + errText);
    }

    const data = await res.json();
    return data.reply || '';
  } catch (err) {
    console.error('aiRequest error:', err);
    throw err;
  }
}

sendButton.addEventListener("click", async () => {
  const text = userInput.value.trim();
  if (!text) return;

  const restricted = detectRestrictedWords(text);
  if (restricted.length) {
    triggerRestrictedAlert(restricted);
    return; // block sending to AI when restricted words are present
  }

  appendMessage("user", text);
  userInput.value = "";

  const typing = appendTypingIndicator();

  try {
    const prompt = `Respond in 1-3 short sentences only.\nKeep it concise, clear, and to the point — no paragraphs or long explanations.\nQuestion: ${text}`;
    const reply = await aiRequest(prompt);
    typing.remove();
    appendMessage("bot", reply);

    speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(reply);
    utterance.lang =
      currentLang === "auto" ? "en-US" : languageData[currentLang].code;

    utterance.onstart = () => {
      isSpeaking = true;
      startLipSync();
    };

    utterance.onend = () => {
      isSpeaking = false;
      stopLipSync();
    };

    speechSynthesis.speak(utterance);
  } catch (error) {
    typing.remove();
    appendMessage("bot", "⚠️ Sorry, something went wrong.");
    console.error("Gemini error:", error);
  }
});

const robotMouth = document.querySelector(".robot-mouth");

function startLipSync() {
  if (robotMouth) {
    robotMouth.style.animation = "lipSync 0.2s infinite alternate";
  } else {
    console.warn("Robot mouth element not found.");
  }
}

function stopLipSync() {
  if (robotMouth) {
    robotMouth.style.animation = "none";
  }
}

const style = document.createElement("style");
style.textContent = `
  @keyframes lipSync {
    0% { transform: scaleY(1); }
    100% { transform: scaleY(0.3); }
  }
`;
document.head.appendChild(style);
// Consolidated continuous recognition is implemented below; remove one-off mic handler to avoid conflicts.

let chatHistory = [];
let lastUserCommit = "";
let lastUserCommitAt = 0;
let lastBotReply = "";
let lastBotReplyAt = 0;

function appendMessage(sender, text) {
  const now = Date.now();
  const t = (text || "").trim();
  if (sender === "user") {
    if (t && t === lastUserCommit && now - lastUserCommitAt < 3000) {
      return; // skip duplicate user message within 3s
    }
    lastUserCommit = t;
    lastUserCommitAt = now;
  } else if (sender === "bot") {
    if (t && t === lastBotReply && now - lastBotReplyAt < 3000) {
      return; // skip duplicate bot reply within 3s
    }
    lastBotReply = t;
    lastBotReplyAt = now;
  }

  const msg = document.createElement("div");
  msg.classList.add("message", `${sender}-message`);
  msg.innerHTML = `
    <div class="message-avatar">
      ${
        sender === "bot"
          ? '<img src="https://cdn-icons-png.flaticon.com/512/4712/4712108.png" class="avatar-img">'
          : '<img src="https://cdn-icons-png.flaticon.com/512/1077/1077012.png" class="avatar-img">'
      }
    </div>
    <div class="message-content">${text}</div>
  `;
  chatMessages.appendChild(msg);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  chatHistory.push({ sender, text });
}

function appendTypingIndicator() {
  const typing = document.createElement("div");
  typing.className = "typing-indicator";
  typing.innerHTML = "<span></span><span></span><span></span>";
  chatMessages.appendChild(typing);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return typing;
}

document.getElementById("questionnaire-form").onsubmit = async function (
  event
) {
  event.preventDefault();

  const moodRating = document.getElementById("mood-rating").value;
  document.getElementById("initial-mood").value = moodRating;

  const modal = document.getElementById("questionnaire-modal");
  modal.classList.add("hiding");
  setTimeout(() => {
    modal.style.display = "none";
  }, 300);
};

async function fetchCBTSummary() {
  try {
    const prompt = `Summarize this CBT session in JSON format with the following fields: initialMood, situation, automaticThought, emotions, cognitiveDistortion, reframedThought, and currentMood. Here is the session data: ${JSON.stringify(
      chatHistory
    )}`;
    const summary = await aiRequest(prompt, chatHistory, 'en');
    console.log("Raw summary response:", summary);

    try {
      // Robust JSON extraction: prefer fenced ```json blocks, otherwise
      // find the first balanced JSON object in the text. The model sometimes
      // appends human-readable text after the JSON which breaks naive parsing.
      const cleaned = (summary || "").replace(/\r/g, "").trim();

      // 1) Look for a fenced code block with optional "json" label
      const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      let jsonText = null;
      if (fenceMatch && fenceMatch[1]) {
        jsonText = fenceMatch[1].trim();
      } else {
        // 2) Fallback: locate the first '{' and find its matching '}' by tracking depth
        const firstBrace = cleaned.indexOf('{');
        if (firstBrace !== -1) {
          let depth = 0;
          let endIndex = -1;
          for (let i = firstBrace; i < cleaned.length; i++) {
            const ch = cleaned[i];
            if (ch === '{') depth++;
            else if (ch === '}') {
              depth--;
              if (depth === 0) {
                endIndex = i;
                break;
              }
            }
          }
          if (endIndex !== -1) {
            jsonText = cleaned.slice(firstBrace, endIndex + 1);
          }
        }
      }

      if (!jsonText) throw new Error('No JSON object found in model response');

      const parsedSummary = JSON.parse(jsonText);

      document.getElementById("initial-mood").value =
        parsedSummary.initialMood || "";
      document.getElementById("situation").value =
        parsedSummary.situation || "";
      document.getElementById("automatic-thought").value =
        parsedSummary.automaticThought || "";
      document.getElementById("emotions").value = parsedSummary.emotions || "";
      document.getElementById("cognitive-distortion").value =
        parsedSummary.cognitiveDistortion || "";
      document.getElementById("reframed-thought").value =
        parsedSummary.reframedThought || "";
      document.getElementById("current-mood").value =
        parsedSummary.currentMood || "";
    } catch (error) {
      console.error("Error parsing JSON summary:", error, summary);
    }
  } catch (error) {
    console.error("Error fetching CBT summary:", error);
  }
}

async function speakText(text, langCode) {
  // Wait until voices are loaded
  if (speechSynthesis.getVoices().length === 0) {
    await new Promise(resolve => {
      speechSynthesis.onvoiceschanged = resolve;
    });
  }

  const voices = speechSynthesis.getVoices();

  // Google voices mapping for Indian languages
  const voiceMap = {
    hi: "Google हिन्दी",     // Hindi
    ta: "Google தமிழ்",      // Tamil
    te: "Google తెలుగు",     // Telugu
    bn: "Google বাংলা",      // Bengali
    ml: "Google മലയാളം",     // Malayalam
    mr: "Google मराठी",      // Marathi
    pa: "Google ਪੰਜਾਬੀ",     // Punjabi
    ur: "Google اردو",       // Urdu
    kn: "Google ಕನ್ನಡ",      // Kannada
    en: "Google US English",
  };

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = langCode;

  const preferredVoice = voices.find(v => v.name === voiceMap[langCode.slice(0,2)]);
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  } else {
    // fallback: any matching lang
    const fallback = voices.find(v => v.lang.startsWith(langCode.slice(0,2)));
    utterance.voice = fallback || voices[0];
  }

  utterance.pitch = 1.0;
  utterance.rate = 1.0;

  utterance.onstart = startLipSync;
  utterance.onstart = () => {
    isSpeaking = true;
    startLipSync();
  };

  utterance.onend = () => {
    isSpeaking = false;
    stopLipSync();
  };

  speechSynthesis.cancel(); // stop any previous speech
  speechSynthesis.speak(utterance);
}


function endChatSession() {
  const endMessage =
    "Thank you for sharing. Generating your CBT session summary...";
  const botMessage = document.createElement("div");
  botMessage.className = "bot-message";
  botMessage.textContent = endMessage;
  chatMessages.appendChild(botMessage);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  fetchCBTSummary();
}

const endChatButton = document.getElementById("end-chat-button");
endChatButton?.addEventListener("click", endChatSession);

let recognition;

// Track recognition state to prevent double starts and throttle restarts
let isRecognizing = false;
let restartTimer = null;
let isRecording = false; // ensure defined even though single-shot mic was removed

window.addEventListener("load", () => {
  speechSynthesis.cancel();
  isRecording = false;
});

let conversationHistory = "";
let isChatActive = false;

const startContinuousChat = () => {
  if (isChatActive) return;
  if (!("webkitSpeechRecognition" in window)) {
    alert("Your browser does not support speech recognition. Please use Chrome.");
    return;
  }

  recognition = new webkitSpeechRecognition();
  recognition.lang = "auto";
  recognition.interimResults = true; // enable real-time interim results
  recognition.maxAlternatives = 1;

  recognition.onresult = async (event) => {
    if (isSpeaking) return; // avoid processing while bot is speaking

    let interimText = "";
    let finalText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const chunk = result[0]?.transcript || "";
      if (result.isFinal) finalText += chunk;
      else interimText += chunk;
    }

    // Show real-time interim text in the input box (interim already contains full phrase)
    if (interimText) {
      userInput.value = interimText.trim();
    }

    // When final text arrives, commit the full phrase ONCE
    if (finalText) {
      const transcript = finalText.trim();

      // Alert on spoken restricted words and skip sending
      const restricted = detectRestrictedWords(transcript);
      if (restricted.length) {
        triggerRestrictedAlert(restricted);
        userInput.value = ""; // clear input after restricted word alert
        return;
      }

      appendMessage("user", transcript);
      conversationHistory += `User: ${transcript}\n`;
      userInput.value = ""; // clear input after committing

      const typing = appendTypingIndicator();
      try {
        const translatedInput = await translateText(transcript, "en");
        const prompt = `${conversationHistory}\nBot: Respond in 1–3 short sentences only.\nBe concise, clear, and natural — no paragraphs or long explanations.\nUser: ${translatedInput}`;
        let reply = await aiRequest(prompt, chatHistory, currentLang);

        const translatedReply = await translateText(reply, currentLang);
        conversationHistory += `Bot: ${reply}\n`;

        typing.remove();
        appendMessage("bot", translatedReply);

        startLipSync();
        await speakText(translatedReply, languageData[currentLang].code);
      } catch (error) {
        typing.remove();
        appendMessage("bot", "⚠️ Sorry, something went wrong.");
        console.error("Gemini error:", error);
      }
    }
  };

  recognition.onerror = (event) => {
    console.error("Speech recognition error:", event.error);
    // Normalize state
    isRecognizing = false;
    // Handle specific errors
    if (event.error === 'aborted') {
      // Caused by explicit stop(); don't auto-restart
      return;
    }
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      appendMessage("bot", "⚠️ Microphone permission denied. Please allow mic access.");
      stopContinuousChat();
      return;
    }
    if (event.error === 'audio-capture') {
      appendMessage("bot", "⚠️ No microphone found. Please check your audio device.");
      stopContinuousChat();
      return;
    }
    // For 'no-speech' or transient errors, schedule a safe restart
    if (isChatActive) {
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        restartTimer = null;
        if (isChatActive && !isRecognizing) {
          try {
            recognition.start();
            isRecognizing = true;
          } catch (e) {
            console.warn('Recognition restart failed:', e);
          }
        }
      }, 400);
    }
  };

  recognition.onend = () => {
    // Recognition naturally ends after a phrase
    isRecognizing = false;
    if (isChatActive) {
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        restartTimer = null;
        if (isChatActive && !isRecognizing) {
          try {
            recognition.start();
            isRecognizing = true;
          } catch (e) {
            console.warn('Recognition restart failed:', e);
          }
        }
      }, 250);
    }
  };

  try {
    recognition.start();
    isRecognizing = true;
  } catch (e) {
    console.warn('Recognition start failed:', e);
  }
  isChatActive = true;
  micButton.textContent = "⏹️ Stop Chat";
};

const stopContinuousChat = () => {
  isChatActive = false;
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  try {
    if (isRecognizing) recognition.stop();
  } catch (e) {
    // ignore
  } finally {
    isRecognizing = false;
  }
  micButton.textContent = "🎤 Start Chat";
};

micButton.addEventListener("click", () => {
  if (isChatActive) {
    stopContinuousChat();
    micButton.textContent = "🎤 Start Chat";
  } else {
    startContinuousChat();
    micButton.textContent = "⏹️ Stop Chat";
  }
});
const analysisButton = document.createElement("button");
analysisButton.textContent = "Analysis";
analysisButton.style.padding = "0.8rem 1.5rem";
analysisButton.style.background = "var(--pause-blue)";
analysisButton.style.color = "var(--white)";
analysisButton.style.border = "none";
analysisButton.style.borderRadius = "8px";
analysisButton.style.cursor = "pointer";
analysisButton.style.fontWeight = "500";
analysisButton.style.transition = "all 0.3s ease";
analysisButton.style.marginTop = "1rem";

analysisButton.addEventListener("click", () => {
  window.location.href = "/analysis/";
});

document.querySelector(".chat-controls").appendChild(analysisButton);

document.getElementById("save-report").addEventListener("click", () => {
  console.log("buton cliced");

  const report = {
    initialMood: document.getElementById("initial-mood").value,
    situation: document.getElementById("situation").value,
    automaticThought: document.getElementById("automatic-thought").value,
    emotions: document.getElementById("emotions").value,
    cognitiveDistortion: document.getElementById("cognitive-distortion").value,
    reframedThought: document.getElementById("reframed-thought").value,
    currentMood: document.getElementById("current-mood").value,
  };

  let savedReports = JSON.parse(localStorage.getItem("savedReports")) || [];
  savedReports.push(report);
  localStorage.setItem("savedReports", JSON.stringify(savedReports));

  alert("Report saved successfully!");
});
