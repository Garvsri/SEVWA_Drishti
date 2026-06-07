// ── STATE ────────────────────────────────────────────
let dictionary = {};
let mic        = null;
let lastTopic  = "";
let geminiTimer = null;

const YOUTUBE_API_KEY = 'AIzaSyCJPzxwXw2Hzzb2KSkS5YWU_3V3umDmDMQ';
const GEMINI_API_KEY  = 'AIzaSyCu8cdLhJpnGjeY4WvMNbc6mDrQ-HBTE8A';
const PEXELS_API_KEY  = '7ylX2KEH3wRe6Sh3QzCANhHuENkXRS68BSIttc1KwhmBexTzCxYaDobK';

// ── LOAD DICTIONARY ──────────────────────────────────
fetch('dictionary.json')
    .then(r => r.json())
    .then(data => {
        dictionary = data;
        const count = Object.keys(data).length;
        document.getElementById('dictStatus').innerText
            = count + ' keywords loaded';
        console.log('Dictionary loaded:', count, 'keywords');
    })
    .catch(err => {
        document.getElementById('dictStatus').innerText
            = 'Dictionary failed to load';
        console.error('Dictionary error:', err);
    });

// ── START LISTENING ──────────────────────────────────
function startListening() {

    if (!('webkitSpeechRecognition' in window)) {
        alert('Please open this file in Google Chrome.');
        return;
    }

    if (Object.keys(dictionary).length === 0) {
        alert('Dictionary not loaded yet. Please wait.');
        return;
    }

    mic                = new webkitSpeechRecognition();
    mic.continuous     = true;
    mic.interimResults = true;
    mic.lang           = 'hi-IN';

    mic.onstart = function() {
        document.getElementById('startBtn').style.display = 'none';
        document.getElementById('stopBtn').style.display  = 'inline';
        document.getElementById('dot').classList.add('active');
        document.getElementById('statusText').innerText   = 'Listening';
        document.getElementById('transcript').innerText   = '...';
    };

    mic.onresult = function(event) {
        let recentText = '';
        for (let i = 0; i < event.results.length; i++) {
            recentText += event.results[i][0].transcript + ' ';
        }

        const allWords = recentText.trim().split(/\s+/);
        const last10   = allWords.slice(-10).join(' ');
        document.getElementById('transcript').innerText = last10;

        const last20 = allWords.slice(-20).join(' ').toLowerCase();

        const matched = findTopicInDictionary(last20);

        if (!matched) {
            clearTimeout(geminiTimer);
            geminiTimer = setTimeout(() => {
                askGeminiForUnknownTopic(last20);
            }, 3000);
        } else {
            clearTimeout(geminiTimer);
        }
    };

    mic.onend = function() {
        if (document.getElementById('stopBtn').style.display !== 'none') {
            lastTopic = "";
            mic.start();
        }
    };

    mic.onerror = function(e) {
        if (e.error === 'not-allowed') {
            alert('Microphone access denied.\n' +
                  'Click the mic icon in Chrome and allow access.');
        }
        console.log('Mic error:', e.error);
    };

    mic.start();
}

function stopListening() {
    if (mic) { mic.stop(); mic = null; }
    clearTimeout(geminiTimer);
    lastTopic = "";
    document.getElementById('startBtn').style.display = 'inline';
    document.getElementById('stopBtn').style.display  = 'none';
    document.getElementById('dot').classList.remove('active');
    document.getElementById('statusText').innerText   = 'Not listening';
    document.getElementById('transcript').innerText   = 'Waiting...';
}

function findTopicInDictionary(text) {
    const sortedKeys = Object.keys(dictionary).sort((a, b) => b.length - a.length);
    for (let keyword of sortedKeys) {
        if (text.includes(keyword.toLowerCase())) {
            const entry        = dictionary[keyword];
            const displayTopic = entry.search;
            const imageTopic   = entry.image;
            const customImage  = entry.custom     || null;
            const pinVideo     = entry.pin_video  || null;
            const pinImage     = entry.pin_image  || null;
            const videoHint    = entry.video      || entry.search;
            const startTime    = entry.start_time || null;

            if (displayTopic !== lastTopic) {
                lastTopic = displayTopic;
                document.getElementById('topic').innerText = displayTopic;

                if (pinImage) {
                    const img = document.getElementById('imageBox');
                    img.src   = pinImage;
                    img.style.display = 'block';
                    document.getElementById('imagePlaceholder').style.display = 'none';
                } else {
                    fetchImage(imageTopic, customImage);
                }

                // If pinned video exists — embed it directly, skip APIs
                if (pinVideo) {
                    embedVideo(pinVideo, startTime);
                } else {
                    askGeminiForVideo(displayTopic, videoHint, startTime);
                }
            }
            return true;
        }
    }
    lastTopic = "";
    return false;
}

// ── ASK GEMINI FOR VIDEO ─────────────────────────────
async function askGeminiForVideo(displayTopic, videoHint, startTime) {

    document.getElementById('videoPlaceholder').style.display = 'flex';
    document.getElementById('videoFrame').src = '';

    const prompt = `You are helping a classroom teaching tool in India for gas pipeline safety training.

The mentor is teaching about: "${displayTopic}"
Suggested search hint: "${videoHint}"

Generate the single best YouTube search query (in English, 4-6 words only) to find the most relevant video for this exact topic.

Rules:
- Think about what kind of video actually exists on YouTube for this topic
- For equipment or processes (valves, pipes, welding) — use "animation" or "how it works"
- For procedures or permits (hot work permit, cold work permit, SOP) — use "explained" or "Hindi"
- For concepts (risk, hazard, bird triangle) — use "explained animated"
- For topics with no dedicated video — broaden to closest related topic that has good videos
- Never add "training video" as a suffix — it returns generic irrelevant results
- Never return funny, entertainment, or comedy videos
- Keep query specific and natural — 4 to 6 words only

Reply with ONLY the search query. Nothing else. No explanation. No punctuation at the end.`;

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }]
                })
            }
        );

        const data        = await response.json();
        const searchQuery = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || videoHint;

        console.log('Gemini video query:', searchQuery);
        document.getElementById('topic').innerText = searchQuery;
        fetchVideo(searchQuery || videoHint || displayTopic, startTime);

    } catch (err) {
        console.error('Gemini video error:', err);
        fetchVideo(videoHint, startTime);
    }
}

// ── ASK GEMINI FOR UNKNOWN TOPIC ─────────────────────
async function askGeminiForUnknownTopic(spokenText) {

    if (!spokenText || spokenText.trim().length < 5) return;

    const prompt = `You are helping a classroom teaching tool in India for gas pipeline safety training.
The teacher just said: "${spokenText}"

Based on this, give me:
1. The best YouTube search query (English, 4-6 words) for a relevant video
2. A short English term (1-2 words) for image search

Reply in this exact format only:
SEARCH: <youtube query>
IMAGE: <image term>`;

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: prompt }] }]
                })
            }
        );

        const data  = await response.json();
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

        const searchMatch = reply.match(/SEARCH:\s*(.+)/);
        const imageMatch  = reply.match(/IMAGE:\s*(.+)/);

        if (searchMatch && imageMatch) {
            const searchQuery = searchMatch[1].trim();
            const imageQuery  = imageMatch[1].trim();

            if (searchQuery !== lastTopic) {
                lastTopic = searchQuery;
                document.getElementById('topic').innerText = searchQuery;
                fetchVideo(searchQuery);
                fetchImage(imageQuery, null);
            }
        }
    } catch (err) {
        console.error('Gemini unknown topic error:', err);
    }
}

// ── FETCH VIDEO ──────────────────────────────────────
function fetchVideo(query, startTime) {
    const encoded = encodeURIComponent(query);

    document.getElementById('videoPlaceholder').style.display = 'flex';
    document.getElementById('videoFrame').src = '';

    fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encoded}&type=video&maxResults=10&videoEmbeddable=true&relevanceLanguage=hi&key=${YOUTUBE_API_KEY}`)
        .then(r => r.json())
        .then(data => {
            console.log('YT RESULT', query, data);
            if (!data.items || data.items.length === 0) {
                console.log('No YouTube results for:', query);
                return;
            }
            const ids = data.items.map(i => i.id.videoId).join(',');
            rankAndEmbed(data.items, ids, startTime);
        })
        .catch(err => console.error('YouTube error:', err));
}

// ── RANK AND EMBED ────────────────────────────────────
function rankAndEmbed(items, ids, startTime) {
    fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${ids}&key=${YOUTUBE_API_KEY}`)
        .then(r => r.json())
        .then(statsData => {
            const statsMap = {};
            if (statsData.items) {
                statsData.items.forEach(v => {
                    statsMap[v.id] = {
                        views    : parseInt(v.statistics.viewCount || 0),
                        duration : v.contentDetails.duration
                    };
                });
            }

            const scored = items.map(item => {
                const id       = item.id.videoId;
                const stats    = statsMap[id] || { views: 0, duration: 'PT0S' };
                const mins     = parseDurationMinutes(stats.duration);
                const durBonus = (mins >= 2 && mins <= 10) ? 1000000 : 0;
                return { videoId: id, score: stats.views + durBonus };
            });

            scored.sort((a, b) => b.score - a.score);
            tryEmbed(scored, 0, startTime);
        })
        .catch(() => tryEmbed(items.map(i => ({ videoId: i.id.videoId })), 0, startTime));
}

// ── PARSE DURATION ────────────────────────────────────
function parseDurationMinutes(duration) {
    const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return 0;
    return parseInt(match[1] || 0) * 60 + parseInt(match[2] || 0);
}

// ── TRY EMBED ────────────────────────────────────────
// FIXED: removed broken frame.onload logic
// Simply set src after short delay so iframe resets cleanly
function tryEmbed(items, index, startTime) {
    if (index >= items.length) {
        document.getElementById('videoPlaceholder').style.display = 'flex';
        return;
    }

    const videoId = items[index].videoId;
    embedVideo(videoId, startTime);
}

function embedVideo(videoIdOrUrl, startTime) {
    const parsed = parseYouTubeVideo(videoIdOrUrl);
    if (!parsed.videoId) {
        console.warn('Invalid YouTube video:', videoIdOrUrl);
        document.getElementById('videoPlaceholder').style.display = 'flex';
        return;
    }

    const frame = document.getElementById('videoFrame');
    const startSeconds = normalizeStartTime(startTime) ?? parsed.startTime;
    const params = new URLSearchParams({
        autoplay: '1',
        mute: '1',
        rel: '0'
    });

    if (startSeconds) {
        params.set('start', String(startSeconds));
    }

    // Clear src first, then load after 100ms so iframe resets properly
    frame.src = '';
    setTimeout(() => {
        frame.src = `https://www.youtube.com/embed/${parsed.videoId}?${params.toString()}`;
        document.getElementById('videoPlaceholder').style.display = 'none';
    }, 100);
}

function parseYouTubeVideo(videoIdOrUrl) {
    const value = String(videoIdOrUrl || '').trim();
    if (!value) return { videoId: '', startTime: null };

    const urlMatch = value.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    const idMatch = value.match(/^([A-Za-z0-9_-]{11})(?:[?&].*)?$/);
    const timeMatch = value.match(/[?&](?:t|start)=([^&]+)/);

    return {
        videoId: (urlMatch && urlMatch[1]) || (idMatch && idMatch[1]) || '',
        startTime: normalizeStartTime(timeMatch && timeMatch[1])
    };
}

function normalizeStartTime(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.max(0, Math.floor(value));
    }

    const text = String(value).trim().toLowerCase();
    if (!text) return null;

    if (/^\d+$/.test(text)) return parseInt(text, 10);
    if (/^\d+s$/.test(text)) return parseInt(text, 10);

    const clockParts = text.split(':').map(part => parseInt(part, 10));
    if (clockParts.length > 1 && clockParts.every(Number.isFinite)) {
        return clockParts.reduce((total, part) => (total * 60) + part, 0);
    }

    const hours = text.match(/(\d+)\s*h/);
    const mins  = text.match(/(\d+)\s*m/);
    const secs  = text.match(/(\d+)\s*s/);
    const total = (parseInt(hours?.[1] || 0) * 3600) +
                  (parseInt(mins?.[1]  || 0) * 60) +
                   parseInt(secs?.[1]  || 0);

    return total || null;
}

// ── FETCH IMAGE ──────────────────────────────────────
function fetchImage(imageTopic, customImage) {
    document.getElementById('imagePlaceholder').style.display = 'flex';
    document.getElementById('imageBox').style.display = 'none';

    if (customImage) {
        const img = document.getElementById('imageBox');
        img.src   = customImage;
        img.style.display = 'block';
        document.getElementById('imagePlaceholder').style.display = 'none';
        img.onerror = () => fetchFromPexels(imageTopic);
        return;
    }

    fetchFromPexels(imageTopic);
}

// ── PEXELS ───────────────────────────────────────────
function fetchFromPexels(imageTopic) {
    fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(imageTopic)}&per_page=1`,
        { headers: { Authorization: PEXELS_API_KEY } }
    )
    .then(r => r.json())
    .then(data => {
        if (data.photos && data.photos.length > 0) {
            const img = document.getElementById('imageBox');
            img.src   = data.photos[0].src.large;
            img.style.display = 'block';
            document.getElementById('imagePlaceholder').style.display = 'none';
        } else {
            fetchFromWikipedia(imageTopic);
        }
    })
    .catch(() => fetchFromWikipedia(imageTopic));
}

// ── WIKIPEDIA ────────────────────────────────────────
function fetchFromWikipedia(imageTopic) {
    const query = imageTopic.replace(/ /g, '_');
    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`)
        .then(r => r.json())
        .then(data => {
            if (data.thumbnail) {
                const img = document.getElementById('imageBox');
                img.src   = data.thumbnail.source;
                img.style.display = 'block';
                document.getElementById('imagePlaceholder').style.display = 'none';
            } else {
                fetchFromWikimedia(imageTopic);
            }
        })
        .catch(() => fetchFromWikimedia(imageTopic));
}

// ── WIKIMEDIA COMMONS ────────────────────────────────
function fetchFromWikimedia(imageTopic) {
    const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(imageTopic)}&prop=pageimages&format=json&pithumbsize=600&origin=*`;
    fetch(url)
        .then(r => r.json())
        .then(data => {
            const page = Object.values(data.query.pages)[0];
            if (page && page.thumbnail) {
                const img = document.getElementById('imageBox');
                img.src   = page.thumbnail.source;
                img.style.display = 'block';
                document.getElementById('imagePlaceholder').style.display = 'none';
            }
        })
        .catch(() => {});
}
