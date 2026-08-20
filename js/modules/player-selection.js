// Player Selection Modul


App.playerSelection = {
  container: null,
  saveTimeout: null,
  
  init() {
    this.container = document.getElementById("playerList");
    
    if (this.container) {
      this.render();
    }
    
    // Event Listener für Game Center Button - speichert und navigiert zur Stats-Seite
    document.getElementById("gameDataBtn")?.addEventListener("click", () => {
      this.handleConfirmAndNavigate();
    });
    
    // Event Listener für Line Up Button - navigiert zur Line Up Seite
    document.getElementById("lineupBtn")?.addEventListener("click", () => {
      this.handleConfirmAndNavigateToLineUp();
    });
    
    // Event Listener für Reset Button - löscht alle Spieler und Goalies
    document.getElementById("resetPlayersBtn")?.addEventListener("click", () => {
      if (confirm("Alle Spieler und Goalies zurücksetzen?")) {
        App.data.selectedPlayers = [];
        App.data.goalies = [];
        // LocalStorage auch löschen - use consistent helper
        const teamId = App.helpers.getCurrentTeamId();
        if (teamId) {
          AppStorage.removeItem(`selectedPlayers_${teamId}`);
          AppStorage.removeItem(`playerSelectionData_${teamId}`);
        }
        
        this.render();
      }
    });
  },
  
  handleConfirmAndNavigate() {
    // Spielerdaten speichern (wie bisher der Bestätigen-Button)
    this.handleConfirm();
  },
  
  handleConfirmAndNavigateToLineUp() {
    // Spielerdaten speichern und zur Line Up Seite navigieren
    this.saveCurrentState();
    
    // Update selectedPlayers
    App.data.selectedPlayers = [];
    const items = this.container.querySelectorAll("li");
    
    items.forEach((li) => {
      const checkbox = li.querySelector(".player-checkbox");
      const numInput = li.querySelector(".num-input");
      const nameInput = li.querySelector(".name-input");
      const posSelect = li.querySelector(".pos-select");
      const posFixed = li.querySelector(".pos-fixed");
      
      if (checkbox && checkbox.checked && nameInput && nameInput.value.trim() !== "") {
        App.data.selectedPlayers.push({
          num: numInput ? numInput.value.trim() : "",
          name: nameInput.value.trim(),
          position: posFixed ? "G" : (posSelect ? posSelect.value : "")
        });
      }
    });
    
    App.storage.saveSelectedPlayers();
    
    // Navigate to Line Up page
    if (typeof App.showPage === 'function') {
      App.showPage("lineUp");
    } else {
      document.getElementById("playerSelectionPage").style.display = "none";
      document.getElementById("lineUpPage").style.display = "";
    }
    
    // Render Line Up if available
    if (App.lineUp && typeof App.lineUp.render === 'function') {
      App.lineUp.loadData();
      App.lineUp.render();
    }
  },
  
  getPlayers() {
    // Get current team info
    const currentTeamId = App.helpers.getCurrentTeamId();
    
    // Load saved player data for the team
    const savedPlayersKey = `playerSelectionData_${currentTeamId}`;
    let savedPlayers = [];
    try {
      savedPlayers = JSON.parse(AppStorage.getItem(savedPlayersKey) || "[]");
    } catch (e) {
      savedPlayers = [];
    }
    
    const players = [];
    
    // Add 5 goalie slots at the top
    for (let i = 0; i < 5; i++) {
      const saved = savedPlayers[i];
      players.push({
        number: saved?.number || "",
        name: saved?.name || "",
        position: "G",  // Fixed position for goalies
        active: saved?.active || false,
        isGoalie: true
      });
    }
    
    // 40 regular player slots after 5 goalie slots
    for (let i = 0; i < 40; i++) {
      const saved = savedPlayers[5 + i];
      
      // Migrate legacy positions: C or W → O
      let position = saved?.position || "";
      if (position === 'C' || position === 'W') {
        position = 'O';
      }
      
      players.push({
        number: saved?.number || "",
        name: saved?.name || "",
        position: position,
        active: saved?.active || false,
        isGoalie: false
      });
    }
    return players;
  },
  
  render() {
    if (!this.container) return;
    
    const players = this.getPlayers();
    
    this.container.innerHTML = players.map((player, i) => {
      if (player.isGoalie) {
        // Goalie slot with fixed "G" position and green border
        return `
          <li class="goalie-slot">
            <input type="checkbox" 
                   ${player.active ? 'checked' : ''} 
                   data-index="${i}" 
                   class="player-checkbox">
            <input type="text" 
                   class="num-input" 
                   placeholder="Nr." 
                   value="${App.helpers.escapeHtml(player.number || '')}" 
                   data-index="${i}" 
                   data-field="number">
            <input type="text" 
                   class="name-input" 
                   placeholder="Enter goalie name" 
                   value="${App.helpers.escapeHtml(player.name || '')}" 
                   data-index="${i}" 
                   data-field="name">
            <div class="pos-fixed">G</div>
          </li>
        `;
      } else {
        // Regular player slot with position dropdown
        return `
          <li>
            <input type="checkbox" 
                   ${player.active ? 'checked' : ''} 
                   data-index="${i}" 
                   class="player-checkbox">
            <input type="text" 
                   class="num-input" 
                   placeholder="Nr." 
                   value="${App.helpers.escapeHtml(player.number || '')}" 
                   data-index="${i}" 
                   data-field="number">
            <input type="text" 
                   class="name-input" 
                   placeholder="Enter player name" 
                   value="${App.helpers.escapeHtml(player.name || '')}" 
                   data-index="${i}" 
                   data-field="name">
            <select class="pos-select" data-index="${i}" data-field="position">
              <option value="" disabled ${!player.position ? 'selected' : ''}>Pos.</option>
              <option value="O" ${player.position === 'O' ? 'selected' : ''}>Offense</option>
              <option value="D" ${player.position === 'D' ? 'selected' : ''}>Defense</option>
            </select>
          </li>
        `;
      }
    }).join('');
    
    // Event Listeners hinzufügen
    this.attachEventListeners();
  },
  
  attachEventListeners() {
    if (!this.container) return;
    
    // Combined change/input event with debouncing for efficient localStorage writes
    this.container.addEventListener("change", (e) => {
      this.debouncedSave();
    });
    
    this.container.addEventListener("input", (e) => {
      if (e.target.matches(".num-input, .name-input")) {
        this.debouncedSave();
      }
    });
  },
  
  debouncedSave() {
    // Cancel pending save
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }
    // Debounce: save after 300ms of no input
    this.saveTimeout = setTimeout(() => {
      this.saveCurrentState();
    }, 300);
  },
  
  saveCurrentState() {
    const currentTeamId = App.helpers.getCurrentTeamId();
    const savedPlayersKey = `playerSelectionData_${currentTeamId}`;

    // Load old state for rename detection
    let oldPlayers = [];
    try { oldPlayers = JSON.parse(AppStorage.getItem(savedPlayersKey) || "[]"); } catch (e) {}

    const players = [];
    const items = this.container.querySelectorAll("li");

    items.forEach((li, idx) => {
      const checkbox = li.querySelector(".player-checkbox");
      const numInput = li.querySelector(".num-input");
      const nameInput = li.querySelector(".name-input");
      const posSelect = li.querySelector(".pos-select");
      const posFixed = li.querySelector(".pos-fixed");

      players.push({
        number: numInput ? numInput.value.trim() : "",
        name: nameInput ? nameInput.value.trim() : "",
        position: posFixed ? "G" : (posSelect ? posSelect.value : ""),
        active: checkbox ? checkbox.checked : false
      });
    });

    // Rename detection: positional comparison of old vs new list
    const renames = [];
    const blockedRenames = [];

    for (let i = 0; i < Math.min(oldPlayers.length, players.length); i++) {
      const oldName = (oldPlayers[i].name || "").trim();
      const newName = (players[i].name || "").trim();

      if (oldName && newName && oldName !== newName) {
        let blockReason = null;
        if (this.isPlayerInSeason(oldName, currentTeamId)) {
          blockReason = 'in_season';
        } else if (this.isNameTaken(newName, currentTeamId, i, players)) {
          blockReason = 'conflict';
        }

        if (blockReason) {
          blockedRenames.push({ oldName, newName, reason: blockReason });
          // Revert in UI and in players array
          const nameInput = items[i] ? items[i].querySelector(".name-input") : null;
          if (nameInput) nameInput.value = oldName;
          players[i].name = oldName;
        } else {
          renames.push({ oldName, newName });
        }
      }
    }

    // Alert for blocked renames
    if (blockedRenames.length > 0) {
      const messages = blockedRenames.map(r => {
        if (r.reason === 'in_season') {
          return `"${r.oldName}" ist bereits in der Saison-Statistik enthalten. Eine Umbenennung würde die Saison-Daten nicht betreffen. Bitte einen neuen Spieler-Eintrag anlegen, falls gewollt.`;
        }
        return `Es gibt bereits einen Spieler mit dem Namen "${r.newName}". Umbenennung von "${r.oldName}" nicht möglich.`;
      });
      alert(messages.join('\n\n'));
    }

    // Perform migrations before saving new state, and log each rename
    renames.forEach(({ oldName, newName }) => {
      this.migratePlayerName(oldName, newName, currentTeamId);
      console.log(`[PlayerSelection] Player "${oldName}" renamed to "${newName}".`);
    });

    AppStorage.setItem(savedPlayersKey, JSON.stringify(players));

    // Refresh dependent UI after renames
    if (renames.length > 0) {
      if (App.lineUp && typeof App.lineUp.loadData === 'function') {
        App.lineUp.loadData();
      }
      if (App.lineUp && typeof App.lineUp.render === 'function') {
        App.lineUp.render();
      }
      if (App.statsTable && typeof App.statsTable.render === 'function') {
        App.statsTable.render();
      }
      if (App.goalMap && typeof App.goalMap.refreshPlayerFilterOptions === 'function') {
        App.goalMap.refreshPlayerFilterOptions();
      }
    }
  },

  // Check if a player name already exists in the season data (= has been exported)
  isPlayerInSeason(playerName, teamId) {
    try {
      const seasonDataStr = AppStorage.getItem(`seasonData_${teamId}`);
      if (!seasonDataStr) return false;
      const seasonData = JSON.parse(seasonDataStr);
      return Object.prototype.hasOwnProperty.call(seasonData, playerName);
    } catch (e) {
      return false;
    }
  },

  // Check if a name is already taken by another player (conflict detection)
  isNameTaken(newName, teamId, currentIdx, currentPlayersList) {
    // Check within the current UI list (exclude the slot being renamed)
    if (currentPlayersList.some((p, i) => i !== currentIdx && (p.name || "").trim() === newName)) {
      return true;
    }
    // Check in statsData
    try {
      const statsDataStr = AppStorage.getItem(`statsData_${teamId}`);
      if (statsDataStr) {
        const statsData = JSON.parse(statsDataStr);
        if (Object.prototype.hasOwnProperty.call(statsData, newName)) return true;
      }
    } catch (e) {}
    // Check in seasonData
    try {
      const seasonDataStr = AppStorage.getItem(`seasonData_${teamId}`);
      if (seasonDataStr) {
        const seasonData = JSON.parse(seasonDataStr);
        if (Object.prototype.hasOwnProperty.call(seasonData, newName)) return true;
      }
    } catch (e) {}
    return false;
  },

  // Migrate all game-relevant storage keys from oldName to newName for the given teamId
  migratePlayerName(oldName, newName, teamId) {
    // 1. lineUpData for all three modes (position slot values are player name strings)
    ['normal', 'power', 'manuell'].forEach(mode => {
      const key = `lineUpData_${mode}_${teamId}`;
      try {
        const data = JSON.parse(AppStorage.getItem(key) || '{}');
        let changed = false;
        Object.keys(data).forEach(posKey => {
          if (data[posKey] === oldName) {
            data[posKey] = newName;
            changed = true;
          }
        });
        if (changed) AppStorage.setItem(key, JSON.stringify(data));
      } catch (e) { console.error(`[PlayerSelection] Error migrating ${key}:`, e); }
    });

    // 2. statsData (top-level key rename)
    try {
      const key = `statsData_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '{}');
      if (Object.prototype.hasOwnProperty.call(data, oldName)) {
        data[newName] = data[oldName];
        delete data[oldName];
        AppStorage.setItem(key, JSON.stringify(data));
        if (App.data.statsData && Object.prototype.hasOwnProperty.call(App.data.statsData, oldName)) {
          App.data.statsData[newName] = App.data.statsData[oldName];
          delete App.data.statsData[oldName];
        }
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating statsData:', e); }

    // 3. playerTimes (top-level key rename)
    try {
      const key = `playerTimes_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '{}');
      if (Object.prototype.hasOwnProperty.call(data, oldName)) {
        data[newName] = data[oldName];
        delete data[oldName];
        AppStorage.setItem(key, JSON.stringify(data));
        if (App.data.playerTimes && Object.prototype.hasOwnProperty.call(App.data.playerTimes, oldName)) {
          App.data.playerTimes[newName] = App.data.playerTimes[oldName];
          delete App.data.playerTimes[oldName];
        }
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating playerTimes:', e); }

    // 4. playersOut (array of player name strings)
    try {
      const key = `playersOut_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '[]');
      const idx = data.indexOf(oldName);
      if (idx > -1) {
        data[idx] = newName;
        AppStorage.setItem(key, JSON.stringify(data));
        if (App.lineUp && Array.isArray(App.lineUp.playersOut)) {
          const liIdx = App.lineUp.playersOut.indexOf(oldName);
          if (liIdx > -1) App.lineUp.playersOut[liIdx] = newName;
        }
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating playersOut:', e); }

    // 5. playerOutSnapshots (top-level key = player name; manuell sub-values are also player names)
    try {
      const key = `playerOutSnapshots_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '{}');
      let changed = false;
      if (Object.prototype.hasOwnProperty.call(data, oldName)) {
        data[newName] = data[oldName];
        delete data[oldName];
        changed = true;
      }
      Object.keys(data).forEach(snapKey => {
        const snap = data[snapKey];
        if (snap && snap.manuell) {
          Object.keys(snap.manuell).forEach(posKey => {
            if (snap.manuell[posKey] === oldName) {
              snap.manuell[posKey] = newName;
              changed = true;
            }
          });
        }
      });
      if (changed) {
        AppStorage.setItem(key, JSON.stringify(data));
        if (App.lineUp && typeof App.lineUp.playerOutSnapshots !== 'undefined') {
          App.lineUp.playerOutSnapshots = data;
        }
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating playerOutSnapshots:', e); }

    // 6. goalMapData (top-level key = player name)
    try {
      const key = `goalMapData_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '{}');
      if (Object.prototype.hasOwnProperty.call(data, oldName)) {
        data[newName] = data[oldName];
        delete data[oldName];
        AppStorage.setItem(key, JSON.stringify(data));
        if (App.data.goalMapData && Object.prototype.hasOwnProperty.call(App.data.goalMapData, oldName)) {
          App.data.goalMapData[newName] = App.data.goalMapData[oldName];
          delete App.data.goalMapData[oldName];
        }
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating goalMapData:', e); }

    // 7. goalMapMarkers (array of arrays; each marker has a {player} field)
    try {
      const key = `goalMapMarkers_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '[]');
      if (data && Array.isArray(data)) {
        let changed = false;
        data.forEach(boxMarkers => {
          if (Array.isArray(boxMarkers)) {
            boxMarkers.forEach(marker => {
              if (marker && marker.player === oldName) {
                marker.player = newName;
                changed = true;
              }
            });
          }
        });
        if (changed) AppStorage.setItem(key, JSON.stringify(data));
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating goalMapMarkers:', e); }

    // 8. goalMapPlayerFilter (stored as a plain string)
    try {
      const key = `goalMapPlayerFilter_${teamId}`;
      if (AppStorage.getItem(key) === oldName) {
        AppStorage.setItem(key, newName);
        if (App.goalMap) App.goalMap.playerFilter = newName;
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating goalMapPlayerFilter:', e); }

    // 9. seasonMapPlayerFilter (stored as a plain string)
    try {
      const key = `seasonMapPlayerFilter_${teamId}`;
      if (AppStorage.getItem(key) === oldName) {
        AppStorage.setItem(key, newName);
        if (App.seasonMap) App.seasonMap.playerFilter = newName;
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating seasonMapPlayerFilter:', e); }

    // 10. goalMapActiveGoalie (stored as a plain string)
    try {
      const key = `goalMapActiveGoalie_${teamId}`;
      if (AppStorage.getItem(key) === oldName) {
        AppStorage.setItem(key, newName);
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating goalMapActiveGoalie:', e); }

    // 11. selectedPlayers (array of {num, name, position})
    try {
      const key = `selectedPlayers_${teamId}`;
      const data = JSON.parse(AppStorage.getItem(key) || '[]');
      let changed = false;
      data.forEach(p => {
        if (p.name === oldName) { p.name = newName; changed = true; }
      });
      if (changed) {
        AppStorage.setItem(key, JSON.stringify(data));
        if (Array.isArray(App.data.selectedPlayers)) {
          App.data.selectedPlayers.forEach(p => {
            if (p.name === oldName) p.name = newName;
          });
        }
      }
    } catch (e) { console.error('[PlayerSelection] Error migrating selectedPlayers:', e); }
  },
  
  handleConfirm() {
    try {
      App.data.selectedPlayers = [];
      
      const items = this.container.querySelectorAll("li");
      
      items.forEach((li) => {
        const checkbox = li.querySelector(".player-checkbox");
        const numInput = li.querySelector(".num-input");
        const nameInput = li.querySelector(".name-input");
        const posSelect = li.querySelector(".pos-select");
        const posFixed = li.querySelector(".pos-fixed");
        
        if (checkbox && checkbox.checked && nameInput && nameInput.value.trim() !== "") {
          App.data.selectedPlayers.push({
            num: numInput ? numInput.value.trim() : "",
            name: nameInput.value.trim(),
            position: posFixed ? "G" : (posSelect ? posSelect.value : "")
          });
        }
      });
      
      // Speichere den aktuellen Status
      this.saveCurrentState();
      
      // Save to both non-team-specific (for backwards compatibility) and team-specific keys
      App.storage.saveSelectedPlayers();
      
      // Save to team-specific keys for proper persistence
      const teamId = App.helpers.getCurrentTeamId();
      if (teamId) {
        AppStorage.setItem(`selectedPlayers_${teamId}`, JSON.stringify(App.data.selectedPlayers));
      }
      
      App.data.selectedPlayers.forEach(p => {
        if (!App.data.statsData[p.name]) {
          App.data.statsData[p.name] = {};
        }
        App.data.categories.forEach(c => {
          if (App.data.statsData[p.name][c] === undefined) {
            App.data.statsData[p.name][c] = 0;
          }
        });
      });
      
      App.storage.saveStatsData();
      
      // KORRIGIERT: Prüfe ob App.showPage existiert
      if (typeof App.showPage === 'function') {
        App.showPage("stats");
      } else {
        console.warn("App.showPage ist noch nicht definiert");
        // Fallback: Direkt die Seiten umschalten
        document.getElementById("playerSelectionPage").style.display = "none";
        document.getElementById("statsPage").style.display = "";
      }
      
      if (App.statsTable && typeof App.statsTable.render === 'function') {
        App.statsTable.render();
      }
      
    } catch (err) {
      console.error("Error in confirmSelection:", err);
      alert("Confirmation error (see console): " + (err?.message || err));
    }
  }
};
