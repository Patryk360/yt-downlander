"use strict";

const urlForm = document.getElementById("urlForm");
const urlInput = document.getElementById("urlInput");
const checkButton = document.getElementById("checkButton");
const errorText = document.getElementById("errorText");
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
    if (!response.ok) throw new Error(data.error || "Coś poszło nie tak.");
    return data;
};

urlForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    infoCard.hidden = true;
    jobCard.hidden = true;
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
        infoCard.hidden = false;
    } catch (error) {
        showError(error.message);
    } finally {
        checkButton.disabled = false;
        checkButton.textContent = "Sprawdź";
    }
});

typeSelect.addEventListener("change", () => {
    qualityField.hidden = typeSelect.value === "audio";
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
