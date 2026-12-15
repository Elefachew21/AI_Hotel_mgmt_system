const POSITIVE = { en: ["excellent", "great", "good", "clean", "comfortable", "friendly", "helpful", "delicious", "love", "wonderful", "fast", "value"], am: ["ጥሩ", "በጣም ጥሩ", "ንጹህ", "ምቹ", "ደስተኛ", "አመሰግናለሁ"] };
const NEGATIVE = { en: ["bad", "poor", "dirty", "uncomfortable", "rude", "slow", "cold", "expensive", "disappointing", "waited", "broken", "never"], am: ["መጥፎ", "ቆሻሻ", "አይመችም", "ዘገየ", "ቀዝቃዛ", "አልረካሁም"] };
const TOPICS = { en: { "room cleanliness": ["clean", "dirty", "cleanliness"], "room comfort": ["comfort", "comfortable", "bed", "sleep"], "staff service": ["staff", "reception", "service", "friendly", "rude"], facilities: ["facility", "pool", "wifi", "internet", "amenities"], "reservation experience": ["reservation", "booking", "check-in", "checkout"], "payment experience": ["payment", "pay", "price", "expensive"], "food quality": ["food", "taste", "delicious", "meal"], "food temperature": ["hot", "cold", "temperature"], "menu variety": ["menu", "variety", "options"], "waiting time": ["wait", "slow", "fast", "quick"], cleanliness: ["clean", "dirty"], "value for money": ["value", "price", "expensive"] }, am: { cleanliness: ["ንጹህ", "ቆሻሻ"], comfort: ["ምቹ", "አልመችም"], service: ["አገልግሎት", "ሰራተኛ"], food: ["ምግብ", "ጣዕም"], "waiting time": ["ዘገየ", "ፈጣን"] } };
const includesAny = (text, words) => words.some((word) => text.includes(word));
const detectLanguage = (text) => /[\u1200-\u137f]/u.test(text) ? "am" : "en";

const heuristicAnalyze = ({ text, rating, targetType }) => {
  const normalized = String(text || "").trim().toLowerCase();
  const language = detectLanguage(normalized);
  const positive = POSITIVE[language].filter((word) => normalized.includes(word)).length;
  const negative = NEGATIVE[language].filter((word) => normalized.includes(word)).length;
  const positiveTopics = Object.entries(TOPICS[language]).filter(([, words]) => includesAny(normalized, words) && positive >= negative).map(([topic]) => topic).slice(0, 8);
  const negativeTopics = Object.entries(TOPICS[language]).filter(([, words]) => includesAny(normalized, words) && negative > positive).map(([topic]) => topic).slice(0, 8);
  const ratingSignal = Number(rating) >= 4 ? 1 : Number(rating) <= 2 ? -1 : 0;
  const score = positive - negative + ratingSignal;
  const sentiment = positive > 0 && negative > 0 ? "MIXED" : score > 0 ? "POSITIVE" : score < 0 ? "NEGATIVE" : "NEUTRAL";
  const confidence = Math.min(0.95, Math.max(0.45, 0.5 + Math.abs(score) * 0.12 + (normalized.length > 80 ? 0.08 : 0)));
  const themes = [...new Set([...positiveTopics, ...negativeTopics])];
  return { sentiment, confidence, positiveTopics, negativeTopics, themes, summary: `${sentiment.toLowerCase()} ${targetType.toLowerCase()} guest feedback${themes.length ? ` focused on ${themes.slice(0, 3).join(", ")}` : " with no specific topic detected"}.`, insight: negativeTopics.length ? `Review ${negativeTopics.slice(0, 3).join(", ")} and monitor similar guest feedback.` : "No immediate service issue was identified by the analysis." };
};

const openAiAnalyze = async ({ text, rating, targetType }) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.AI_TIMEOUT_MS || 10000));
  try {
    const response = await fetch(process.env.AI_BASE_URL || "https://api.openai.com/v1/chat/completions", { method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.AI_API_KEY}` }, body: JSON.stringify({ model: process.env.AI_MODEL || "gpt-4o-mini", temperature: 0, response_format: { type: "json_object" }, messages: [{ role: "system", content: "Analyze hotel or restaurant review text. Return only JSON with sentiment (POSITIVE, NEUTRAL, NEGATIVE, MIXED), confidence (0..1), positiveTopics, negativeTopics, themes, summary, insight. Do not infer facts not present." }, { role: "user", content: JSON.stringify({ targetType, rating, text }) }] }) });
    if (!response.ok) throw new Error(`AI provider returned HTTP ${response.status}`);
    const body = await response.json();
    return body.choices?.[0]?.message?.content ? JSON.parse(body.choices[0].message.content) : null;
  } finally { clearTimeout(timeout); }
};

export const analyzeSentiment = async (input) => process.env.AI_PROVIDER === "openai" && process.env.AI_API_KEY ? openAiAnalyze(input) : heuristicAnalyze(input);
export { heuristicAnalyze };
