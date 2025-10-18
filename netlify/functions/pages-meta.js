const fs = require('fs');
const path = require('path');
const pdfParseMod = require('pdf-parse');
const pdfParse = typeof pdfParseMod === 'function' ? pdfParseMod : pdfParseMod.default;
const BOOK_TO_PDF_OFFSET = 5;
let totalPages = null;

exports.handler = async () => {
  try {
    if (!totalPages) {
      const pdfPath = path.resolve(__dirname, '../../assets/Junior Maths Class 4s.pdf');
      const data = fs.readFileSync(pdfPath);
      const pages = [];
      const res = await pdfParse(data, {
        pagerender: pageData => pageData.getTextContent().then(tc => {
          pages.push(tc.items.map(it => it.str).join(' '));
          return pages[pages.length - 1];
        })
      });
      totalPages = pages.length || res.numpages || null;
    }
    return { statusCode: 200, body: JSON.stringify({ totalPages, bookToPdfOffset: BOOK_TO_PDF_OFFSET }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};
