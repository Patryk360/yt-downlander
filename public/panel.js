"use strict";

const urlForm = document.getElementById("urlForm");
const urlInput = document.getElementById("urlInput");
const checkButton = document.getElementById("checkButton");
const errorText = document.getElementById("errorText");
const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const searchButton = document.getElementById("searchButton");
const searchError = document.getElementById("searchError");
const searchResults = document.getElementById("searchResults");
const infoCard = document.getElementById("infoCard");
const thumbnail = document.getElementById("thumbnail");
const videoTitle = document.getElementById("videoTitle");
const videoMeta = document.getElementById("videoMeta");
const typeSelect = document.getElementById("typeSelect");
const qualityField = document.getElementById("qualityField");
const qualitySelect = document.getElementById("qualitySelect");
const downloadButton = document.getElementById("downloadButton");
const jobCard = document.getElementById("jobCard");
const jobTitle = document.getElementById("jobTitle");
const jobStatus = document.getElementById("jobStatus");
const progressBar = document.getElementById("progressBar");
const fileLink = document.getElementById("fileLink");
const jobError = document.getElementById("jobError");
const accessForm = document.getElementById("accessForm");
const accessInput = document.getElementById("accessInput");
const accessButton = document.getElementById("accessButton");
const accessError = document.getElementById("accessError");
const playlistCard = document.getElementById("playlistCard");
const playlistTitle = document.getElementById("playlistTitle");
const playlistMeta = document.getElementById("playlistMeta");
const playlistItems = document.getElementById("playlistItems");
const playlistTypeSelect = document.getElementById("playlistTypeSelect");
const playlistQualityField = document.getElementById("playlistQualityField");
const playlistQualitySelect = document.getElementById("playlistQualitySelect");
const playlistDownloadButton = document.getElementById("playlistDownloadButton");
const playlistError = document.getElementById("playlistError");
const jobsCard = document.getElementById("jobsCard");
const jobsList = document.getElementById("jobsList");

let jobsTimer = null;

const statusLabels = {
    queued: "W kolejce",
    downloading: "Pobieranie",
    processing: "Przetwarzanie",
    done: "Gotowe",
    error: "Błąd"
};

let pollTimer = null;

const formatDuration = (seconds) => {
    const total = Math.max(0, Math.round(seconds || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = total % 60;
    const padded = (value) => String(value).padStart(2, "0");
    return hours > 0 ? `${hours}:${padded(minutes)}:${padded(rest)}` : `${minutes}:${padded(rest)}`;
};

const showError = (message) => {
    errorText.textContent = message;
    errorText.hidden = !message;
};

const postJson = async (path, body) => {
    const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && data.accessRequired) {
        accessForm.hidden = false;
        accessInput.focus();
        throw new Error("Ta strona wymaga kodu dostępu.");
    }
    if (!response.ok) throw new Error(data.error || "Coś poszło nie tak.");
    return data;
};

const checkAccess = async () => {
    try {
        const response = await fetch("/api/ytdownloader/access");
        const data = await response.json();
        if (data.required && !data.authorized) {
            accessForm.hidden = false;
        } else {
            accessForm.hidden = true;
            refreshJobs();
        }
    } catch {
    }
};

accessForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    accessError.hidden = true;
    accessButton.disabled = true;
    try {
        const response = await fetch("/api/ytdownloader/auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: accessInput.value })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Błędny kod dostępu.");
        accessInput.value = "";
        accessForm.hidden = true;
        refreshJobs();
    } catch (error) {
        accessError.textContent = error.message;
        accessError.hidden = false;
    } finally {
        accessButton.disabled = false;
    }
});

const renderJobs = (list) => {
    jobsList.innerHTML = "";
    jobsCard.hidden = list.length === 0;
    let anyActive = false;
    list.forEach((job) => {
        if (job.status === "queued" || job.status === "downloading" || job.status === "processing") anyActive = true;
        const item = document.createElement("div");
        item.className = "jobItem";
        const title = document.createElement("span");
        title.className = "jobItemTitle";
        title.textContent = job.title || "Zadanie";
        const meta = document.createElement("span");
        meta.className = "muted";
        meta.textContent = `${job.type === "audio" ? "MP3" : "MP4"} • ${statusLabels[job.status] || job.status} • ${job.progress}%`;
        item.appendChild(title);
        item.appendChild(document.createElement("br"));
        item.appendChild(meta);
        if (job.status === "done") {
            const link = document.createElement("a");
            link.className = "button jobDownload";
            link.href = `/api/ytdownloader/${job.id}/download`;
            link.textContent = "Pobierz plik";
            item.appendChild(document.createElement("br"));
            item.appendChild(link);
        }
        if (job.status === "error" && job.error) {
            const errorLine = document.createElement("span");
            errorLine.className = "error";
            errorLine.textContent = job.error;
            item.appendChild(document.createElement("br"));
            item.appendChild(errorLine);
        }
        jobsList.appendChild(item);
    });
    clearTimeout(jobsTimer);
    if (anyActive) jobsTimer = setTimeout(refreshJobs, 3000);
};

const refreshJobs = async () => {
    try {
        const response = await fetch("/api/ytdownloader/jobs");
        if (!response.ok) return;
        const data = await response.json();
        renderJobs(data.jobs || []);
    } catch {
    }
};

const syncQualityVisibility = () => {
    qualityField.hidden = typeSelect.value === "audio";
};

const isPlaylistUrl = (value) => {
    try {
        const parsed = new URL(value);
        return parsed.searchParams.has("list") && (parsed.pathname === "/playlist" || !parsed.searchParams.get("v"));
    } catch {
        return false;
    }
};

let playlistEntries = [];

const loadPlaylist = async () => {
    playlistError.hidden = true;
    playlistCard.hidden = true;
    checkButton.disabled = true;
    checkButton.textContent = "Sprawdzanie...";
    try {
        const data = await postJson("/api/ytdownloader/playlist", { url: urlInput.value.trim() });
        playlistEntries = data.entries || [];
        playlistTitle.textContent = data.title;
        playlistMeta.textContent = `Filmów na liście: ${playlistEntries.length} (maks. 50)`;
        playlistItems.innerHTML = "";
        playlistEntries.forEach((entry, index) => {
            const label = document.createElement("label");
            label.className = "playlistItem";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = true;
            checkbox.dataset.index = String(index);
            const text = document.createElement("span");
            text.textContent = `${entry.title} • ${formatDuration(entry.duration)}`;
            label.appendChild(checkbox);
            label.appendChild(text);
            playlistItems.appendChild(label);
        });
        playlistCard.hidden = false;
        playlistCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
        showError(error.message);
    } finally {
        checkButton.disabled = false;
        checkButton.textContent = "Sprawdź";
    }
};

playlistTypeSelect.addEventListener("change", () => {
    playlistQualityField.hidden = playlistTypeSelect.value === "audio";
});

playlistDownloadButton.addEventListener("click", async () => {
    const selected = [...playlistItems.querySelectorAll("input[type=checkbox]:checked")].map((box) => playlistEntries[Number(box.dataset.index)]).filter(Boolean);
    if (!selected.length) {
        playlistError.textContent = "Zaznacz przynajmniej jeden film.";
        playlistError.hidden = false;
        return;
    }
    playlistError.hidden = true;
    playlistDownloadButton.disabled = true;
    playlistDownloadButton.textContent = "Dodawanie...";
    let added = 0;
    try {
        for (const entry of selected) {
            await postJson("/api/ytdownloader", {
                url: entry.url,
                type: playlistTypeSelect.value,
                quality: playlistTypeSelect.value === "audio" ? "best" : playlistQualitySelect.value
            });
            added += 1;
        }
        playlistDownloadButton.textContent = `Dodano ${added} zadań`;
        refreshJobs();
        jobsCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
        playlistError.textContent = added ? `Dodano ${added} zadań, potem błąd: ${error.message}` : error.message;
        playlistError.hidden = false;
        refreshJobs();
    } finally {
        setTimeout(() => {
            playlistDownloadButton.disabled = false;
            playlistDownloadButton.textContent = "Pobierz zaznaczone";
        }, 1500);
    }
});

const checkUrl = async () => {
    showError("");
    infoCard.hidden = true;
    jobCard.hidden = true;
    playlistCard.hidden = true;
    if (isPlaylistUrl(urlInput.value.trim())) {
        await loadPlaylist();
        return;
    }
    checkButton.disabled = true;
    checkButton.textContent = "Sprawdzanie...";
    try {
        const info = await postJson("/api/ytdownloader/info", { url: urlInput.value.trim() });
        thumbnail.src = info.thumbnail || "";
        thumbnail.hidden = !info.thumbnail;
        videoTitle.textContent = info.title;
        videoMeta.textContent = [info.uploader, formatDuration(info.duration)].filter(Boolean).join(" • ");
        qualitySelect.innerHTML = "";
        const bestOption = document.createElement("option");
        bestOption.value = "best";
        bestOption.textContent = "Najlepsza";
        qualitySelect.appendChild(bestOption);
        (info.qualities || []).forEach((height) => {
            const option = document.createElement("option");
            option.value = String(height);
            option.textContent = `${height}p`;
            qualitySelect.appendChild(option);
        });
        syncQualityVisibility();
        infoCard.hidden = false;
        infoCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
        showError(error.message);
    } finally {
        checkButton.disabled = false;
        checkButton.textContent = "Sprawdź";
    }
};

urlForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await checkUrl();
});

typeSelect.addEventListener("change", syncQualityVisibility);

searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    searchError.hidden = true;
    searchResults.innerHTML = "";
    searchButton.disabled = true;
    searchButton.textContent = "Szukanie...";
    try {
        const data = await postJson("/api/ytdownloader/search", { query: searchInput.value.trim() });
        if (!data.results.length) {
            searchError.textContent = "Nic nie znaleziono.";
            searchError.hidden = false;
        }
        data.results.forEach((result) => {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "result";
            const image = document.createElement("img");
            image.src = result.thumbnail;
            image.alt = "";
            const texts = document.createElement("span");
            const title = document.createElement("span");
            title.className = "resultTitle";
            title.textContent = result.title;
            const meta = document.createElement("span");
            meta.className = "muted";
            meta.textContent = [result.uploader, formatDuration(result.duration)].filter(Boolean).join(" • ");
            texts.appendChild(title);
            texts.appendChild(document.createElement("br"));
            texts.appendChild(meta);
            item.appendChild(image);
            item.appendChild(texts);
            item.addEventListener("click", async () => {
                urlInput.value = result.url;
                await checkUrl();
            });
            searchResults.appendChild(item);
        });
    } catch (error) {
        searchError.textContent = error.message;
        searchError.hidden = false;
    } finally {
        searchButton.disabled = false;
        searchButton.textContent = "Szukaj";
    }
});

const pollJob = async (id) => {
    try {
        const response = await fetch(`/api/ytdownloader/${id}`);
        const job = await response.json();
        if (!response.ok) throw new Error(job.error || "Coś poszło nie tak.");
        jobStatus.textContent = `${statusLabels[job.status] || job.status} • ${job.progress}%`;
        progressBar.style.width = `${job.progress}%`;
        if (job.status === "done") {
            clearInterval(pollTimer);
            fileLink.href = `/api/ytdownloader/${id}/download`;
            fileLink.hidden = false;
            downloadButton.disabled = false;
            downloadButton.textContent = "Pobierz";
        } else if (job.status === "error") {
            clearInterval(pollTimer);
            jobError.textContent = job.error || "Pobieranie nie powiodło się.";
            jobError.hidden = false;
            downloadButton.disabled = false;
            downloadButton.textContent = "Pobierz";
        }
    } catch (error) {
        clearInterval(pollTimer);
        jobError.textContent = error.message;
        jobError.hidden = false;
        downloadButton.disabled = false;
        downloadButton.textContent = "Pobierz";
    }
};

downloadButton.addEventListener("click", async () => {
    downloadButton.disabled = true;
    downloadButton.textContent = "Startowanie...";
    jobError.hidden = true;
    fileLink.hidden = true;
    progressBar.style.width = "0%";
    try {
        const job = await postJson("/api/ytdownloader", {
            url: urlInput.value.trim(),
            type: typeSelect.value,
            quality: qualitySelect.value
        });
        jobTitle.textContent = job.title;
        jobStatus.textContent = `${statusLabels[job.status] || job.status} • 0%`;
        jobCard.hidden = false;
        jobCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
        refreshJobs();
        clearInterval(pollTimer);
        pollTimer = setInterval(() => pollJob(job.id), 1000);
        pollJob(job.id);
    } catch (error) {
        jobTitle.textContent = "";
        jobStatus.textContent = "";
        jobCard.hidden = false;
        jobError.textContent = error.message;
        jobError.hidden = false;
        downloadButton.disabled = false;
        downloadButton.textContent = "Pobierz";
    }
});

checkAccess();
