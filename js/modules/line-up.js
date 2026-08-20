// Line Up Module

App.lineUp = {
  container: null,
  modalOpen: false,
  currentPosition: null,
  lineUpData: {},
  playersOut: [],
  playerOutSnapshots: {},
  currentMode: 'normal', // 'normal', 'power', 'manuell'
  modes: ['normal', 'power', 'manuell'],
  goaliePositions: ['G', 'GK', 'GOALIE'], // Positions that identify goalies
  
  init() {
    this.container = document.getElementById("lineUpContainer");
    this.loadData();
    this.attachEventListeners();
    this.updateModeDisplay(); // This calls updateModeColors()
    this.render();
    this.updatePlayerOutButton();
  },
  
  loadData() {
    const currentTeamId = App.helpers.getCurrentTeamId();
    const savedPlayersOut = AppStorage.getItem(`playersOut_${currentTeamId}`);
    
    // Load team-specific stats data
    try {
      const savedStatsData = AppStorage.getItem(`statsData_${currentTeamId}`);
      App.data.statsData = savedStatsData ? JSON.parse(savedStatsData) : {};
    } catch (e) {
      App.data.statsData = {};
    }
    
    // Load mode-specific lineup data
    this.loadDataForMode(this.currentMode);
    
    try {
      this.playersOut = savedPlayersOut ? JSON.parse(savedPlayersOut) : [];
    } catch (e) {
      this.playersOut = [];
    }

    try {
      const savedSnapshots = AppStorage.getItem(`playerOutSnapshots_${currentTeamId}`);
      this.playerOutSnapshots = savedSnapshots ? JSON.parse(savedSnapshots) : {};
    } catch (e) {
      this.playerOutSnapshots = {};
    }
  },
  
  saveData() {
    // Save to mode-specific storage
    this.saveDataForMode(this.currentMode);
  },
  
  saveDataForMode(mode) {
    const currentTeamId = App.helpers.getCurrentTeamId();
    AppStorage.setItem(`lineUpData_${mode}_${currentTeamId}`, JSON.stringify(this.lineUpData));
  },
  
  loadDataForMode(mode) {
    const currentTeamId = App.helpers.getCurrentTeamId();
    const savedData = AppStorage.getItem(`lineUpData_${mode}_${currentTeamId}`);
    
    try {
      this.lineUpData = savedData ? JSON.parse(savedData) : {};
    } catch (e) {
      this.lineUpData = {};
    }
    
    // Migrate legacy lineup data: Convert old position keys to new ones
    let migrated = false;
    const newLineUpData = {};
    
    Object.keys(this.lineUpData).forEach(posKey => {
      let newKey = posKey;
      
      // Convert old position keys to new ones
      // LW_lineN → OL_lineN
      if (posKey.startsWith('LW_line')) {
        newKey = posKey.replace('LW_', 'OL_');
        migrated = true;
      }
      // RW_lineN → OR_lineN
      else if (posKey.startsWith('RW_line')) {
        newKey = posKey.replace('RW_', 'OR_');
        migrated = true;
      }
      // C_lineN → remove (no direct equivalent, will be auto-filled if needed)
      else if (posKey.startsWith('C_line')) {
        // Skip center positions - they don't exist in inline hockey
        migrated = true;
        return;
      }
      // PP-LW → PP-OL
      else if (posKey.startsWith('PP-LW')) {
        newKey = posKey.replace('PP-LW', 'PP-OL');
        migrated = true;
      }
      // PP-RW → PP-OR
      else if (posKey.startsWith('PP-RW')) {
        newKey = posKey.replace('PP-RW', 'PP-OR');
        migrated = true;
      }
      // PP-C → remove (no direct equivalent)
      else if (posKey.startsWith('PP-C')) {
        // Skip center positions in power play
        migrated = true;
        return;
      }
      // BP-W → BP-O
      else if (posKey.startsWith('BP-W')) {
        newKey = posKey.replace('BP-W', 'BP-O');
        migrated = true;
      }
      // BP-C → remove (no direct equivalent)
      else if (posKey.startsWith('BP-C')) {
        // Skip center positions in box play
        migrated = true;
        return;
      }
      
      newLineUpData[newKey] = this.lineUpData[posKey];
    });
    
    if (migrated) {
      this.lineUpData = newLineUpData;
    }
    
    // Remove any players that are marked as OUT
    let changed = false;
    Object.keys(this.lineUpData).forEach(posKey => {
      if (this.playersOut.includes(this.lineUpData[posKey])) {
        delete this.lineUpData[posKey];
        changed = true;
      }
    });
    
    // Save if we migrated or removed any players
    if (migrated || changed) {
      this.saveDataForMode(mode);
    }
    
    // Auto-fill lineup if empty and there are selected players
    const hasLineupData = Object.keys(this.lineUpData).length > 0;
    if (!hasLineupData) {
      const availablePlayers = this.getAvailablePlayers();
      if (availablePlayers && availablePlayers.length > 0) {
        // Auto-fill based on current mode
        if (mode === 'normal') {
          this.autoFillNormalMode();
        } else if (mode === 'power') {
          this.autoFillPowerMode();
        }
      }
    }
  },
  
  savePlayersOut() {
    const currentTeamId = App.helpers.getCurrentTeamId();
    AppStorage.setItem(`playersOut_${currentTeamId}`, JSON.stringify(this.playersOut));
  },

  savePlayerOutSnapshots() {
    const currentTeamId = App.helpers.getCurrentTeamId();
    AppStorage.setItem(`playerOutSnapshots_${currentTeamId}`, JSON.stringify(this.playerOutSnapshots || {}));
  },
  
  getAvailablePlayers() {
    // Get players from player selection that are active
    const currentTeamId = App.helpers.getCurrentTeamId();
    const savedPlayersKey = `playerSelectionData_${currentTeamId}`;
    
    let players = [];
    try {
      const savedPlayers = JSON.parse(AppStorage.getItem(savedPlayersKey) || "[]");
      players = savedPlayers.filter(p => p.active && p.name && p.name.trim() !== "");
      
      // Migrate legacy positions: C or W → O
      players = players.map(p => {
        let position = p.position || "";
        if (position === 'C' || position === 'W') {
          position = 'O';
        }
        return { ...p, position };
      });
    } catch (e) {
      players = [];
    }
    
    // Fallback to App.data.selectedPlayers if available
    if (players.length === 0 && App.data.selectedPlayers && App.data.selectedPlayers.length > 0) {
      players = App.data.selectedPlayers.map(p => {
        // Migrate legacy positions in App.data.selectedPlayers too
        let position = p.position || "";
        if (position === 'C' || position === 'W') {
          position = 'O';
        }
        return {
          number: p.num || "",
          name: p.name,
          position: position,
          active: true
        };
      });
    }
    
    return players;
  },
  
  sortPlayersForLineup(players) {
    // Check if season data exists and has entries
    const hasSeasonData = App.data.seasonData && Object.keys(App.data.seasonData).length > 0;
    
    if (!hasSeasonData) {
      // Fallback: Sort alphabetically by name
      return players.sort((a, b) => {
        const nameA = (a.name || '').toLowerCase();
        const nameB = (b.name || '').toLowerCase();
        return nameA.localeCompare(nameB);
      });
    }
    
    // Helper function to calculate MVP points for a player
    const calculateMVP = (playerName, seasonData) => {
      if (!seasonData) return 0;
      
      const games = Number(seasonData.games || 0);
      if (games === 0) return 0;
      
      const goals = Number(seasonData.goals || 0);
      const assists = Number(seasonData.assists || 0);
      const plusMinus = Number(seasonData.plusMinus || 0);
      const shots = Number(seasonData.shots || 0);
      const penalty = Number(seasonData.penaltys || 0);
      const timeSeconds = Number(seasonData.timeSeconds || 0);
      const shotsForOnIce = Number(seasonData.shotsForOnIce || 0);
      const shotsAgainstOnIce = Number(seasonData.shotsAgainstOnIce || 0);
      
      const avgPlusMinus = plusMinus / games;
      const shotsPerGame = shots / games;
      const goalsPerGame = goals / games;
      const assistsPerGame = assists / games;
      const penaltyPerGame = penalty / games;
      const minutes = timeSeconds / 60;
      const sfPerMin = minutes > 0 ? (shotsForOnIce / minutes) : 0;
      const saPerMin = minutes > 0 ? (shotsAgainstOnIce / minutes) : 0;
      
      let goalValue = 0;
      try {
        if (App.goalValue && typeof App.goalValue.computeValueForPlayer === 'function') {
          goalValue = App.goalValue.computeValueForPlayer(playerName) ?? Number(seasonData.goalValue || 0);
        } else {
          goalValue = Number(seasonData.goalValue || 0);
        }
      } catch (e) {
        goalValue = Number(seasonData.goalValue || 0);
      }
      const gvNum = Number(goalValue || 0);
      
      // Calculate MVP points using the same formula as getPlayersWithMVP()
      return (
        (assistsPerGame * 8) +
        (avgPlusMinus * 0.5) +
        (shotsPerGame * 0.5) +
        (goalsPerGame + (gvNum / games) * 10) -
        (penaltyPerGame * 1.2) +
        (sfPerMin * 1.0) -
        (saPerMin * 1.0)
      );
    };
    
    // Sort by season statistics (MVP points)
    return players.sort((a, b) => {
      const seasonDataA = App.data.seasonData?.[a.name];
      const seasonDataB = App.data.seasonData?.[b.name];
      
      const mvpA = calculateMVP(a.name, seasonDataA);
      const mvpB = calculateMVP(b.name, seasonDataB);
      
      // Sort descending (higher MVP first), fallback to alphabetical
      if (mvpB !== mvpA) {
        return mvpB - mvpA;
      }
      
      // If MVP is equal, sort alphabetically
      const nameA = (a.name || '').toLowerCase();
      const nameB = (b.name || '').toLowerCase();
      return nameA.localeCompare(nameB);
    });
  },
  
  attachEventListeners() {
    // Navigation buttons
    document.getElementById("lineUpPlayerSelectionBtn")?.addEventListener("click", () => {
      App.showPage("selection");
    });
    
    document.getElementById("lineUpGameDataBtn")?.addEventListener("click", () => {
      App.showPage("stats");
    });
    
    // Change Line button (merged Power Line + Team Line)
    document.getElementById("lineUpChangeLineBtn")?.addEventListener("click", () => {
      this.changeLineMode();
    });
    
    // Export PDF button
    document.getElementById("lineUpExportPdfBtn")?.addEventListener("click", () => {
      this.exportPDF();
    });
    
    // Player Out button - toggle dropdown
    document.getElementById("lineUpPlayerOutBtn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.togglePlayerOutDropdown();
    });
    
    // Close dropdown when clicking outside
    document.addEventListener("click", (e) => {
      const dropdown = document.getElementById("playerOutDropdown");
      const playerOutBtn = document.getElementById("lineUpPlayerOutBtn");
      const container = document.querySelector(".player-out-container");
      
      if (dropdown && dropdown.classList.contains("open")) {
        if (!container.contains(e.target)) {
          dropdown.classList.remove("open");
        }
      }
    });
    
    // Position buttons - delegate click events
    if (this.container) {
      this.container.addEventListener("click", (e) => {
        const posBtn = e.target.closest(".lineup-position");
        if (posBtn) {
          this.openPlayerModal(posBtn);
        }
      });
    }
    
    // Modal buttons
    document.getElementById("lineUpCancelModalBtn")?.addEventListener("click", () => {
      this.closePlayerModal();
    });
    
    document.getElementById("lineUpClearPositionBtn")?.addEventListener("click", () => {
      this.clearCurrentPosition();
    });
    
    // Modal overlay click to close
    const modal = document.getElementById("lineUpPlayerModal");
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) {
          this.closePlayerModal();
        }
      });
    }
  },
  
  togglePlayerOutDropdown() {
    const dropdown = document.getElementById("playerOutDropdown");
    if (!dropdown) return;
    
    dropdown.classList.toggle("open");
    
    if (dropdown.classList.contains("open")) {
      this.renderPlayerOutList();
    }
  },
  
  renderPlayerOutList() {
    const list = document.getElementById("playerOutList");
    if (!list) return;
    
    // Get all available players and filter out goalies
    const allPlayers = this.getAvailablePlayers();
    const players = allPlayers.filter(p => {
      const pos = (p.position || p.pos || '').toUpperCase();
      return !this.goaliePositions.includes(pos);
    });
    
    if (players.length === 0) {
      list.innerHTML = '<div class="player-out-item" style="cursor: default; opacity: 0.7;">No active players</div>';
      return;
    }
    
    list.innerHTML = players.map(p => {
      const isOut = this.playersOut.includes(p.name);
      const number = p.number || '';
      const displayText = number ? `${number} ${p.name}` : p.name;
      
      return `
        <div class="player-out-item ${isOut ? 'is-out' : ''}" 
             data-player="${App.helpers.escapeHtml(p.name)}">
          ${App.helpers.escapeHtml(displayText)}
        </div>
      `;
    }).join('');
    
    // Add click handlers
    list.querySelectorAll(".player-out-item").forEach(item => {
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        const playerName = item.dataset.player;
        if (playerName) {
          this.togglePlayerOut(playerName);
        }
      });
    });
  },
  
  togglePlayerOut(playerName) {
    const index = this.playersOut.indexOf(playerName);
    const wasOut = index > -1;

    if (wasOut) {
      // === REACTIVATE PLAYER ===
      this.playersOut.splice(index, 1);
      this.savePlayersOut();
      this.renderPlayerOutList();
      this.updatePlayerOutButton();

      // Manuell-Storage via Snapshot wiederherstellen (unabhängig vom aktiven Modus)
      const teamId = App.helpers.getCurrentTeamId();
      const manuellKey = `lineUpData_manuell_${teamId}`;
      let manuellData = {};
      try {
        manuellData = JSON.parse(AppStorage.getItem(manuellKey) || '{}');
      } catch (e) {}

      const snapshot = this.playerOutSnapshots?.[playerName]?.manuell;
      let restoredAny = false;

      if (snapshot && Object.keys(snapshot).length > 0) {
        // Spieler in seine alten Positionen zurücksetzen, sofern Slot noch leer ist
        Object.keys(snapshot).forEach(posKey => {
          if (!manuellData[posKey]) {
            manuellData[posKey] = playerName;
            restoredAny = true;
          }
        });
      }

      // Falls kein Snapshot oder keine Position frei → ersten passenden Slot füllen
      if (!restoredAny) {
        this.fillFirstEmptySlotForPlayerInData(playerName, manuellData);
      }

      AppStorage.setItem(manuellKey, JSON.stringify(manuellData));

      // Power- und Balanced-Storage komplett neu generieren (Spieler ist wieder aktiv)
      this.regenerateAutoFillStoragesExceptManuell();

      // Snapshot aufräumen
      if (this.playerOutSnapshots) {
        delete this.playerOutSnapshots[playerName];
        this.savePlayerOutSnapshots();
      }
    } else {
      // === MARK PLAYER AS OUT ===
      this.playersOut.push(playerName);
      this.savePlayersOut();
      this.renderPlayerOutList();
      this.updatePlayerOutButton();

      // Snapshot der aktuellen Manuell-Positionen anlegen (vor dem Entfernen, immer)
      const teamId = App.helpers.getCurrentTeamId();
      const manuellKey = `lineUpData_manuell_${teamId}`;
      let manuellData = {};
      try {
        manuellData = JSON.parse(AppStorage.getItem(manuellKey) || '{}');
      } catch (e) {}

      const playerPositions = {};
      Object.entries(manuellData).forEach(([posKey, name]) => {
        if (name === playerName) playerPositions[posKey] = name;
      });

      this.playerOutSnapshots = this.playerOutSnapshots || {};
      this.playerOutSnapshots[playerName] = { manuell: playerPositions };
      this.savePlayerOutSnapshots();

      // Spieler aus allen Modi entfernen
      this.removePlayerFromAllModes(playerName);

      // Power- und Balanced-Storage neu generieren (Manuell-Slot bleibt leer)
      this.regenerateAutoFillStoragesExceptManuell();
    }

    // Aktuellen Modus neu laden und rendern
    this.loadDataForMode(this.currentMode);
    this.render();
  },

  /**
   * Regenerates power and normal (balanced) auto-fill storages without touching
   * the manuell storage or disrupting the active mode/lineUpData state.
   */
  regenerateAutoFillStoragesExceptManuell() {
    const originalMode = this.currentMode;
    const originalLineUpData = this.lineUpData;

    // Power-Storage neu generieren
    this.currentMode = 'power';
    this.lineUpData = {};
    this.autoFillPowerMode(); // setzt this.lineUpData und ruft saveData() → speichert in lineUpData_power_*

    // Normal/Balanced-Storage neu generieren
    this.currentMode = 'normal';
    this.lineUpData = {};
    this.autoFillNormalMode(); // setzt this.lineUpData und ruft saveData() → speichert in lineUpData_normal_*

    // Ausgangszustand wiederherstellen (lineUpData wird danach per loadDataForMode neu geladen)
    this.currentMode = originalMode;
    this.lineUpData = originalLineUpData;
  },

  /**
   * Fills the first empty slot for a player in an arbitrary data object
   * (same logic as fillFirstEmptySlotForPlayer but operates on a passed object).
   */
  fillFirstEmptySlotForPlayerInData(playerName, dataObj) {
    const players = this.getAvailablePlayers();
    const player = players.find(p => p.name === playerName);
    if (!player) return;

    const position = (player.position || player.pos || '').toUpperCase();

    let slotOrder = [];
    if (position === 'O') {
      slotOrder = [
        'OL_line1', 'OR_line1',
        'OL_line2', 'OR_line2',
        'OL_line3', 'OR_line3',
        'OL_line4', 'OR_line4'
      ];
    } else if (position === 'D') {
      slotOrder = [
        'DL_pair1', 'DR_pair1',
        'DL_pair2', 'DR_pair2',
        'DL_pair3', 'DR_pair3'
      ];
    } else {
      slotOrder = [
        'OL_line1', 'OR_line1', 'OL_line2', 'OR_line2',
        'OL_line3', 'OR_line3', 'OL_line4', 'OR_line4',
        'DL_pair1', 'DR_pair1', 'DL_pair2', 'DR_pair2', 'DL_pair3', 'DR_pair3'
      ];
    }

    for (const slot of slotOrder) {
      if (!dataObj[slot]) {
        dataObj[slot] = playerName;
        return;
      }
    }
  },

  fillFirstEmptySlotForPlayer(playerName) {
    // Position des Spielers ermitteln
    const players = this.getAvailablePlayers();
    const player = players.find(p => p.name === playerName);
    if (!player) return;

    const position = (player.position || player.pos || '').toUpperCase();

    // Reihenfolge der zu prüfenden Slots je nach Position
    let slotOrder = [];
    if (position === 'O') {
      slotOrder = [
        'OL_line1', 'OR_line1',
        'OL_line2', 'OR_line2',
        'OL_line3', 'OR_line3',
        'OL_line4', 'OR_line4'
      ];
    } else if (position === 'D') {
      slotOrder = [
        'DL_pair1', 'DR_pair1',
        'DL_pair2', 'DR_pair2',
        'DL_pair3', 'DR_pair3'
      ];
    } else {
      // Keine Position: zuerst Offense, dann Defense
      slotOrder = [
        'OL_line1', 'OR_line1', 'OL_line2', 'OR_line2',
        'OL_line3', 'OR_line3', 'OL_line4', 'OR_line4',
        'DL_pair1', 'DR_pair1', 'DL_pair2', 'DR_pair2', 'DL_pair3', 'DR_pair3'
      ];
    }

    // Ersten leeren Slot finden und füllen
    for (const slot of slotOrder) {
      if (!this.lineUpData[slot]) {
        this.lineUpData[slot] = playerName;
        return;
      }
    }
  },
  
  removePlayerFromAllModes(playerName) {
    const modes = ['normal', 'power', 'manuell'];
    const currentTeamId = App.helpers.getCurrentTeamId();
    
    modes.forEach(mode => {
      const key = `lineUpData_${mode}_${currentTeamId}`;
      const savedData = AppStorage.getItem(key);
      
      if (savedData) {
        try {
          const lineUpData = JSON.parse(savedData);
          let changed = false;
          
          // Spieler aus allen Positionen entfernen
          Object.keys(lineUpData).forEach(posKey => {
            if (lineUpData[posKey] === playerName) {
              delete lineUpData[posKey];
              changed = true;
            }
          });
          
          if (changed) {
            AppStorage.setItem(key, JSON.stringify(lineUpData));
          }
        } catch (e) {
          console.error('Error removing player from mode:', mode, e);
        }
      }
    });
    
    // Aktuelle lineUpData auch aktualisieren
    Object.keys(this.lineUpData).forEach(posKey => {
      if (this.lineUpData[posKey] === playerName) {
        delete this.lineUpData[posKey];
      }
    });
  },
  
  generatePositionKey(posBtn) {
    const pos = posBtn.dataset.pos;
    const line = posBtn.dataset.line;
    const pair = posBtn.dataset.pair;
    const formation = posBtn.dataset.formation;
    
    if (line) return `${pos}_line${line}`;
    if (pair) return `${pos}_pair${pair}`;
    if (formation) return `${pos}_form${formation}`;
    return pos;
  },
  
  openPlayerModal(posBtn) {
    // NUR im Manuell-Modus erlauben!
    if (this.currentMode !== 'manuell') {
      return; // Nichts tun in Power/Balanced Modus
    }
    
    this.currentPosition = {
      element: posBtn,
      key: this.generatePositionKey(posBtn),
      pos: posBtn.dataset.pos,
      line: posBtn.dataset.line,
      pair: posBtn.dataset.pair,
      formation: posBtn.dataset.formation
    };
    
    const modal = document.getElementById("lineUpPlayerModal");
    const title = document.getElementById("lineUpModalTitle");
    const playerList = document.getElementById("lineUpPlayerList");
    
    if (!modal || !playerList) return;
    
    // Set modal title
    const posLabel = this.getPositionLabel(this.currentPosition);
    if (title) {
      title.textContent = `Select player for ${posLabel}`;
    }
    
    // Get available players (excluding OUT players)
    const allPlayers = this.getAvailablePlayers();
    let players = allPlayers.filter(p => !this.playersOut.includes(p.name));
    
    // Filter out goalies - they should not be available for lineup positions
    players = players.filter(p => {
      const pos = (p.position || '').toUpperCase();
      return !this.goaliePositions.includes(pos);
    });
    
    // Sort players (alphabetically if no season data, by MVP if season data exists)
    players = this.sortPlayersForLineup(players);
    
    // Get already assigned players IN THE SAME SECTION as the position being filled
    const currentSection = this.getPositionSection(this.currentPosition.key);
    const assignedInSection = [];
    Object.entries(this.lineUpData).forEach(([key, name]) => {
      if (this.getPositionSection(key) === currentSection) {
        assignedInSection.push(name);
      }
    });
    
    // Render player list
    playerList.innerHTML = players.map(player => {
      const isAssignedInSection = assignedInSection.includes(player.name);
      const isCurrentPosition = this.lineUpData[this.currentPosition.key] === player.name;
      
      return `
        <div class="lineup-player-option ${isCurrentPosition ? 'selected' : ''} ${isAssignedInSection && !isCurrentPosition ? 'assigned' : ''}"
             data-player="${App.helpers.escapeHtml(player.name)}">
          <span class="lineup-player-number">${App.helpers.escapeHtml(player.number || "")}</span>
          <span class="lineup-player-name">${App.helpers.escapeHtml(player.name)}</span>
          ${isAssignedInSection && !isCurrentPosition ? '<span class="lineup-player-assigned">✓</span>' : ''}
        </div>
      `;
    }).join('');
    
    // Add click handlers to player options
    playerList.querySelectorAll(".lineup-player-option").forEach(option => {
      option.addEventListener("click", () => {
        const playerName = option.dataset.player;
        this.assignPlayer(playerName);
      });
    });
    
    modal.style.display = "flex";
    this.modalOpen = true;
  },
  
  getPositionLabel(pos) {
    const labels = {
      "OL": "Offense Left",
      "OR": "Offense Right",
      "DL": "Defense Left",
      "DR": "Defense Right",
      "BP-O": "Box Play Offense",
      "BP-DL": "Box Play Defense Left",
      "BP-DR": "Box Play Defense Right",
      "PP-OL": "Power Play Offense Left",
      "PP-OR": "Power Play Offense Right",
      "PP-DL": "Power Play Defense Left",
      "PP-DR": "Power Play Defense Right"
    };
    
    let label = labels[pos.pos] || pos.pos;
    
    if (pos.line) label += ` (Linie ${pos.line})`;
    if (pos.pair) label += ` (Paar ${pos.pair})`;
    if (pos.formation) label += ` (Formation ${pos.formation})`;
    
    return label;
  },
  
  assignPlayer(playerName) {
    if (!this.currentPosition) return;
    
    // Check if player is OUT
    if (this.playersOut.includes(playerName)) {
      alert('This player is OUT and cannot be assigned.');
      return;
    }
    
    // Determine which section the current position belongs to
    const currentKey = this.currentPosition.key;
    const currentSection = this.getPositionSection(currentKey);
    
    // Only remove the player from positions in the SAME section
    Object.keys(this.lineUpData).forEach(key => {
      if (this.lineUpData[key] === playerName && this.getPositionSection(key) === currentSection) {
        delete this.lineUpData[key];
      }
    });
    
    // Assign player to current position
    this.lineUpData[this.currentPosition.key] = playerName;
    
    this.saveData();
    this.render();
    this.closePlayerModal();
  },
  
  getPositionSection(positionKey) {
    if (positionKey.startsWith('PP-')) return 'powerplay';
    if (positionKey.startsWith('BP-')) return 'boxplay';
    return 'regular';
  },
  
  clearCurrentPosition() {
    if (!this.currentPosition) return;
    
    delete this.lineUpData[this.currentPosition.key];
    
    this.saveData();
    this.render();
    this.closePlayerModal();
  },
  
  closePlayerModal() {
    const modal = document.getElementById("lineUpPlayerModal");
    if (modal) {
      modal.style.display = "none";
    }
    this.modalOpen = false;
    this.currentPosition = null;
  },
  
  getPlayerDisplayName(key, defaultLabel) {
    const playerName = this.lineUpData[key];
    if (!playerName) return defaultLabel;
    
    // Try to get player number
    const players = this.getAvailablePlayers();
    const player = players.find(p => p.name === playerName);
    
    // Display format: "Nr. Name" (e.g., "8 Diego Warth")
    if (player) {
      const number = player.number || '';
      return number ? `${number} ${player.name}` : player.name;
    }
    
    return playerName;
  },
  
  render() {
    // Container prüfen - wenn nicht vorhanden, aus DOM holen
    if (!this.container) {
      this.container = document.getElementById("lineUpContainer");
    }
    if (!this.container) return;
    
    // Update all position buttons with assigned players
    const posButtons = this.container.querySelectorAll(".lineup-position");
    posButtons.forEach(btn => {
      const key = this.generatePositionKey(btn);
      const defaultLabel = btn.textContent;
      const pos = btn.dataset.pos;
      const line = btn.dataset.line;
      const pair = btn.dataset.pair;
      const formation = btn.dataset.formation;
      
      // Generate default label based on position data
      let label = pos;
      if (line) label += ` ${line}`;
      if (pair) label += ` ${pair}`;
      if (formation) label += ` ${formation}`;
      
      const displayName = this.getPlayerDisplayName(key, label);
      btn.textContent = displayName;
      
      // Add/remove assigned class
      if (this.lineUpData[key]) {
        btn.classList.add("assigned");
      } else {
        btn.classList.remove("assigned");
      }
    });
    
    // Update stats am Ende
    this.updateStats();
  },
  
  formatStat(value) {
    const num = parseFloat(value);
    if (Number.isInteger(num)) return num.toString();
    return num.toFixed(1);
  },
  
  updateStats() {
    // Update line stats
    for (let line = 1; line <= 4; line++) {
      // Erst im Container suchen, dann im ganzen Document
      let lineEl = this.container?.querySelector(`.lineup-line[data-line="${line}"] .lineup-line-stats`);
      if (!lineEl) {
        lineEl = document.querySelector(`#lineUpContainer .lineup-line[data-line="${line}"] .lineup-line-stats`);
      }
      if (lineEl) {
        const stats = this.calculateLineStats(line);
        lineEl.textContent = `${this.formatStat(stats.goals)} G | +/- ${this.formatStat(stats.plusMinus)} | ${this.formatStat(stats.shots)} Sh`;
      }
    }
    
    // Update defense pair stats
    for (let pair = 1; pair <= 3; pair++) {
      let pairEl = this.container?.querySelector(`.lineup-defense-pair[data-pair="${pair}"] .lineup-pair-stats`);
      if (!pairEl) {
        pairEl = document.querySelector(`#lineUpContainer .lineup-defense-pair[data-pair="${pair}"] .lineup-pair-stats`);
      }
      if (pairEl) {
        const stats = this.calculatePairStats(pair);
        pairEl.textContent = `${this.formatStat(stats.goals)} P | +/- ${this.formatStat(stats.plusMinus)} | ${this.formatStat(stats.shots)} Sh`;
      }
    }
  },
  
  calculateTotalStats() {
    let goals = 0;
    let plusMinus = 0;
    let shots = 0;
    
    Object.values(this.lineUpData).forEach(playerName => {
      const playerStats = App.data.statsData?.[playerName];
      if (playerStats) {
        goals += playerStats["Goals"] || 0;
        plusMinus += playerStats["+/-"] || 0;
        shots += playerStats["Shot"] || 0;
      }
    });
    
    return { goals, plusMinus, shots };
  },
  
  calculateLineStats(lineNum) {
    let goals = 0;
    let plusMinus = 0;
    let shots = 0;
    let games = 0;
    
    ["OL", "OR"].forEach(pos => {
      const key = `${pos}_line${lineNum}`;
      const playerName = this.lineUpData[key];
      if (playerName) {
        const seasonData = App.data.seasonData?.[playerName];
        const statsData = App.data.statsData?.[playerName];
        
        if (seasonData || statsData) {
          // Try seasonData first (lowercase), then statsData (capitalized)
          goals += Number(seasonData?.goals || statsData?.Goals || 0);
          plusMinus += Number(seasonData?.plusMinus || statsData?.["+/-"] || 0);
          shots += Number(seasonData?.shots || statsData?.Shot || 0);
          const playerGames = Number(seasonData?.games || statsData?.Games || 0);
          games = Math.max(games, playerGames);
        }
      }
    });
    
    // Calculate per-game averages
    const divisor = games > 0 ? games : 1;
    return { 
      goals: goals / divisor, 
      plusMinus: plusMinus / divisor, 
      shots: shots / divisor 
    };
  },
  
  calculatePairStats(pairNum) {
    let goals = 0;
    let plusMinus = 0;
    let shots = 0;
    let games = 0;
    
    ["DL", "DR"].forEach(pos => {
      const key = `${pos}_pair${pairNum}`;
      const playerName = this.lineUpData[key];
      if (playerName) {
        const seasonData = App.data.seasonData?.[playerName];
        const statsData = App.data.statsData?.[playerName];
        
        if (seasonData || statsData) {
          // Try seasonData first (lowercase), then statsData (capitalized)
          // For defense, show Points (Goals + Assists) instead of Goals
          const playerGoals = Number(seasonData?.goals || statsData?.Goals || 0);
          const playerAssists = Number(seasonData?.assists || statsData?.Assists || 0);
          goals += playerGoals + playerAssists; // Points for defense
          plusMinus += Number(seasonData?.plusMinus || statsData?.["+/-"] || 0);
          shots += Number(seasonData?.shots || statsData?.Shot || 0);
          const playerGames = Number(seasonData?.games || statsData?.Games || 0);
          games = Math.max(games, playerGames);
        }
      }
    });
    
    // Calculate per-game averages
    const divisor = games > 0 ? games : 1;
    return { 
      goals: goals / divisor, // For defense, this is Points/Game
      plusMinus: plusMinus / divisor, 
      shots: shots / divisor 
    };
  },
  
  /**
   * Get active players sorted by MVP points for lineup assignment.
   * Filters out players marked as "OUT" and sorts by position and MVP score.
   * 
   * @returns {Object} Object containing sorted arrays:
   *   - offense: Offense players sorted by MVP points (descending)
   *   - defense: Defense players sorted by MVP points (descending)
   *   - allOffense: All offense players sorted by MVP points (descending)
   */
  getActiveSortedPlayers() {
    const playersWithStats = this.getPlayersWithMVPPoints();
    const activePlayers = playersWithStats.filter(p => !this.playersOut.includes(p.name));
    
    // Alle nach MVP sortieren
    const offense = activePlayers.filter(p => p.position === 'O').sort((a, b) => b.mvpPoints - a.mvpPoints);
    const defense = activePlayers.filter(p => p.position === 'D').sort((a, b) => b.mvpPoints - a.mvpPoints);
    
    // New: Get players without positions
    const noPosition = activePlayers.filter(p => !p.position || p.position.trim() === '').sort((a, b) => b.mvpPoints - a.mvpPoints);
    
    return { offense, defense, allOffense: offense, noPosition };
  },
  
  /**
   * Calculate and assign PowerPlay (PP) and Box Play (BP) positions.
   * Uses MVP-based logic to select the best players for special teams:
   * 
   * PowerPlay Logic:
   * - PP1: Best 2 Offense players
   * - PP2: Next best 2 Offense players (not already in PP1)
   * - PP Defense: Best 4 defense players
   * 
   * Box Play Logic:
   * - BP Offense: Best 2 offense players  
   * - BP Defense: Best 4 defense players
   * 
   * This function modifies this.lineUpData and calls saveData().
   */
  calculateSpecialTeams() {
    const { offense, defense, allOffense } = this.getActiveSortedPlayers();
    
    // === POWERPLAY BESETZEN ===
    const ppAssigned = new Set();
    
    // PP 1
    // PP-OL 1 = Best Offense
    const ppOL1 = offense[0];
    if (ppOL1) {
      this.lineUpData['PP-OL_form1'] = ppOL1.name;
      ppAssigned.add(ppOL1.name);
    }
    
    // PP-OR 1 = Next best Offense
    const ppOR1 = offense.find(p => !ppAssigned.has(p.name));
    if (ppOR1) {
      this.lineUpData['PP-OR_form1'] = ppOR1.name;
      ppAssigned.add(ppOR1.name);
    }
    
    // PP 2
    // PP-OL 2 = Next best Offense not in PP
    const ppOL2 = offense.find(p => !ppAssigned.has(p.name));
    if (ppOL2) {
      this.lineUpData['PP-OL_form2'] = ppOL2.name;
      ppAssigned.add(ppOL2.name);
    }
    
    // PP-OR 2 = Next best Offense not in PP
    const ppOR2 = offense.find(p => !ppAssigned.has(p.name));
    if (ppOR2) {
      this.lineUpData['PP-OR_form2'] = ppOR2.name;
      ppAssigned.add(ppOR2.name);
    }
    
    // === PP DEFENSE ===
    if (defense[0]) {
      this.lineUpData['PP-DL_form1'] = defense[0].name;
    }
    if (defense[1]) {
      this.lineUpData['PP-DR_form1'] = defense[1].name;
    }
    if (defense[2]) {
      this.lineUpData['PP-DL_form2'] = defense[2].name;
    }
    if (defense[3]) {
      this.lineUpData['PP-DR_form2'] = defense[3].name;
    }
    
    // === BOX PLAY ===
    if (offense[0]) this.lineUpData['BP-O_form1'] = offense[0].name;
    if (offense[1]) this.lineUpData['BP-O_form2'] = offense[1].name;
    if (defense[0]) this.lineUpData['BP-DL_form1'] = defense[0].name;
    if (defense[1]) this.lineUpData['BP-DR_form1'] = defense[1].name;
    if (defense[2]) this.lineUpData['BP-DL_form2'] = defense[2].name;
    if (defense[3]) this.lineUpData['BP-DR_form2'] = defense[3].name;
    
    this.saveData();
  },
  
  /**
   * Helper function to fill remaining empty lineup positions with players who don't have positions assigned.
   * Fills in order: Offense Left → Offense Right → Defense Left → Defense Right
   * 
   * @param {Array} noPositionPlayers - Array of player objects without positions, sorted by MVP points
   * 
   * Behavior:
   * - Only fills positions that are currently empty (not already assigned)
   * - Stops filling when all noPositionPlayers have been placed or all positions are filled
   * - If there are more players than available slots, remaining players are not assigned
   * - Does NOT fill Power Play or Box Play positions (only normal lineup positions)
   */
  fillRemainingWithNoPositionPlayers(noPositionPlayers) {
    if (noPositionPlayers.length === 0) return;
    
    let noPosIndex = 0;
    
    // Fill Offense Left (OL_line1, OL_line2, OL_line3, OL_line4)
    const olPositions = ['OL_line1', 'OL_line2', 'OL_line3', 'OL_line4'];
    for (const pos of olPositions) {
      if (!this.lineUpData[pos] && noPosIndex < noPositionPlayers.length) {
        this.lineUpData[pos] = noPositionPlayers[noPosIndex].name;
        noPosIndex++;
      }
    }
    
    // Fill Offense Right (OR_line1, OR_line2, OR_line3, OR_line4)
    const orPositions = ['OR_line1', 'OR_line2', 'OR_line3', 'OR_line4'];
    for (const pos of orPositions) {
      if (!this.lineUpData[pos] && noPosIndex < noPositionPlayers.length) {
        this.lineUpData[pos] = noPositionPlayers[noPosIndex].name;
        noPosIndex++;
      }
    }
    
    // Fill Defense Left (DL_pair1, DL_pair2, DL_pair3)
    const dlPositions = ['DL_pair1', 'DL_pair2', 'DL_pair3'];
    for (const pos of dlPositions) {
      if (!this.lineUpData[pos] && noPosIndex < noPositionPlayers.length) {
        this.lineUpData[pos] = noPositionPlayers[noPosIndex].name;
        noPosIndex++;
      }
    }
    
    // Fill Defense Right (DR_pair1, DR_pair2, DR_pair3)
    const drPositions = ['DR_pair1', 'DR_pair2', 'DR_pair3'];
    for (const pos of drPositions) {
      if (!this.lineUpData[pos] && noPosIndex < noPositionPlayers.length) {
        this.lineUpData[pos] = noPositionPlayers[noPosIndex].name;
        noPosIndex++;
      }
    }
  },
  
  autoFillPowerMode() {
    const { offense, defense, noPosition } = this.getActiveSortedPlayers();
    
    this.lineUpData = {};
    
    // Calculate PP and BP using the new function
    this.calculateSpecialTeams();
    
    // === BALANCED LINIEN ===
    // OL/OR 1-4
    if (offense[0]) this.lineUpData['OL_line1'] = offense[0].name;
    if (offense[1]) this.lineUpData['OR_line1'] = offense[1].name;
    if (offense[2]) this.lineUpData['OL_line2'] = offense[2].name;
    if (offense[3]) this.lineUpData['OR_line2'] = offense[3].name;
    if (offense[4]) this.lineUpData['OL_line3'] = offense[4].name;
    if (offense[5]) this.lineUpData['OR_line3'] = offense[5].name;
    if (offense[6]) this.lineUpData['OL_line4'] = offense[6].name;
    if (offense[7]) this.lineUpData['OR_line4'] = offense[7].name;
    
    // Defense Pairs 1-3
    if (defense[0]) this.lineUpData['DL_pair1'] = defense[0].name;
    if (defense[1]) this.lineUpData['DR_pair1'] = defense[1].name;
    if (defense[2]) this.lineUpData['DL_pair2'] = defense[2].name;
    if (defense[3]) this.lineUpData['DR_pair2'] = defense[3].name;
    if (defense[4]) this.lineUpData['DL_pair3'] = defense[4].name;
    if (defense[5]) this.lineUpData['DR_pair3'] = defense[5].name;
    
    // Fill remaining spots with players without positions
    this.fillRemainingWithNoPositionPlayers(noPosition);
    
    this.saveData();
  },
  
  autoFillNormalMode() {
    const { offense, defense, noPosition } = this.getActiveSortedPlayers();
    
    this.lineUpData = {};
    
    // === OFFENSE VERTEILUNG (ausgeglichen) ===
    if (offense.length >= 4) {
      if (offense[0]) this.lineUpData['OL_line1'] = offense[0].name;
      if (offense[3]) this.lineUpData['OR_line1'] = offense[3].name;
      if (offense[1]) this.lineUpData['OL_line2'] = offense[1].name;
      if (offense[2]) this.lineUpData['OR_line2'] = offense[2].name;
      if (offense[4]) this.lineUpData['OL_line3'] = offense[4].name;
      if (offense[5]) this.lineUpData['OR_line3'] = offense[5].name;
      if (offense[6]) this.lineUpData['OL_line4'] = offense[6].name;
      if (offense[7]) this.lineUpData['OR_line4'] = offense[7].name;
    } else {
      const nO = offense.length;
      const halfO = Math.ceil(nO / 2);
      for (let i = 0; i < halfO; i++) {
        const left = offense[i];
        const right = offense[nO - 1 - i];
        if (left && i < 4) this.lineUpData[`OL_line${i + 1}`] = left.name;
        if (right && right !== left && i < 4) this.lineUpData[`OR_line${i + 1}`] = right.name;
      }
    }
    
    // === VERTEIDIGER VERTEILUNG (ausgeglichen) ===
    if (defense.length >= 6) {
      if (defense[0]) this.lineUpData['DL_pair1'] = defense[0].name;
      if (defense[3]) this.lineUpData['DR_pair1'] = defense[3].name;
      if (defense[1]) this.lineUpData['DL_pair2'] = defense[1].name;
      if (defense[4]) this.lineUpData['DR_pair2'] = defense[4].name;
      if (defense[2]) this.lineUpData['DL_pair3'] = defense[2].name;
      if (defense[5]) this.lineUpData['DR_pair3'] = defense[5].name;
    } else {
      const nD = defense.length;
      const halfD = Math.ceil(nD / 2);
      for (let i = 0; i < halfD; i++) {
        const left = defense[i];
        const right = defense[nD - 1 - i];
        if (left && i < 3) this.lineUpData[`DL_pair${i + 1}`] = left.name;
        if (right && right !== left && i < 3) this.lineUpData[`DR_pair${i + 1}`] = right.name;
      }
    }
    
    // Fill remaining spots with players without positions
    this.fillRemainingWithNoPositionPlayers(noPosition);
    
    // === SPECIAL TEAMS (PP + BP) ===
    this.calculateSpecialTeams();
    
    this.saveData();
  },
  
  getPlayersWithMVPPoints() {
    const currentTeamId = App.helpers.getCurrentTeamId();
    const savedPlayersKey = `playerSelectionData_${currentTeamId}`;
    
    let players = [];
    try {
      const savedPlayers = JSON.parse(AppStorage.getItem(savedPlayersKey) || "[]");
      // Modified to NOT filter out players without positions
      players = savedPlayers.filter(p => p.active && p.name && p.name.trim() !== "");
    } catch (e) {
      players = [];
    }
    
    // Calculate MVP points for each player
    const playersWithMVP = players.map(player => {
      const seasonData = App.data.seasonData?.[player.name];
      let mvpPoints = 0;
      
      if (seasonData) {
        const games = Number(seasonData.games || 0);
        const goals = Number(seasonData.goals || 0);
        const assists = Number(seasonData.assists || 0);
        const plusMinus = Number(seasonData.plusMinus || 0);
        const shots = Number(seasonData.shots || 0);
        const penalty = Number(seasonData.penaltys || 0);
        const timeSeconds = Number(seasonData.timeSeconds || 0);
        const shotsForOnIce = Number(seasonData.shotsForOnIce || 0);
        const shotsAgainstOnIce = Number(seasonData.shotsAgainstOnIce || 0);
        
        const avgPlusMinus = games ? (plusMinus / games) : 0;
        const shotsPerGame = games ? (shots / games) : 0;
        const goalsPerGame = games ? (goals / games) : 0;
        const assistsPerGame = games ? (assists / games) : 0;
        const penaltyPerGame = games ? (penalty / games) : 0;
        const minutes = timeSeconds / 60;
        const sfPerMin = minutes > 0 ? (shotsForOnIce / minutes) : 0;
        const saPerMin = minutes > 0 ? (shotsAgainstOnIce / minutes) : 0;
        
        // Get goal value
        let goalValue = 0;
        try {
          if (App.goalValue && typeof App.goalValue.computeValueForPlayer === "function") {
            goalValue = App.goalValue.computeValueForPlayer(player.name) ?? Number(seasonData.goalValue || 0);
          } else {
            goalValue = Number(seasonData.goalValue || 0);
          }
        } catch (e) {
          goalValue = Number(seasonData.goalValue || 0);
        }
        const gvNum = Number(goalValue || 0);
        
        // Calculate MVP points using the same formula as season-table.js
        mvpPoints = (
          (assistsPerGame * 8) +
          (avgPlusMinus * 0.5) +
          (shotsPerGame * 0.5) +
          (goalsPerGame + (games ? (gvNum / games) * 10 : 0)) -
          (penaltyPerGame * 1.2) +
          (sfPerMin * 1.0) -
          (saPerMin * 1.0)
        );
      }
      
      return {
        name: player.name,
        number: player.number,
        position: player.position,
        mvpPoints: mvpPoints
      };
    });
    
    return playersWithMVP;
  },
  
  changeLineMode() {
    // Aktuelle Aufstellung für den aktuellen Modus speichern
    this.saveDataForMode(this.currentMode);
    
    // Zum nächsten Modus wechseln
    const currentIndex = this.modes.indexOf(this.currentMode);
    const nextIndex = (currentIndex + 1) % this.modes.length;
    this.currentMode = this.modes[nextIndex];
    
    // Modus-Anzeige aktualisieren (ruft auch updateModeColors() auf)
    this.updateModeDisplay();
    
    // Aufstellung für den neuen Modus laden/generieren
    if (this.currentMode === 'power') {
      this.autoFillPowerMode(); // Immer neu generieren
    } else if (this.currentMode === 'normal') {
      this.autoFillNormalMode(); // NEU: Immer neu generieren wie Power-Modus
    } else {
      this.loadDataForMode(this.currentMode); // Gespeicherte laden
    }
    
    // Optional: Aufstellung basierend auf Modus anpassen
    this.render();
  },
  
  updateModeDisplay() {
    const modeLabel = document.getElementById('lineupModeLabel');
    if (modeLabel) {
      const modeNames = {
        'normal': 'BALANCED',
        'power': 'POWER',
        'manuell': 'MANUELL'
      };
      modeLabel.textContent = modeNames[this.currentMode];
    }
    this.updateModeColors(); // Farben aktualisieren!
  },
  
  updateModeColors() {
    const colors = {
      'normal': { bg: '#FFD400', text: '#000000' },
      'power': { bg: '#FF6A00', text: '#ffffff' },
      'manuell': { bg: '#FFEEA5', text: '#000000' }
    };
    
    const config = colors[this.currentMode];
    
    // Change Line Button Farbe ändern
    const changeLineBtn = document.getElementById('lineUpChangeLineBtn');
    if (changeLineBtn) {
      changeLineBtn.style.backgroundColor = config.bg;
      changeLineBtn.style.color = config.text;
    }
    
    // Modus-Label Farbe ändern
    const modeLabel = document.getElementById('lineupModeLabel');
    if (modeLabel) {
      modeLabel.style.color = config.bg;
      modeLabel.style.webkitTextFillColor = config.bg;
      modeLabel.style.background = 'none';
    }
    
    // Box Play Title Farbe ändern
    const boxPlayTitle = document.querySelector('.lineup-boxplay .lineup-section-title');
    if (boxPlayTitle) {
      boxPlayTitle.style.color = config.bg;
    }
    
    // Power Play Title Farbe ändern
    const powerPlayTitle = document.querySelector('.lineup-powerplay .lineup-section-title');
    if (powerPlayTitle) {
      powerPlayTitle.style.color = config.bg;
    }
  },
  
  updatePlayerOutButton() {
    const btn = document.querySelector('#lineUpPage .lineup-player-out-btn');
    if (!btn) return;
    
    const outCount = this.playersOut.length;
    
    if (outCount > 0) {
      btn.textContent = `Player out (${outCount})`;
      btn.classList.add('has-players-out');
    } else {
      btn.textContent = 'Player out'; // Kein roter Punkt mehr!
      btn.classList.remove('has-players-out');
    }
  },
  
  exportPDF() {
    const container = document.getElementById("lineUpContainer");
    const modeLabel = document.getElementById("lineupModeLabel");
    const modeName = modeLabel ? modeLabel.textContent : this.currentMode.toUpperCase();
    
    if (!container) {
      console.error("Line up container not found");
      return;
    }
    
    // Check if libraries are loaded
    if (typeof html2canvas === 'undefined') {
      console.error("html2canvas is not loaded");
      alert("Export library not loaded. Please refresh the page and try again.");
      return;
    }
    
    if (typeof jspdf === 'undefined' && typeof window.jspdf === 'undefined') {
      console.error("jsPDF is not loaded");
      alert("PDF library not loaded. Please refresh the page and try again.");
      return;
    }
    
    // Show loading indicator (optional)
    console.log("Generating PDF...");
    
    // Temporär alle Boxen auf weiß setzen für den Export
    const lineupLines = container.querySelectorAll('.lineup-line');
    const originalBackgrounds = [];
    
    lineupLines.forEach((line, index) => {
      originalBackgrounds[index] = line.style.backgroundColor;
      line.style.backgroundColor = '#ffffff';
    });
    
    // Auch die Sections (Forwards, Defense, etc.)
    const lineupSections = container.querySelectorAll('.lineup-section');
    const originalSectionBgs = [];
    
    lineupSections.forEach((section, index) => {
      originalSectionBgs[index] = section.style.backgroundColor;
      section.style.backgroundColor = '#ffffff';
    });
    
    // Auch Defense-Pairs
    const lineupPairs = container.querySelectorAll('.lineup-defense-pair');
    const originalPairBgs = [];
    
    lineupPairs.forEach((pair, index) => {
      originalPairBgs[index] = pair.style.backgroundColor;
      pair.style.backgroundColor = '#ffffff';
    });
    
    // Auch Formations (Box Play und Power Play)
    const lineupFormations = container.querySelectorAll('.lineup-formation');
    const originalFormationBgs = [];
    
    lineupFormations.forEach((formation, index) => {
      originalFormationBgs[index] = formation.style.backgroundColor;
      formation.style.backgroundColor = '#ffffff';
    });
    
    // Temporarily force landscape layout for PDF capture (invisible to user)
    const originalContainerWidth = container.style.width;
    const originalContainerPosition = container.style.position;
    const originalContainerLeft = container.style.left;

    const specialTeams = container.querySelector('.lineup-special-teams');
    const originalSpecialTeamsFlexDirection = specialTeams ? specialTeams.style.flexDirection : '';

    const lineupPositions = container.querySelectorAll('.lineup-position');
    const originalPositionStyles = Array.from(lineupPositions).map(pos => ({
      width: pos.style.width,
      minWidth: pos.style.minWidth,
      maxWidth: pos.style.maxWidth
    }));

    container.style.width = '1200px';
    container.style.position = 'absolute';
    container.style.left = '-9999px';
    if (specialTeams) specialTeams.style.flexDirection = 'row';
    lineupPositions.forEach(pos => {
      pos.style.width = '180px';
      pos.style.minWidth = '180px';
      pos.style.maxWidth = '180px';
    });

    // Capture the lineup container as image
    html2canvas(container, {
      scale: 2,
      backgroundColor: '#ffffff',
      logging: false
    }).then(canvas => {
      try {
        // Get jsPDF from the global scope
        const { jsPDF } = window.jspdf;
        
        // Create PDF in landscape mode
        const pdf = new jsPDF({
          orientation: 'landscape',
          unit: 'mm',
          format: 'a4'
        });
        
        // Guard against division by zero
        if (canvas.width === 0 || canvas.height === 0) {
          throw new Error("Canvas has invalid dimensions");
        }
        
        // Calculate dimensions to fit the image on the page
        const pageWidth = 297; // A4 landscape width in mm
        const pageHeight = 210; // A4 landscape height in mm
        const titleHeight = 20; // Space reserved for title
        const availableHeight = pageHeight - titleHeight - 10; // 10mm bottom margin
        
        // Calculate scaling to fit both width and height
        let imgWidth = pageWidth;
        let imgHeight = (canvas.height * pageWidth) / canvas.width;
        
        // If height exceeds available space, scale down further
        if (imgHeight > availableHeight) {
          imgHeight = availableHeight;
          imgWidth = (canvas.width * availableHeight) / canvas.height;
        }
        
        // Center the image horizontally if it's narrower than the page
        const xOffset = (pageWidth - imgWidth) / 2;
        
        // Add title
        pdf.setFontSize(16);
        pdf.text(`LINE UP - ${modeName}`, pageWidth / 2, 15, { align: 'center' });
        
        // Add the image to PDF
        const imgData = canvas.toDataURL('image/png');
        pdf.addImage(imgData, 'PNG', xOffset, titleHeight, imgWidth, imgHeight);
        
        // Generate filename with mode and date - sanitize mode name
        const date = App.helpers.getCurrentDateString();
        const sanitizedMode = App.helpers.sanitizeFilename(modeName);
        const filename = `lineup_${sanitizedMode}_${date}.pdf`;
        
        // Save the PDF
        pdf.save(filename);
        
        console.log("PDF export completed:", filename);
      } catch (error) {
        console.error("Error generating PDF:", error);
        alert("Error generating PDF: " + error.message);
      } finally {
        // Nach dem Export die Original-Farben wiederherstellen
        lineupLines.forEach((line, index) => {
          line.style.backgroundColor = originalBackgrounds[index] || '';
        });
        lineupSections.forEach((section, index) => {
          section.style.backgroundColor = originalSectionBgs[index] || '';
        });
        lineupPairs.forEach((pair, index) => {
          pair.style.backgroundColor = originalPairBgs[index] || '';
        });
        lineupFormations.forEach((formation, index) => {
          formation.style.backgroundColor = originalFormationBgs[index] || '';
        });
        // Restore landscape layout overrides
        container.style.width = originalContainerWidth;
        container.style.position = originalContainerPosition;
        container.style.left = originalContainerLeft;
        if (specialTeams) specialTeams.style.flexDirection = originalSpecialTeamsFlexDirection;
        lineupPositions.forEach((pos, index) => {
          pos.style.width = originalPositionStyles[index].width;
          pos.style.minWidth = originalPositionStyles[index].minWidth;
          pos.style.maxWidth = originalPositionStyles[index].maxWidth;
        });
      }
    }).catch(error => {
      console.error("Error capturing lineup:", error);
      alert("Error capturing lineup: " + error.message);
      
      // Bei Fehler auch Original-Farben wiederherstellen
      lineupLines.forEach((line, index) => {
        line.style.backgroundColor = originalBackgrounds[index] || '';
      });
      lineupSections.forEach((section, index) => {
        section.style.backgroundColor = originalSectionBgs[index] || '';
      });
      lineupPairs.forEach((pair, index) => {
        pair.style.backgroundColor = originalPairBgs[index] || '';
      });
      lineupFormations.forEach((formation, index) => {
        formation.style.backgroundColor = originalFormationBgs[index] || '';
      });
      // Restore landscape layout overrides
      container.style.width = originalContainerWidth;
      container.style.position = originalContainerPosition;
      container.style.left = originalContainerLeft;
      if (specialTeams) specialTeams.style.flexDirection = originalSpecialTeamsFlexDirection;
      lineupPositions.forEach((pos, index) => {
        pos.style.width = originalPositionStyles[index].width;
        pos.style.minWidth = originalPositionStyles[index].minWidth;
        pos.style.maxWidth = originalPositionStyles[index].maxWidth;
      });
    });
  }
};
