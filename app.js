
"use strict";

/**
 * VORAX — Application principale
 * Interface, conversations, voix, animation et installation PWA.
 */

class VoraxApp {
  constructor() {
    this.ai = new window.VoraxAIService();

    this.historyKey = "vorax_conversation_v1";
    this.settingsKey = "vorax_settings_v1";

    this.isSpeaking = false;
    this.isListening = false;
    this.isMuted = false;
    this.recognition = null;
    this.currentUtterance = null;
    this.animationFrame = null;
    this.lastFrame = 0;

    this.settings = {
      mode: "demo",
      provider: "openai",
      serverUrl: "",
      voice: "",
      pitch: 0.85,
      rate: 0.95,
      autoSpeak: true
    };

    this.el = {
      status: document.getElementById("statusBadge"),
      messages: document.getElementById("chatMessages"),
      form: document.getElementById("promptForm"),
      input: document.getElementById("promptInput"),
      send: document.getElementById("sendBtn"),
      canvas: document.getElementById("brainCanvas"),

      install: document.getElementById("installBtn"),
      clear: document.getElementById("clearBtn"),
      settings: document.getElementById("settingsBtn"),
      mute: document.getElementById("muteBtn"),

      settingsModal: document.getElementById("settingsModal"),
      closeSettings: document.getElementById("closeSettingsBtn"),
      saveSettings: document.getElementById("saveSettingsBtn"),

      aiMode: document.getElementById("aiMode"),
      aiProvider: document.getElementById("aiProvider"),
      serverUrl: document.getElementById("serverUrl"),
      voice: document.getElementById("voiceSelect"),
      pitch: document.getElementById("voicePitch"),
      rate: document.getElementById("voiceRate"),
      autoSpeak: document.getElementById("autoSpeak"),

      iosModal: document.getElementById("iosModal"),
      closeIos: document.getElementById("closeIosModal"),
      toast: document.getElementById("toastContainer")
    };

    this.deferredInstallPrompt = null;
    this.loadSettings();
    this.init();
  }

  init() {
    this.bindEvents();
    this.restoreHistory();
    this.updateStatus("SYSTÈME OPÉRATIONNEL");
    this.initSpeechRecognition();
    this.populateVoices();
    this.initCanvas();
    this.registerServiceWorker();
    this.checkInstallPrompt();

    if ("speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = () => {
        this.populateVoices();
      };
    }
  }

  bindEvents() {
    this.el.form?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.handleSend();
    });

    this.el.clear?.addEventListener("click", () => {
      this.clearConversation();
    });

    this.el.settings?.addEventListener("click", () => {
      this.openSettings();
    });

    this.el.closeSettings?.addEventListener("click", () => {
      this.closeSettings();
    });

    this.el.saveSettings?.addEventListener("click", () => {
      this.saveSettings();
    });

    this.el.closeIos?.addEventListener("click", () => {
      this.hideModal(this.el.iosModal);
    });

    this.el.install?.addEventListener("click", () => {
      this.installApp();
    });

    this.el.mute?.addEventListener("click", () => {
      this.toggleMute();
    });

    document.querySelectorAll("[data-prompt]").forEach((button) => {
      button.addEventListener("click", () => {
        const prompt = button.dataset.prompt || button.textContent.trim();
        this.el.input.value = prompt;
        this.handleSend();
      });
    });

    document.querySelectorAll("[data-close-modal]").forEach((button) => {
      button.addEventListener("click", () => {
        this.hideModal(button.closest(".modal"));
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        this.closeSettings();
        this.hideModal(this.el.iosModal);
      }
    });

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      this.deferredInstallPrompt = event;
      if (this.el.install) this.el.install.hidden = false;
    });

    window.addEventListener("appinstalled", () => {
      this.deferredInstallPrompt = null;
      this.showToast("VORAX a été installé.");
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.stopCanvas();
      } else {
        this.startCanvas();
      }
    });
  }

  async handleSend() {
    const message = this.el.input?.value.trim();

    if (!message) return;

    this.el.input.value = "";
    this.addMessage("user", message);
    this.setBusy(true);

    try {
      const answer = await this.ai.sendMessage(message);
      this.addMessage("assistant", answer);

      if (this.settings.autoSpeak && !this.isMuted) {
        this.speak(answer);
      }
    } catch (error) {
      console.error(error);
      this.addMessage(
        "assistant",
        "Une erreur est survenue. Réessaie dans un instant."
      );
    } finally {
      this.setBusy(false);
      this.el.input?.focus();
    }
  }

  setBusy(busy) {
    if (this.el.send) {
      this.el.send.disabled = busy;
    }

    if (this.el.input) {
      this.el.input.disabled = busy;
    }

    this.updateStatus(busy ? "TRAITEMENT EN COURS..." : "SYSTÈME OPÉRATIONNEL");
  }

  addMessage(role, content, save = true) {
    if (!this.el.messages) return;

    const message = document.createElement("div");
    message.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;

    const label = document.createElement("div");
    label.className = "message-label";
    label.textContent = role === "user" ? "VOUS" : "VORAX";

    const body = document.createElement("div");
    body.className = "message-content";
    body.textContent = String(content);

    message.append(label, body);
    this.el.messages.appendChild(message);

    this.el.messages.scrollTop = this.el.messages.scrollHeight;

    if (save) {
      this.saveHistory(role, content);
    }
  }

  saveHistory(role, content) {
    try {
      const history = this.getHistory();

      history.push({
        role,
        content: String(content),
        time: Date.now()
      });

      localStorage.setItem(
        this.historyKey,
        JSON.stringify(history.slice(-100))
      );
    } catch (error) {
      console.warn("Historique non sauvegardé :", error);
    }
  }

  getHistory() {
    try {
      const saved = localStorage.getItem(this.historyKey);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  restoreHistory() {
    const history = this.getHistory();

    if (history.length === 0) {
      this.addMessage(
        "assistant",
        "Bonjour. VORAX est opérationnel. Je suis prêt à recevoir tes commandes."
      );
      return;
    }

    history.forEach((item) => {
      if (
        item &&
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string"
      ) {
        this.addMessage(item.role, item.content, false);
      }
    });
  }

  clearConversation() {
    const confirmed = window.confirm(
      "Veux-tu vraiment effacer toute la conversation ?"
    );

    if (!confirmed) return;

    try {
      localStorage.removeItem(this.historyKey);
    } catch (error) {
      console.warn(error);
    }

    this.ai.clearMemory();

    if (this.el.messages) {
      this.el.messages.replaceChildren();
    }

    this.addMessage(
      "assistant",
      "Historique effacé. VORAX est prêt pour une nouvelle conversation."
    );

    this.showToast("Conversation effacée.");
  }

  updateStatus(message) {
    if (this.el.status) {
      this.el.status.textContent = message;
    }
  }

  showToast(message) {
    if (!this.el.toast) return;

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;

    this.el.toast.appendChild(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  loadSettings() {
    try {
      const saved = JSON.parse(
        localStorage.getItem(this.settingsKey) || "{}"
      );

      this.settings = {
        ...this.settings,
        ...saved
      };
    } catch (error) {
      console.warn("Paramètres par défaut utilisés.", error);
    }

    this.ai.updateConfig({
      mode: this.settings.mode,
      provider: this.settings.provider,
      serverUrl: this.settings.serverUrl
    });
  }

  openSettings() {
    if (!this.el.settingsModal) return;

    if (this.el.aiMode) this.el.aiMode.value = this.settings.mode;
    if (this.el.aiProvider) this.el.aiProvider.value = this.settings.provider;
    if (this.el.serverUrl) this.el.serverUrl.value = this.settings.serverUrl;
    if (this.el.pitch) this.el.pitch.value = this.settings.pitch;
    if (this.el.rate) this.el.rate.value = this.settings.rate;
    if (this.el.autoSpeak) this.el.autoSpeak.checked = this.settings.autoSpeak;

    this.populateVoices();

    if (this.el.voice) {
      this.el.voice.value = this.settings.voice;
    }

    this.showModal(this.el.settingsModal);
  }

  closeSettings() {
    this.hideModal(this.el.settingsModal);
  }

  saveSettings() {
    this.settings.mode = this.el.aiMode?.value || "demo";
    this.settings.provider = this.el.aiProvider?.value || "openai";
    this.settings.serverUrl = this.el.serverUrl?.value.trim() || "";
    this.settings.voice = this.el.voice?.value || "";
    this.settings.pitch = this.readNumber(this.el.pitch, 0.85);
    this.settings.rate = this.readNumber(this.el.rate, 0.95);
    this.settings.autoSpeak = this.el.autoSpeak
      ? this.el.autoSpeak.checked
      : true;

    if (
      this.settings.mode === "server" &&
      !this.settings.serverUrl
    ) {
      this.showToast("Ajoute d'abord l'adresse de ton serveur.");
      return;
    }

    this.ai.updateConfig({
      mode: this.settings.mode,
      provider: this.settings.provider,
      serverUrl: this.settings.serverUrl
    });

    try {
      localStorage.setItem(
        this.settingsKey,
        JSON.stringify(this.settings)
      );
    } catch (error) {
      console.warn("Paramètres non sauvegardés :", error);
    }

    this.closeSettings();
    this.showToast("Paramètres enregistrés.");
  }

  readNumber(element, fallback) {
    const value = Number(element?.value);
    return Number.isFinite(value) ? value : fallback;
  }

  showModal(modal) {
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("active");
  }

  hideModal(modal) {
    if (!modal) return;
    modal.classList.remove("active");
    modal.hidden = true;
  }

  populateVoices() {
    if (!this.el.voice || !("speechSynthesis" in window)) return;

    const voices = window.speechSynthesis.getVoices();
    const previous = this.el.voice.value;

    this.el.voice.replaceChildren();

    const automatic = document.createElement("option");
    automatic.value = "";
    automatic.textContent = "Voix par défaut";
    this.el.voice.appendChild(automatic);

    voices
      .filter((voice) => voice.lang.toLowerCase().startsWith("fr"))
      .forEach((voice) => {
        const option = document.createElement("option");
        option.value = voice.name;
        option.textContent = `${voice.name} (${voice.lang})`;
        this.el.voice.appendChild(option);
      });

    if (previous) {
      this.el.voice.value = previous;
    }
  }

  speak(text) {
    if (
      this.isMuted ||
      !("speechSynthesis" in window) ||
      !text
    ) {
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(String(text));
    utterance.lang = "fr-FR";
    utterance.pitch = Math.min(2, Math.max(0, this.settings.pitch));
    utterance.rate = Math.min(2, Math.max(0.5, this.settings.rate));

    const voices = window.speechSynthesis.getVoices();

    if (this.settings.voice) {
      const selected = voices.find(
        (voice) => voice.name === this.settings.voice
      );

      if (selected) utterance.voice = selected;
    } else {
      const frenchVoice = voices.find(
        (voice) => voice.lang.toLowerCase().startsWith("fr")
      );

      if (frenchVoice) utterance.voice = frenchVoice;
    }

    utterance.onstart = () => {
      this.isSpeaking = true;
      this.updateStatus("VORAX PARLE");
    };

    utterance.onend = () => {
      this.isSpeaking = false;
      this.updateStatus("SYSTÈME OPÉRATIONNEL");
    };

    utterance.onerror = () => {
      this.isSpeaking = false;
      this.updateStatus("SYSTÈME OPÉRATIONNEL");
    };

    this.currentUtterance = utterance;
    window.speechSynthesis.speak(utterance);
  }

  toggleMute() {
    this.isMuted = !this.isMuted;

    if (this.isMuted && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      this.isSpeaking = false;
    }

    if (this.el.mute) {
      this.el.mute.textContent = this.isMuted ? "Activer la voix" : "Couper la voix";
      this.el.mute.setAttribute("aria-pressed", String(this.isMuted));
    }

    this.showToast(
      this.isMuted ? "Voix désactivée." : "Voix activée."
    );
  }

  initSpeechRecognition() {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) return;

    this.recognition = new SpeechRecognition();
    this.recognition.lang = "fr-FR";
    this.recognition.continuous = false;
    this.recognition.interimResults = false;

    this.recognition.onstart = () => {
      this.isListening = true;
      this.updateStatus("JE T'ÉCOUTE...");
    };

    this.recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;

      if (transcript && this.el.input) {
        this.el.input.value = transcript;
        this.handleSend();
      }
    };

    this.recognition.onerror = () => {
      this.isListening = false;
      this.updateStatus("SYSTÈME OPÉRATIONNEL");
      this.showToast("La reconnaissance vocale n'a pas fonctionné.");
    };

    this.recognition.onend = () => {
      this.isListening = false;
      this.updateStatus("SYSTÈME OPÉRATIONNEL");
    };

    const micButton = document.getElementById("micBtn");

    micButton?.addEventListener("click", () => {
      this.startListening();
    });
  }

  startListening() {
    if (!this.recognition) {
      this.showToast("La reconnaissance vocale n'est pas disponible sur ce navigateur.");
      return;
    }

    if (this.isListening) {
      this.recognition.stop();
      return;
    }

    try {
      this.recognition.start();
    } catch (error) {
      console.warn("Microphone :", error);
      this.showToast("Impossible de démarrer le microphone.");
    }
  }

  checkInstallPrompt() {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;

    if (isStandalone && this.el.install) {
      this.el.install.hidden = true;
    }
  }

  async installApp() {
    if (this.deferredInstallPrompt) {
      this.deferredInstallPrompt.prompt();

      try {
        await this.deferredInstallPrompt.userChoice;
      } catch (error) {
        console.warn(error);
      }

      this.deferredInstallPrompt = null;
      return;
    }

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS) {
      this.showModal(this.el.iosModal);
    } else {
      this.showToast(
        "Pour installer VORAX, ouvre le menu du navigateur puis choisis « Installer l'application »."
      );
    }
  }

  async registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;

    try {
      await navigator.serviceWorker.register("./sw.js");
      console.log("VORAX : service worker enregistré.");
    } catch (error) {
      console.warn("Service worker non disponible :", error);
    }
  }

  initCanvas() {
    if (!this.el.canvas) return;

    this.ctx = this.el.canvas.getContext("2d");

    if (!this.ctx) return;

    this.resizeCanvas();

    window.addEventListener("resize", () => {
      this.resizeCanvas();
    });

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!reducedMotion) {
      this.startCanvas();
    } else {
      this.drawStaticBrain();
    }
  }

  resizeCanvas() {
    if (!this.el.canvas || !this.ctx) return;

    const rect = this.el.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    this.el.canvas.width = Math.max(1, rect.width * ratio);
    this.el.canvas.height = Math.max(1, rect.height * ratio);

    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.canvasWidth = rect.width;
    this.canvasHeight = rect.height;
  }

  startCanvas() {
    if (
      !this.ctx ||
      this.animationFrame ||
      document.hidden
    ) {
      return;
    }

    const animate = (time) => {
      if (!this.ctx || document.hidden) {
        this.animationFrame = null;
        return;
      }

      if (time - this.lastFrame >= 33) {
        this.drawBrain(time);
        this.lastFrame = time;
      }

      this.animationFrame = requestAnimationFrame(animate);
    };

    this.animationFrame = requestAnimationFrame(animate);
  }

  stopCanvas() {
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  drawStaticBrain() {
    this.drawBrain(0);
  }

  drawBrain(time) {
    if (!this.ctx) return;

    const ctx = this.ctx;
    const width = this.canvasWidth || 300;
    const height = this.canvasHeight || 200;

    ctx.clearRect(0, 0, width, height);

    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.32;
    const phase = time / 1000;

    const glow = ctx.createRadialGradient(
      centerX,
      centerY,
      2,
      centerX,
      centerY,
      radius * 1.8
    );

    glow.addColorStop(0, "rgba(0, 210, 255, 0.20)");
    glow.addColorStop(1, "rgba(0, 100, 255, 0)");

    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(centerX, centerY);

    for (let ring = 0; ring < 3; ring++) {
      ctx.beginPath();
      ctx.ellipse(
        0,
        0,
        radius * (1 + ring * 0.22),
        radius * (0.42 + ring * 0.12),
        phase * (ring % 2 ? -0.3 : 0.3),
        0,
        Math.PI * 2
      );

      ctx.strokeStyle = `rgba(0, 190, 255, ${0.35 - ring * 0.08})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    for (let i = 0; i < 24; i++) {
      const angle = (Math.PI * 2 * i) / 24 + phase * 0.35;
      const distance = radius * (0.8 + 0.16 * Math.sin(phase * 2 + i));

      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance * 0.65;

      ctx.beginPath();
      ctx.arc(x, y, 1.5 + Math.sin(phase + i) * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(90, 225, 255, 0.85)";
      ctx.fill();
    }

    ctx.restore();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if (!window.VoraxAIService) {
    console.error("VORAX : ai-service.js est introuvable.");
    return;
  }

  window.vorax = new VoraxApp();
});
