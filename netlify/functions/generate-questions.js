const fs = require('fs');
const path = require('path');
const pdfParseMod = require('pdf-parse');
const pdfParse = typeof pdfParseMod === 'function' ? pdfParseMod : pdfParseMod.default;

const BOOK_TO_PDF_OFFSET = 5; // book page 1 = PDF page 6
const MODEL_ID = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

let pagesCache = null;
let totalPages = null;

async function ensurePdfLoaded() {
  if (pagesCache && totalPages) return;
  const pdfPath = path.resolve(__dirname, '../../assets/Junior Maths Class 4s.pdf');
  const data = fs.readFileSync(pdfPath);
  const pages = [];
  const res = await pdfParse(data, {
    pagerender: pageData => pageData.getTextContent().then(tc => {
      const txt = tc.items.map(it => it.str).join(' ').replace(/\s+/g, ' ').trim();
      pages.push(txt);
      return txt;
    })
  });
  totalPages = pages.length || res.numpages || null;
  pagesCache = pages;
}

function resolvePdfIndex(bookPage) {
  const pdfPage = Number(bookPage) + BOOK_TO_PDF_OFFSET;
  if (!totalPages || pdfPage < 1 || pdfPage > totalPages) return null;
  return pdfPage - 1;
}

function cleanToJsonArray(raw) {
  const t = (raw || '').replace(/^```json/i, '').replace(/```$/i, '').trim();
  try { const arr = JSON.parse(t); if (Array.isArray(arr)) return arr; } catch {}
  return (raw || '').split(/\n+/).map(x => x.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean).slice(0,10);
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

    const API_KEY = process.env.GEMINI_API_KEY;
    if (!API_KEY) return { statusCode: 500, body: JSON.stringify({ error: 'Missing GEMINI_API_KEY' }) };

    const { bookPage } = JSON.parse(event.body || '{}');
    await ensurePdfLoaded();

    const pdfIdx = resolvePdfIndex(bookPage);
    if (pdfIdx == null) return { statusCode: 400, body: JSON.stringify({ error: `Book page ${bookPage} out of range.` }) };
    const sourceText = pagesCache[pdfIdx] || '';

    const prompt = `
You are a teacher creating practice for Class 4. Read the page content and write EXACTLY 10 concise questions that test the same concepts.
Mix types: 4 fill-in-the-blanks / short calculation, 3 word problems, and 3 "explain/choose/correct" style.
Use simple, age-appropriate language. Do not include answers.

Return ONLY a valid JSON array of 10 strings. No extra text, no markdown.

PAGE CONTENT:
${sourceText}
`;

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL_ID}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }]}] })
    });

    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      return { statusCode: r.status, body: JSON.stringify({ error: err?.error?.message || 'Gemini API error' }) };
    }

    const data = await r.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const questions = cleanToJsonArray(raw);
    const normalized = questions.slice(0, 10).concat(Array(Math.max(0, 10 - questions.length)).fill('_____'));

    return { statusCode: 200, body: JSON.stringify({ questions: normalized, meta: { bookPage, pdfPage: pdfIdx + 1 } }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};
