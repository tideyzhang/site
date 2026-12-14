#!/usr/bin/env node
/**
 * tideyzhang 个人网站 · 本地可视化编辑后台（仅监听 127.0.0.1，零外部依赖）
 * 启动方式：npm run admin  或双击「启动编辑后台.command」
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONTENT_DIR = path.join(ROOT, 'src', 'content');
const SITE_JSON = path.join(CONTENT_DIR, 'site.json');
const PORT = Number(process.env.ADMIN_PORT || 4322);

const ALLOWED_TYPES = {
  poems: { dir: path.join(CONTENT_DIR, 'poems'), ext: '.json' },
  posts: { dir: path.join(CONTENT_DIR, 'posts'), ext: '.md' },
  media: { dir: path.join(CONTENT_DIR, 'media'), ext: '.json' },
  projects: { dir: path.join(CONTENT_DIR, 'projects'), ext: '.json' },
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? JSON.parse(raw) : {};
}

function safeFileName(name, ext) {
  if (!name || typeof name !== 'string') throw new Error('文件名不能为空');
  let clean = name.trim();
  if (!clean.endsWith(ext)) clean += ext;
  if (clean.includes('/') || clean.includes('\\') || clean.includes('..')) {
    throw new Error('非法文件名');
  }
  return clean;
}

/** 轻量 YAML frontmatter 解析/序列化（专为 posts/*.md 设计） */
function parseMarkdownPost(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) {
    return { title: '', date: '', summary: '', tags: [], draft: false, body: raw };
  }
  const fm = m[1];
  const body = m[2].replace(/^\r?\n/, '');
  const getStr = (key) => {
    const r = fm.match(new RegExp(`^${key}:\\s*(.*)$`, 'm'));
    if (!r) return '';
    return r[1].trim().replace(/^["']|["']$/g, '');
  };
  const tagsMatch = fm.match(/^tags:\s*\[(.*)\]/m);
  const tags = tagsMatch
    ? tagsMatch[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
    : [];
  const draftMatch = fm.match(/^draft:\s*(true|false)/m);
  return {
    title: getStr('title'),
    date: getStr('date'),
    summary: getStr('summary'),
    tags,
    draft: draftMatch ? draftMatch[1] === 'true' : false,
    body,
  };
}

function serializeMarkdownPost(obj) {
  const esc = (s) => JSON.stringify(String(s ?? ''));
  const lines = [
    '---',
    `title: ${esc(obj.title || '未命名文章')}`,
    `date: ${esc(obj.date || new Date().toISOString().slice(0, 10))}`,
  ];
  if (obj.summary) lines.push(`summary: ${esc(obj.summary)}`);
  const tags = Array.isArray(obj.tags) ? obj.tags.filter(Boolean) : [];
  lines.push(`tags: [${tags.map(esc).join(', ')}]`);
  if (obj.draft) lines.push('draft: true');
  lines.push('---', '', String(obj.body ?? '').trimEnd(), '');
  return lines.join('\n');
}

async function listCollection(type) {
  const cfg = ALLOWED_TYPES[type];
  if (!cfg) throw new Error('未知栏目类型');
  await fs.mkdir(cfg.dir, { recursive: true });
  const files = (await fs.readdir(cfg.dir)).filter((f) => f.endsWith(cfg.ext));
  const items = [];
  for (const filename of files) {
    const full = path.join(cfg.dir, filename);
    const raw = await fs.readFile(full, 'utf-8');
    if (cfg.ext === '.json') {
      const data = JSON.parse(raw);
      items.push({
        filename,
        title: data.title || filename,
        subtitle: data.issue ? `#${data.issue}` : (data.category || data.status || ''),
        date: data.date || '',
        order: data.order ?? null,
        issue: data.issue || '',
        author: data.author || '',
      });
    } else {
      const data = parseMarkdownPost(raw);
      items.push({
        filename,
        title: data.title || filename,
        subtitle: data.draft ? '草稿' : '',
        date: data.date || '',
      });
    }
  }
  if (type === 'poems') {
    items.sort((a, b) => b.issue.localeCompare(a.issue));
  } else if (type === 'projects') {
    items.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  } else {
    items.sort((a, b) => b.date.localeCompare(a.date));
  }
  return items;
}

async function runCmd(cmd, args) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd: ROOT,
      maxBuffer: 1024 * 1024 * 8,
    });
    return { ok: true, output: `${stdout}${stderr}`.trim() };
  } catch (err) {
    return {
      ok: false,
      output: `${err.stdout || ''}\n${err.stderr || ''}\n${err.message || ''}`.trim(),
    };
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const pathname = url.pathname;

    // 静态后台页面
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const html = await fs.readFile(path.join(__dirname, 'index.html'), 'utf-8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    // 读取全站栏目列表与 Git 状态
    if (req.method === 'GET' && pathname === '/api/list') {
      const type = url.searchParams.get('type');
      const items = await listCollection(type);
      sendJson(res, 200, { ok: true, items });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/git-status') {
      const r = await runCmd('git', ['status', '--short', '--', 'src/content', 'src/pages', '.pages.yml']);
      sendJson(res, 200, { ok: r.ok, changes: r.output ? r.output.split('\n') : [] });
      return;
    }

    // 读取单条内容
    if (req.method === 'GET' && pathname === '/api/item') {
      const type = url.searchParams.get('type');
      const cfg = ALLOWED_TYPES[type];
      if (!cfg) return sendJson(res, 400, { ok: false, error: '未知栏目类型' });
      const filename = safeFileName(url.searchParams.get('filename'), cfg.ext);
      const raw = await fs.readFile(path.join(cfg.dir, filename), 'utf-8');
      const data = cfg.ext === '.json' ? JSON.parse(raw) : parseMarkdownPost(raw);
      sendJson(res, 200, { ok: true, filename, data });
      return;
    }

    // 保存内容
    if (req.method === 'POST' && pathname === '/api/save') {
      const { type, filename, data } = await readBody(req);
      const cfg = ALLOWED_TYPES[type];
      if (!cfg) return sendJson(res, 400, { ok: false, error: '未知栏目类型' });
      const cleanName = safeFileName(filename, cfg.ext);
      const fullPath = path.join(cfg.dir, cleanName);
      if (cfg.ext === '.json') {
        await fs.writeFile(fullPath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
      } else {
        await fs.writeFile(fullPath, serializeMarkdownPost(data), 'utf-8');
      }
      sendJson(res, 200, { ok: true, filename: cleanName });
      return;
    }

    // 删除内容
    if (req.method === 'POST' && pathname === '/api/delete') {
      const { type, filename } = await readBody(req);
      const cfg = ALLOWED_TYPES[type];
      if (!cfg) return sendJson(res, 400, { ok: false, error: '未知栏目类型' });
      const cleanName = safeFileName(filename, cfg.ext);
      await fs.unlink(path.join(cfg.dir, cleanName));
      sendJson(res, 200, { ok: true });
      return;
    }

    // 首页与关于页配置
    if (req.method === 'GET' && pathname === '/api/site') {
      const data = JSON.parse(await fs.readFile(SITE_JSON, 'utf-8'));
      sendJson(res, 200, { ok: true, data });
      return;
    }
    if (req.method === 'POST' && pathname === '/api/site') {
      const { data } = await readBody(req);
      await fs.writeFile(SITE_JSON, JSON.stringify(data, null, 2) + '\n', 'utf-8');
      sendJson(res, 200, { ok: true });
      return;
    }

    // 本地构建校验（确保零报错）
    if (req.method === 'POST' && pathname === '/api/build') {
      const r = await runCmd('npm', ['run', 'build']);
      sendJson(res, 200, r);
      return;
    }

    // 一键校验并发布到 GitHub
    if (req.method === 'POST' && pathname === '/api/publish') {
      const { message } = await readBody(req);
      const buildRes = await runCmd('npm', ['run', 'build']);
      if (!buildRes.ok) {
        sendJson(res, 200, { ok: false, stage: 'build', output: buildRes.output });
        return;
      }
      const addRes = await runCmd('git', ['add', 'src/content', 'src/pages', '.pages.yml']);
      if (!addRes.ok) {
        sendJson(res, 200, { ok: false, stage: 'git add', output: addRes.output });
        return;
      }
      const stagedRes = await runCmd('git', ['diff', '--cached', '--name-only']);
      if (!stagedRes.output.trim()) {
        sendJson(res, 200, { ok: true, stage: 'noop', output: '当前没有新的内容改动，无需重复提交。' });
        return;
      }
      const commitMsg = (message || '').trim() || `update: 后台更新站点内容 (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`;
      const commitRes = await runCmd('git', ['commit', '-m', commitMsg]);
      if (!commitRes.ok) {
        sendJson(res, 200, { ok: false, stage: 'git commit', output: commitRes.output });
        return;
      }
      const pullRes = await runCmd('git', ['pull', '--rebase', '--autostash', 'origin', 'main']);
      if (!pullRes.ok) {
        sendJson(res, 200, {
          ok: false,
          stage: 'git pull --rebase',
          output: `远程 GitHub 有冲突变更，本地已提交但暂未推送。请先检查合并：\n${pullRes.output}`,
        });
        return;
      }
      const pushRes = await runCmd('git', ['push', 'origin', 'main']);
      sendJson(res, 200, {
        ok: pushRes.ok,
        stage: pushRes.ok ? 'done' : 'git push',
        output: [buildRes.output.split('\n').slice(-3).join('\n'), commitRes.output, pushRes.output].filter(Boolean).join('\n\n'),
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Not Found' });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message || String(err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  tideyzhang 可视化编辑后台已启动：`);
  console.log(`  👉 http://127.0.0.1:${PORT}\n`);
  console.log(`  提示：按 Ctrl+C 可停止后台服务。\n`);
});
