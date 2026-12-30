"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const express = require("express");
const ffmpegPath = require("ffmpeg-static");

const app = express();
const port = process.env.PORT || 3000;
const downloadsDir = path.join(__dirname, "downloads");
const ytDlpCandidates = process.env.YTDLP_PATH
    ? [{ command: process.env.YTDLP_PATH, args: [] }]
    : [
        { command: "yt-dlp", args: [] },
        { command: "python", args: ["-m", "yt_dlp"] },
        { command: "python3", args: ["-m", "yt_dlp"] },
        { command: "py", args: ["-m", "yt_dlp"] }
    ];
let ytDlpRuntimePromise = null;
const cookiesPath = process.env.YTDLP_COOKIES_PATH || path.join(__dirname, "cookies.txt");
const accessCode = process.env.ACCESS_CODE || "";
const cookiesArgs = () => (fs.existsSync(cookiesPath) ? ["--cookies", cookiesPath] : []);
const maxDurationSeconds = parseInt(process.env.MAX_DURATION_SECONDS || "7200", 10);
const jobTtlMs = 30 * 60 * 1000;
const maxActiveJobs = 2;
const allowedHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"]);

const jobs = new Map();
let activeJobs = 0;

fs.mkdirSync(downloadsDir, { recursive: true });

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const parseCookies = (req) => {
    const cookies = {};
    String(req.headers.cookie || "").split(";").forEach((part) => {
        const index = part.indexOf("=");
        if (index > 0) cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    });
    return cookies;
};

const isAuthorized = (req) => {
    if (!accessCode) return true;
    if (req.headers["x-access-code"] === accessCode) return true;
    return parseCookies(req).ytd_access === accessCode;
};

app.use("/api/ytdownloader", (req, res, next) => {
    if (req.path === "/health" || req.path === "/auth" || req.path === "/access") return next();
    if (!isAuthorized(req)) return res.status(401).json({ error: "Podaj kod dostępu.", accessRequired: true });
    next();
});

const sanitizeFileName = (name) => {
    const cleaned = String(name || "video").replace(/[<>:"/\\|?*]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
    return cleaned || "video";
};

const isValidYoutubeUrl = (value) => {
    try {
        const parsed = new URL(value);
        return (parsed.protocol === "https:" || parsed.protocol === "http:") && allowedHosts.has(parsed.hostname);
    } catch {
        return false;
    }
};

const probeCandidate = (candidate) => new Promise((resolve) => {
    const processHandle = spawn(candidate.command, [...candidate.args, "--version"]);
    let stdout = "";
    processHandle.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    processHandle.on("error", () => resolve(null));
    processHandle.on("close", (code) => {
        resolve(code === 0 ? { runtime: candidate, version: stdout.trim() } : null);
    });
});

const resolveYtDlp = () => {
    if (!ytDlpRuntimePromise) {
        ytDlpRuntimePromise = (async () => {
            for (const candidate of ytDlpCandidates) {
                const found = await probeCandidate(candidate);
                if (found) return found;
            }
            const error = new Error("yt-dlp not found");
            error.code = "ENOENT";
            throw error;
        })();
    }
    return ytDlpRuntimePromise;
};

const runYtDlp = async (args) => {
    const { runtime } = await resolveYtDlp();
    return new Promise((resolve, reject) => {
        const processHandle = spawn(runtime.command, [...runtime.args, ...args]);
        let stdout = "";
        let stderr = "";
        processHandle.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
        processHandle.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
        processHandle.on("error", reject);
        processHandle.on("close", (code) => {
            if (code === 0) resolve(stdout);
            else reject(new Error(stderr.trim().split("\n").pop() || "yt-dlp error"));
        });
    });
};

const errorDetail = (error) => String((error && error.message) || "").replace(/^ERROR:\s*/, "").trim().slice(0, 200);

const describeError = (error) => {
    if (error && error.code === "ENOENT") return "Brak yt-dlp. Zainstaluj yt-dlp, np. poleceniem pip install yt-dlp, a potem uruchom aplikację ponownie.";
    const detail = errorDetail(error);
    return detail ? `Nie udało się pobrać informacji o filmie: ${detail}` : "Nie udało się pobrać informacji o filmie.";
};

const fetchInfo = async (url) => {
    const raw = await runYtDlp(["--no-playlist", "--no-warnings", ...cookiesArgs(), "-J", url]);
    const info = JSON.parse(raw);
    const heights = [...new Set((info.formats || []).filter((format) => format.vcodec && format.vcodec !== "none" && format.height).map((format) => format.height))].sort((a, b) => b - a);
    const thumbnails = info.thumbnails || [];
    return {
        title: info.title || "video",
        duration: info.duration || 0,
        uploader: info.uploader || "",
        thumbnail: thumbnails.length ? thumbnails[thumbnails.length - 1].url : (info.thumbnail || ""),
        qualities: heights
    };
};

const publicJob = (job) => ({
    id: job.id,
    createdAt: job.createdAt,
    status: job.status,
    progress: Math.round(job.progress * 10) / 10,
    title: job.title,
    type: job.type,
    quality: job.quality,
    fileName: job.fileName || null,
    error: job.error || null
});

const startNextJobs = () => {
    for (const job of jobs.values()) {
        if (activeJobs >= maxActiveJobs) return;
        if (job.status === "queued") runJob(job);
    }
};

const runJob = async (job) => {
    activeJobs += 1;
    job.status = "downloading";
    const jobDir = path.join(downloadsDir, job.id);
    fs.mkdirSync(jobDir, { recursive: true });
    const args = ["--no-playlist", "--no-warnings", ...cookiesArgs(), "--newline", "--ffmpeg-location", path.dirname(ffmpegPath), "-o", path.join(jobDir, "file.%(ext)s")];
    if (job.type === "audio") {
        args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
    } else if (job.quality === "best") {
        args.push("-f", "bv*+ba/b", "--merge-output-format", "mp4");
    } else {
        const height = parseInt(job.quality, 10);
        args.push("-f", `bv*[height<=${height}]+ba/b[height<=${height}]/b`, "--merge-output-format", "mp4");
    }
    args.push(job.url);
    let runtime;
    try {
        ({ runtime } = await resolveYtDlp());
    } catch (error) {
        job.status = "error";
        job.error = describeError(error);
        activeJobs -= 1;
        startNextJobs();
        return;
    }
    const processHandle = spawn(runtime.command, [...runtime.args, ...args]);
    job.processHandle = processHandle;
    const handleLine = (line) => {
        const percentMatch = line.match(/(\d+(?:\.\d+)?)%/);
        if (percentMatch) job.progress = parseFloat(percentMatch[1]);
        if (line.includes("[ExtractAudio]") || line.includes("[Merger]") || line.includes("[VideoConvertor]")) job.status = "processing";
    };
    let buffer = "";
    processHandle.stdout.on("data", (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop();
        lines.forEach(handleLine);
    });
    let stderrTail = "";
    processHandle.stderr.on("data", (chunk) => { stderrTail = (stderrTail + chunk.toString()).slice(-2000); });
    processHandle.on("error", (error) => {
        job.status = "error";
        job.error = describeError(error);
        activeJobs -= 1;
        startNextJobs();
    });
    processHandle.on("close", (code) => {
        activeJobs -= 1;
        if (job.status === "error") return;
        if (code === 0) {
            const files = fs.readdirSync(jobDir).filter((name) => name.startsWith("file."));
            if (files.length) {
                const extension = path.extname(files[0]);
                job.fileName = `${sanitizeFileName(job.title)}${extension}`;
                job.filePath = path.join(jobDir, files[0]);
                job.progress = 100;
                job.status = "done";
            } else {
                job.status = "error";
                job.error = "Nie znaleziono pobranego pliku.";
            }
        } else {
            job.status = "error";
            job.error = stderrTail.trim().split("\n").filter(Boolean).pop() || "Pobieranie nie powiodło się.";
        }
        startNextJobs();
    });
};

app.get("/api/ytdownloader/access", (req, res) => {
    res.json({ required: Boolean(accessCode), authorized: isAuthorized(req) });
});

app.post("/api/ytdownloader/auth", (req, res) => {
    if (!accessCode) return res.json({ ok: true, required: false });
    const code = String((req.body || {}).code || "");
    if (code !== accessCode) return res.status(401).json({ error: "Błędny kod dostępu." });
    res.setHeader("Set-Cookie", `ytd_access=${encodeURIComponent(accessCode)}; Path=/; Max-Age=${30 * 24 * 3600}; HttpOnly; SameSite=Lax`);
    res.json({ ok: true, required: true });
});

app.post("/api/ytdownloader/info", async (req, res) => {
    const url = String((req.body || {}).url || "").trim();
    if (!isValidYoutubeUrl(url)) return res.status(400).json({ error: "Podaj poprawny link z YouTube." });
    try {
        const info = await fetchInfo(url);
        res.json(info);
    } catch (error) {
        res.status(502).json({ error: describeError(error) });
    }
});

app.post("/api/ytdownloader/search", async (req, res) => {
    const query = String((req.body && req.body.query) || "").trim().slice(0, 100);
    if (!query) return res.status(400).json({ error: "Podaj, czego szukasz." });
    try {
        const raw = await runYtDlp(["--no-playlist", "--no-warnings", ...cookiesArgs(), "--flat-playlist", "-J", `ytsearch10:${query}`]);
        const data = JSON.parse(raw);
        const results = (data.entries || []).filter((entry) => entry && entry.id).slice(0, 10).map((entry) => ({
            id: entry.id,
            title: entry.title || "video",
            duration: entry.duration || 0,
            uploader: entry.uploader || entry.channel || "",
            url: `https://www.youtube.com/watch?v=${entry.id}`,
            thumbnail: `https://i.ytimg.com/vi/${entry.id}/mqdefault.jpg`
        }));
        res.json({ results });
    } catch (error) {
        if (error && error.code === "ENOENT") return res.status(502).json({ error: describeError(error) });
        const detail = errorDetail(error);
        res.status(502).json({ error: detail ? `Nie udało się wyszukać: ${detail}` : "Nie udało się wyszukać." });
    }
});

app.post("/api/ytdownloader/playlist", async (req, res) => {
    const url = String((req.body || {}).url || "").trim();
    if (!isValidYoutubeUrl(url)) return res.status(400).json({ error: "Podaj poprawny link z YouTube." });
    try {
        const raw = await runYtDlp(["--no-warnings", ...cookiesArgs(), "--flat-playlist", "--playlist-end", "50", "-J", url]);
        const data = JSON.parse(raw);
        if (!Array.isArray(data.entries)) return res.status(400).json({ error: "Ten link nie prowadzi do playlisty." });
        const entries = data.entries.filter((entry) => entry && entry.id).map((entry) => ({
            id: entry.id,
            title: entry.title || "video",
            duration: entry.duration || 0,
            url: `https://www.youtube.com/watch?v=${entry.id}`
        }));
        res.json({ title: data.title || "Playlista", entries });
    } catch (error) {
        if (error && error.code === "ENOENT") return res.status(502).json({ error: describeError(error) });
        const detail = errorDetail(error);
        res.status(502).json({ error: detail ? `Nie udało się pobrać playlisty: ${detail}` : "Nie udało się pobrać playlisty." });
    }
});

app.get("/api/ytdownloader/health", async (req, res) => {
    try {
        const { runtime, version } = await resolveYtDlp();
        res.json({ ok: true, ytDlp: version, command: [runtime.command, ...runtime.args].join(" "), cookies: fs.existsSync(cookiesPath) });
    } catch (error) {
        res.status(503).json({ ok: false, error: describeError(error) });
    }
});

app.post("/api/ytdownloader", async (req, res) => {
    const body = req.body || {};
    const url = String(body.url || "").trim();
    const type = body.type === "audio" ? "audio" : "video";
    const quality = type === "audio" ? "best" : String(body.quality || "best");
    if (!isValidYoutubeUrl(url)) return res.status(400).json({ error: "Podaj poprawny link z YouTube." });
    if (quality !== "best" && !/^\d{3,4}$/.test(quality)) return res.status(400).json({ error: "Nieprawidłowa jakość." });
    try {
        const info = await fetchInfo(url);
        if (info.duration > maxDurationSeconds) return res.status(400).json({ error: "Film jest za długi. Limit to 2 godziny." });
        const job = {
            id: crypto.randomUUID(),
            url,
            type,
            quality,
            title: info.title,
            status: "queued",
            progress: 0,
            createdAt: Date.now()
        };
        jobs.set(job.id, job);
        startNextJobs();
        res.status(201).json(publicJob(job));
    } catch (error) {
        res.status(502).json({ error: describeError(error) });
    }
});

app.get("/api/ytdownloader/jobs", (req, res) => {
    const list = [...jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20).map(publicJob);
    res.json({ jobs: list });
});

app.get("/api/ytdownloader/:id", (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: "Nie znaleziono zadania." });
    res.json(publicJob(job));
});

app.get("/api/ytdownloader/:id/download", (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: "Nie znaleziono zadania." });
    if (job.status !== "done" || !job.filePath) return res.status(409).json({ error: "Plik nie jest jeszcze gotowy." });
    res.download(job.filePath, job.fileName);
});

app.get(["/", "/ytdownloader"], (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

setInterval(() => {
    const now = Date.now();
    for (const job of jobs.values()) {
        if (now - job.createdAt > jobTtlMs) {
            if (job.processHandle) job.processHandle.kill();
            fs.rm(path.join(downloadsDir, job.id), { recursive: true, force: true }, () => {});
            jobs.delete(job.id);
        }
    }
}, 5 * 60 * 1000).unref();

app.listen(port, async () => {
    console.log(`yt-downlander listening on port ${port}`);
    try {
        const { runtime, version } = await resolveYtDlp();
        console.log(`yt-dlp ${version} (${[runtime.command, ...runtime.args].join(" ")})`);
        if (fs.existsSync(cookiesPath)) console.log(`cookies: ${cookiesPath}`);
    } catch (error) {
        console.error(describeError(error));
    }
});
