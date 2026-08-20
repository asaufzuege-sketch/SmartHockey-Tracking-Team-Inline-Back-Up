// Helper-Funktionen


App.helpers = {
  /**
   * Get the current team ID from team selection.
   * Used for team-specific localStorage keys (seasonData, goalValue, etc.).
   * Reads directly from localStorage for consistency.
   * @returns {string} Team ID ('team1', 'team2', or 'team3'). Defaults to 'team1' if no team is selected.
   */
  getCurrentTeamId() {
    return AppStorage.getItem('currentTeamId') || 'team1';
  },
  
  escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, c => ({
      '&':'&amp;',
      '<':'&lt;',
      '>':'&gt;',
      '"':'&quot;',
      "'":"&#39;"
    })[c]);
  },
  
  formatTimeMMSS(sec) {
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  },
  
  parseTimeToSeconds(str) {
    if (!str) return 0;
    const parts = str.split(":");
    if (parts.length >= 2) {
      const mm = Number(parts[0]) || 0;
      const ss = Number(parts[1]) || 0;
      return mm * 60 + ss;
    }
    return Number(str) || 0;
  },
  
  splitCsvLines(text) {
    return text.split(/\r?\n/).map(r => r.trim()).filter(r => r.length > 0);
  },
  
  parseCsvLine(line) {
    return line.split(";").map(s => s.trim());
  },
  
  parseForSort(val) {
    if (val === null || val === undefined) return "";
    const v = String(val).trim();
    if (v === "") return "";
    if (/^\d{1,2}:\d{2}$/.test(v)) {
      const [mm, ss] = v.split(":").map(Number);
      return mm * 60 + ss;
    }
    if (/%$/.test(v)) {
      return Number(v.replace("%", "")) || 0;
    }
    const n = Number(v.toString().replace(/[^0-9.-]/g, ""));
    if (!isNaN(n) && v.match(/[0-9]/)) return n;
    return v.toLowerCase();
  },
  
  getColorStyles() {
    return {
      pos: getComputedStyle(document.documentElement).getPropertyValue('--cell-pos-color')?.trim() || "#00ff80",
      neg: getComputedStyle(document.documentElement).getPropertyValue('--cell-neg-color')?.trim() || "#ff4c4c",
      zero: getComputedStyle(document.documentElement).getPropertyValue('--cell-zero-color')?.trim() || "#ffffff",
      headerBg: getComputedStyle(document.documentElement).getPropertyValue('--header-bg') || "#1E1E1E",
      headerText: getComputedStyle(document.documentElement).getPropertyValue('--text-color') || "#fff"
    };
  },
  
  getCurrentDateString() {
    return new Date().toISOString().slice(0, 10);
  },
  
  sanitizeFilename(str) {
    // Allow alphanumeric, spaces, hyphens, underscores, and dots
    // Replace other characters with underscore
    return String(str || "")
      .replace(/[^a-zA-Z0-9\s\-_.]/g, '_')
      .replace(/\s+/g, '_')  // Replace spaces with underscores
      .replace(/_+/g, '_');  // Collapse multiple underscores
  },
  
  // Normalize goalie filter value: "All Goalies" or empty string → null
  normalizeGoalieFilter(value) {
    if (!value || value === "" || value === "All Goalies") {
      return null;
    }
    return value;
  },
  
  // Safe JSON parse with error handling and user notification
  safeJSONParse(key, fallback = null) {
    try {
      const raw = AppStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      console.error(`[Storage] Error parsing ${key}:`, e);
      // Optional: User notification if showNotification exists
      if (typeof App.showNotification === 'function') {
        App.showNotification(`Daten für ${key} konnten nicht geladen werden.`, 'warning');
      }
      return fallback;
    }
  },
  
  /**
   * Get players from playerSelectionData storage.
   * Used by Goal Map and Season Map to read current player selection.
   * 
   * Primary source: playerSelectionData_${teamId}
   *   Schema: { number, name, position, active }
   *   Contains the most up-to-date player selection from Player Selection page
   * 
   * Fallback source: App.data.selectedPlayers
   *   Schema: { num, name, position, isGoalie }
   *   Loaded after "Game Center" click, may be stale on Goal/Season Map pages
   *   Transformed to match primary schema (active: true assumed for all)
   * 
   * @returns {Array} Array of active players with valid names
   */
  getPlayersFromStorage() {
    const teamId = this.getCurrentTeamId();
    const savedPlayersKey = `playerSelectionData_${teamId}`;
    let allPlayers = [];
    try {
      allPlayers = JSON.parse(AppStorage.getItem(savedPlayersKey) || "[]");
    } catch (e) {
      allPlayers = [];
    }
    // Nur aktive Spieler mit Namen zurückgeben
    const activePlayers = allPlayers.filter(p => p.active && p.name && p.name.trim() !== "");
    
    // Fallback auf App.data.selectedPlayers wenn keine Daten in Storage
    // Annahme: Alle Spieler in selectedPlayers sind aktiv (wurden explizit ausgewählt)
    if (activePlayers.length === 0 && App.data.selectedPlayers && App.data.selectedPlayers.length > 0) {
      return App.data.selectedPlayers.map(p => ({
        number: p.num || "",
        name: p.name,
        position: p.position || "",
        active: true  // Assumption: All players in selectedPlayers are considered active
      }));
    }
    
    return activePlayers;
  }
};
