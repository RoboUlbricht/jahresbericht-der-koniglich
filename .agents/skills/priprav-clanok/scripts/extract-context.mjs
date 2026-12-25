import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  let mdPath = null;
  let maxDeChars = 30000;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--max-de-chars') {
      const val = Number(argv[i + 1]);
      if (!Number.isFinite(val) || val < 0) {
        throw new Error('Invalid value for --max-de-chars');
      }
      maxDeChars = val;
      i++;
    } else if (!arg.startsWith('--') && !mdPath) {
      mdPath = arg;
    } else {
      throw new Error(`Unknown or duplicate argument: ${arg}`);
    }
  }

  if (!mdPath) {
    throw new Error('Usage: node extract-context.mjs <path-to-md> [--max-de-chars 30000]');
  }

  return { mdPath, maxDeChars };
}

function findProjectRoot(startDir) {
  let current = path.resolve(startDir);
  while (true) {
    if (
      fs.existsSync(path.join(current, 'data', 'index.json')) ||
      fs.existsSync(path.join(current, 'package.json'))
    ) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function readJsonNoBom(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function findPublication(projectRoot, targetDir) {
  if (!projectRoot) return null;
  const indexPath = path.join(projectRoot, 'data', 'index.json');
  if (!fs.existsSync(indexPath)) return null;

  try {
    const indexData = readJsonNoBom(indexPath);
    const yearStr = path.basename(targetDir);
    const magDir = path.basename(path.dirname(targetDir));

    for (const mag of indexData.magazines || []) {
      if (mag.directory !== magDir) continue;
      for (const pub of mag.published || []) {
        if (String(pub.year) === yearStr) {
          return {
            title: mag.title,
            directory: mag.directory,
            year: pub.year,
            id: pub.id ?? null,
            origin: pub.origin ?? null,
          };
        }
      }
      return {
        title: mag.title,
        directory: mag.directory,
        year: /^\d+$/.test(yearStr) ? Number(yearStr) : yearStr,
        id: null,
        origin: null,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function findSourcesInDir(dir, publication) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const normalized = files.find((f) => /^normalized-.*\.txt$/i.test(f));
  const skFile = files.find((f) => /^sk-.*\.txt$/i.test(f));

  let deFile = normalized ?? null;
  if (!deFile && publication?.id) {
    const byId = `${publication.id}.txt`;
    if (files.includes(byId)) {
      deFile = byId;
    }
  }
  if (!deFile) {
    deFile =
      files.find(
        (f) => /\.txt$/i.test(f) && !/^sk-/i.test(f) && !/^normalized-/i.test(f)
      ) ?? null;
  }

  const imagesCandidate = path.join(dir, 'images');
  const imagesDir =
    fs.existsSync(imagesCandidate) && fs.statSync(imagesCandidate).isDirectory()
      ? imagesCandidate
      : null;

  return {
    deSource: deFile ? path.join(dir, deFile) : null,
    skSource: skFile ? path.join(dir, skFile) : null,
    imagesDir,
  };
}

function parsePagedText(text) {
  const lines = text.split(/\r?\n/);
  const pages = new Map();
  let currentPage = null;
  let buffer = [];

  for (const line of lines) {
    const match = line.match(/^## Page:\s*(\d+)\s*$/);
    if (match) {
      if (currentPage !== null) {
        pages.set(currentPage, buffer.join('\n').trim());
      }
      currentPage = Number(match[1]);
      buffer = [];
    } else if (currentPage !== null) {
      buffer.push(line);
    }
  }

  if (currentPage !== null) {
    pages.set(currentPage, buffer.join('\n').trim());
  }

  return pages;
}

function getLastParagraph(text, maxChars = 600) {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const paragraphs = trimmed.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const last = paragraphs.at(-1) ?? trimmed;
  return last.length > maxChars ? last.slice(-maxChars) : last;
}

function getFirstParagraph(text, maxChars = 600) {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const paragraphs = trimmed.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const first = paragraphs[0] ?? trimmed;
  return first.length > maxChars ? first.slice(0, maxChars) : first;
}

function getScanPath(imagesDir, page) {
  if (!imagesDir || page === null || page === undefined) return null;
  const candidate = path.join(imagesDir, `${page}.jpg`);
  return fs.existsSync(candidate) ? candidate : null;
}

function parseMarkdownFile(rawMd) {
  const eol = rawMd.includes('\r\n') ? 'crlf' : 'lf';
  const lines = rawMd.split(/\r?\n/);
  const markers = [];

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^## Page:\s*(\d+)\s*$/);
    if (match) {
      markers.push({
        page: Number(match[1]),
        lineIndex: i,
        markerLine: i + 1,
      });
    }
  }

  const pages = [];
  let inferredFirstPage = false;
  const pageBreaks = [];

  if (markers.length > 0) {
    const prefixLines = lines.slice(0, markers[0].lineIndex);
    const hasPrefixContent = prefixLines.some((l) => l.trim() !== '');
    if (hasPrefixContent) {
      inferredFirstPage = true;
      pages.push(markers[0].page - 1);
    }

    for (let idx = 0; idx < markers.length; idx++) {
      const m = markers[idx];
      pages.push(m.page);

      const prevStart = idx === 0 ? 0 : markers[idx - 1].lineIndex + 1;
      const nextEnd = idx + 1 < markers.length ? markers[idx + 1].lineIndex : lines.length;

      const beforeText = lines.slice(prevStart, m.lineIndex).join('\n');
      const afterText = lines.slice(m.lineIndex + 1, nextEnd).join('\n');

      const fromPage = idx === 0 ? (inferredFirstPage ? m.page - 1 : null) : markers[idx - 1].page;
      if (fromPage !== null) {
        pageBreaks.push({
          fromPage,
          toPage: m.page,
          markerLine: m.markerLine,
          skBefore: getLastParagraph(beforeText, 600),
          skAfter: getFirstParagraph(afterText, 600),
        });
      }
    }
  }

  return { eol, lines, markers, pages, inferredFirstPage, pageBreaks };
}

function detectSuspectLines(lines, markers, inferredFirstPage, imagesDir) {
  const suspects = [];
  let currentPage =
    markers.length > 0
      ? inferredFirstPage
        ? markers[0].page - 1
        : markers[0].page
      : null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const pageMatch = line.match(/^## Page:\s*(\d+)\s*$/);
    if (pageMatch) {
      currentPage = Number(pageMatch[1]);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) continue;

    const prevEmpty = i === 0 || lines[i - 1].trim() === '' || /^## Page:\s*\d+\s*$/.test(lines[i - 1]);
    const nextEmpty =
      i === lines.length - 1 ||
      lines[i + 1].trim() === '' ||
      /^## Page:\s*\d+\s*$/.test(lines[i + 1]);

    let reason = null;

    if (/\[Img:[^\]]*\]/i.test(trimmed)) {
      reason = 'image_placeholder';
    } else if (/^\(L\.\s*S\.\)$/i.test(trimmed)) {
      reason = null;
    } else if (
      prevEmpty &&
      nextEmpty &&
      (/^(od|von|zu|in|a|v|z)$/i.test(trimmed) || /^[a-záäčďéíĺľňóôŕšťúýž]{1,3}$/i.test(trimmed))
    ) {
      reason = 'standalone_short_fragment';
    } else if (!/^-{3,}$/.test(trimmed) && !/^[-*]\s/.test(trimmed) && /\p{L}-$/u.test(trimmed)) {
      reason = 'trailing_hyphen';
    }

    if (reason) {
      suspects.push({
        line: i + 1,
        text: trimmed,
        reason,
        page: currentPage,
        scan: getScanPath(imagesDir, currentPage),
      });
    }
  }

  return suspects;
}

function findToponymMatches(projectRoot, corpusText) {
  if (!projectRoot) return [];
  const toponymsPath = path.join(projectRoot, 'data', 'slovak-toponyms.json');
  if (!fs.existsSync(toponymsPath)) return [];

  try {
    const data = readJsonNoBom(toponymsPath);
    const lowerCorpus = corpusText.toLowerCase();
    const matches = [];
    const seen = new Set();

    for (const [category, catObj] of Object.entries(data.categories || {})) {
      for (const term of catObj.terms || []) {
        const key = `${category}:${term.id}`;
        if (seen.has(key)) continue;

        const variants = [
          ...(term.sk || []),
          ...(term.de || []),
          ...(term.hu || []),
        ].filter((v) => typeof v === 'string' && v.trim().length >= 4);

        const matched = variants.some((variant) =>
          lowerCorpus.includes(variant.trim().toLowerCase())
        );

        if (matched) {
          seen.add(key);
          matches.push({
            category,
            id: term.id,
            sk: term.sk || [],
            de: term.de || [],
            hu: term.hu || [],
          });
        }
      }
    }

    return matches;
  } catch {
    return [];
  }
}

function main() {
  const { mdPath, maxDeChars } = parseArgs(process.argv.slice(2));
  const filePath = path.resolve(mdPath);

  if (!fs.existsSync(filePath)) {
    throw new Error(`Target file not found: ${filePath}`);
  }

  const dir = path.dirname(filePath);
  const projectRoot = findProjectRoot(dir);
  const publication = findPublication(projectRoot, dir);
  const { deSource, skSource, imagesDir } = findSourcesInDir(dir, publication);

  const rawMd = fs.readFileSync(filePath, 'utf8');
  const { eol, lines, markers, pages, inferredFirstPage, pageBreaks } = parseMarkdownFile(rawMd);

  const dePagesMap = deSource ? parsePagedText(fs.readFileSync(deSource, 'utf8')) : new Map();

  const enrichedBreaks = pageBreaks.map((brk) => {
    const deFrom = dePagesMap.get(brk.fromPage) ?? '';
    const deTo = dePagesMap.get(brk.toPage) ?? '';
    return {
      ...brk,
      deFromTail: deFrom ? (deFrom.length > 700 ? deFrom.slice(-700) : deFrom) : null,
      deToHead: deTo ? (deTo.length > 700 ? deTo.slice(0, 700) : deTo) : null,
      scanFrom: getScanPath(imagesDir, brk.fromPage),
      scanTo: getScanPath(imagesDir, brk.toPage),
    };
  });

  const dePages = [];
  let remainingChars = maxDeChars;
  let fullDeCorpus = '';

  for (const page of pages) {
    const fullText = dePagesMap.get(page) ?? null;
    if (fullText) {
      fullDeCorpus += '\n' + fullText;
    }

    let textOut = fullText;
    let truncated = false;

    if (fullText !== null) {
      if (remainingChars <= 0) {
        textOut = '';
        truncated = true;
      } else if (fullText.length > remainingChars) {
        textOut = fullText.slice(0, remainingChars);
        truncated = true;
        remainingChars = 0;
      } else {
        remainingChars -= fullText.length;
      }
    }

    dePages.push({
      page,
      text: textOut,
      scan: getScanPath(imagesDir, page),
      ...(truncated ? { truncated: true } : {}),
    });
  }

  const suspectLines = detectSuspectLines(lines, markers, inferredFirstPage, imagesDir);
  const toponymMatches = findToponymMatches(projectRoot, rawMd + '\n' + fullDeCorpus);

  const result = {
    filePath,
    dir,
    projectRoot,
    eol,
    publication,
    sources: {
      deSource,
      skSource,
      imagesDir,
    },
    pages,
    inferredFirstPage,
    pageBreaks: enrichedBreaks,
    dePages,
    suspectLines,
    toponymMatches,
  };

  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

main();
