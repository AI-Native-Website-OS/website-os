// PDF.js also ships a Node-only canvas factory. Webpack otherwise embeds the
// build machine's absolute filename in the unreachable createRequire branch.
module.exports = function stripNodeCanvasPath(source) {
  return source.replace(/\.createRequire\(import\.meta\.url\)/g,
    '.createRequire("file:///pdfjs-dist/build/pdf.mjs")');
};
