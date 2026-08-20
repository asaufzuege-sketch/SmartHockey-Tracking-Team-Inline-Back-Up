
App.goalMap = {
  timeTrackingBox: null,
  playerFilter: null,
  timeTrackingInitialized: false, // Flag to prevent duplicate initialization
  playerFilterInitialized: false, // Flag to prevent duplicate player filter event listeners
  goalieFilterInitialized: false, // Flag to prevent duplicate goalie filter event listeners
  VERTICAL_SPLIT_THRESHOLD: 50, // y-percent threshold for green (top) vs red (bottom) half
  WORKFLOW_STEP_FIELD: 0, // First step: click in field
  WORKFLOW_STEP_GOAL: 1, // Second step: click in goal
  WORKFLOW_STEP_TIME: 2, // Third step: click time button
  AUTO_NAVIGATION_DELAY_MS: 300, // Delay before auto-navigating after workflow completion
  MARKER_POSITION_TOLERANCE: 0.01, // Tolerance for marker position comparison (absolute percentage points)
  
  // Helper: Get players from playerSelectionData storage
  getPlayersFromStorage() {
    const teamId = App.helpers.getCurrentTeamId();
    const savedPlayersKey = `playerSelectionData_${teamId}`;
    let allPlayers = [];
    try {
      allPlayers = JSON.parse(AppStorage.getItem(savedPlayersKey) || "[]");
    } catch (e) {
      allPlayers = [];
    }
    // Nur aktive Spieler mit Namen zurückgeben
    const activePlayers = allPlayers.filter(p => p.active && p.name && p.name.trim() !== "");
    
    // Fallback auf App.data.selectedPlayers wenn keine Daten
    if (activePlayers.length === 0 && App.data.selectedPlayers && App.data.selectedPlayers.length > 0) {
      return App.data.selectedPlayers.map(p => ({
        number: p.num || "",
        name: p.name,
        position: p.position || "",
        active: true
      }));
    }
    
    return activePlayers;
  },
  
  // Time mode configurations
  timeModeConfigs: {
    '3x20': {
      periods: 3,
      buttonsPerPeriod: 4,
      periodDuration: 20,
      intervalMinutes: 5,
      labels: ['19 - 15', '14 - 10', '9 - 5', '4 - 0']
    },
    '2x25': {
      periods: 2,
      buttonsPerPeriod: 5,
      periodDuration: 25,
      intervalMinutes: 5,
      labels: ['24 - 20', '19 - 15', '14 - 10', '9 - 5', '4 - 0']
    },
    '4x15': {
      periods: 4,
      buttonsPerPeriod: 3,
      periodDuration: 15,
      intervalMinutes: 5,
      labels: ['14 - 10', '9 - 5', '4 - 0']
    },
    '2x30': {
      periods: 2,
      buttonsPerPeriod: 6,
      periodDuration: 30,
      intervalMinutes: 5,
      labels: ['29 - 25', '24 - 20', '19 - 15', '14 - 10', '9 - 5', '4 - 0']
    }
  },
  
  // Render TimeBox with the selected mode
  renderTimeBox(mode) {
    if (!this.timeTrackingBox) return;
    
    const config = this.timeModeConfigs[mode];
    if (!config) {
      console.error('[Goal Map] Invalid time mode:', mode);
      return;
    }
    
    console.log('[Goal Map] Rendering TimeBox with mode:', mode, config);
    
    // Clear existing content
    this.timeTrackingBox.innerHTML = '';
    
    // Generate periods
    for (let p = 1; p <= config.periods; p++) {
      const periodDiv = document.createElement('div');
      periodDiv.className = 'period';
      periodDiv.dataset.period = `p${p}`;
      
      // Period title
      const titleDiv = document.createElement('div');
      titleDiv.className = 'period-title';
      const periodNames = ['1st', '2nd', '3rd', '4th'];
      titleDiv.textContent = p <= periodNames.length ? `${periodNames[p-1]} Period` : `Period ${p}`;
      periodDiv.appendChild(titleDiv);
      
      // Period content container (flexbox row)
      const contentDiv = document.createElement('div');
      contentDiv.className = 'period-content';
      
      // Create time columns (ordered by time descending: left to right)
      for (let i = 0; i < config.buttonsPerPeriod; i++) {
        const columnDiv = document.createElement('div');
        columnDiv.className = 'time-column';
        
        // Top button (scored goals - green)
        const topBtn = document.createElement('button');
        topBtn.className = 'time-btn scored';
        topBtn.textContent = '0';
        columnDiv.appendChild(topBtn);
        
        // Time label (middle)
        const labelSpan = document.createElement('span');
        labelSpan.className = 'time-label';
        labelSpan.textContent = config.labels[i];
        columnDiv.appendChild(labelSpan);
        
        // Bottom button (conceded goals - red)
        const bottomBtn = document.createElement('button');
        bottomBtn.className = 'time-btn conceded';
        bottomBtn.textContent = '0';
        columnDiv.appendChild(bottomBtn);
        
        contentDiv.appendChild(columnDiv);
      }
      
      periodDiv.appendChild(contentDiv);
      this.timeTrackingBox.appendChild(periodDiv);
    }
    
    // Reset initialization flag to force re-initialization
    this.timeTrackingInitialized = false;
    
    // Re-initialize time tracking with new structure
    this.initTimeTracking();
  },
  
  // Get the current time mode
  getCurrentTimeMode() {
    const teamId = App.helpers.getCurrentTeamId();
    const savedMode = AppStorage.getItem(`goalMapTimeMode_${teamId}`);
    return savedMode || '3x20'; // Default to 3x20
  },
  
  // Save the current time mode
  saveCurrentTimeMode(mode) {
    const teamId = App.helpers.getCurrentTeamId();
    AppStorage.setItem(`goalMapTimeMode_${teamId}`, mode);
  },
  
  // Initialize time mode selector
  initTimeModeSelector() {
    const timeModeSelect = document.getElementById('timeModeSelect');
    if (!timeModeSelect) return;
    
    // Restore saved mode
    const savedMode = this.getCurrentTimeMode();
    
    // If a saved mode exists, set it as the selected value
    if (savedMode) {
      timeModeSelect.value = savedMode;
    }
    
    // Render initial TimeBox with saved mode
    this.renderTimeBox(savedMode);
    
    // Add change event listener (remove old listener first)
    const newSelect = timeModeSelect.cloneNode(true);
    timeModeSelect.parentNode.replaceChild(newSelect, timeModeSelect);
    
    newSelect.addEventListener('change', (e) => {
      const newMode = e.target.value;
      
      // Skip if "Time Mode" placeholder is selected
      if (!newMode) {
        return;
      }
      
      console.log('[Goal Map] Time mode changed to:', newMode);
      
      // Confirm with user before changing (data might be lost)
      if (confirm('Changing the time mode will reset the TimeBox data. Continue?')) {
        // Clear time tracking data for current team
        const teamId = App.helpers.getCurrentTeamId();
        AppStorage.removeItem(`timeData_${teamId}`);
        AppStorage.removeItem(`timeDataWithPlayers_${teamId}`);
        AppStorage.removeItem(`goalMapMarkers_${teamId}`);
        
        // Also remove existing DOM markers since they belong to the old time mode
        document.querySelectorAll("#torbildPage .marker-dot").forEach(d => d.remove());
        
        // Save new mode
        this.saveCurrentTimeMode(newMode);
        
        // Render new TimeBox
        this.renderTimeBox(newMode);
      } else {
        // Restore previous selection
        e.target.value = this.getCurrentTimeMode();
      }
    });
  },
  
  // Restore time mode selector value (called when page is shown)
  restoreTimeModeSelector() {
    const timeModeSelect = document.getElementById('timeModeSelect');
    if (!timeModeSelect) return;
    
    const savedMode = this.getCurrentTimeMode();
    if (timeModeSelect.value !== savedMode) {
      timeModeSelect.value = savedMode;
    }
  },
  
  init() {
    this.timeTrackingBox = document.getElementById("timeTrackingBox");
    
    // Event Listener für Export (speichert Marker + Timeboxen + Spielerinfos)
    document.getElementById("exportGoalMapBtn")?.addEventListener("click", () => {
      this.exportGoalMap();
    });
    
    // Reset Button (nur Goal Map)
    document.getElementById("resetTorbildBtn")?.addEventListener("click", () => {
      this.reset();
    });
    
    // Marker Handler für Goal Map Boxen
    this.attachMarkerHandlers();
    
    // Initialize time mode selector and render initial TimeBox
    this.initTimeModeSelector();
    
    // Time Tracking initialisieren (916‑Logik mit Spielerzuordnung)
    this.initTimeTracking();
    
    // Player Filter initialisieren
    this.initPlayerFilter();
    
    // Refresh goalie filter to update with current players from Player Selection
    this.refreshGoalieFilter();
    
    // Restore saved filter and goalie state
    this.restoreFilterState();
    
    // Restore markers from localStorage
    this.restoreMarkers();
    
    // Apply both filters independently at the end (after markers are restored)
    this.applyPlayerFilter();  // Filter green zone
    
    // Reapply goalie filter after markers are restored
    this.reapplyGoalieFilter();
    
    // Add window resize listener to reposition markers (with cleanup)
    if (this.resizeListener) {
      window.removeEventListener("resize", this.resizeListener);
    }
    
    this.resizeListener = () => {
      // Debounce resize events
      clearTimeout(this.resizeTimeout);
      this.resizeTimeout = setTimeout(() => {
        if (App.markerHandler && typeof App.markerHandler.repositionMarkers === 'function') {
          App.markerHandler.repositionMarkers();
        }
      }, 100);
    };
    window.addEventListener("resize", this.resizeListener);
    
    // Initial repositioning after markers are restored
    if (App.markerHandler && typeof App.markerHandler.repositionMarkers === 'function') {
      // Small delay to ensure images are loaded
      setTimeout(() => {
        App.markerHandler.repositionMarkers();
      }, 100);
    }
  },
  
  attachMarkerHandlers() {
    const boxes = document.querySelectorAll(App.selectors.torbildBoxes);
    
    boxes.forEach(box => {
      // KRITISCH: Prüfen ob Event-Listener bereits angehängt wurden
      if (box.dataset.handlersAttached === 'true') {
        return; // Überspringe diese Box
      }
      box.dataset.handlersAttached = 'true'; // Markiere als initialisiert
      
      const img = box.querySelector("img");
      if (!img) return;
      
      box.style.position = box.style.position || "relative";
      App.markerHandler.createImageSampler(img);
      
      let mouseHoldTimer = null;
      let isLong = false;
      let lastMouseUp = 0;
      let lastTouchEnd = 0;
      let lastTouchTime = 0;
      let lastMarkerPlacedTime = 0;  // NEU: Flag für letzten Marker
      
      const getPosFromEvent = (e) => {
        const boxRect = img.getBoundingClientRect();
        const clientX = e.clientX !== undefined ? e.clientX : (e.touches?.[0]?.clientX);
        const clientY = e.clientY !== undefined ? e.clientY : (e.touches?.[0]?.clientY);
        
        const rendered = App.markerHandler.computeRenderedImageRect(img);
        let insideImage = false;
        let xPctImage = 0;
        let yPctImage = 0;
        
        if (rendered) {
          // Strict boundary check - no tolerance to prevent clicks outside image (in black corners)
          insideImage = (
            clientX >= rendered.x &&
            clientX < rendered.x + rendered.width && 
            clientY >= rendered.y &&
            clientY < rendered.y + rendered.height
          );
          if (insideImage) {
            xPctImage = Math.max(0, Math.min(100, ((clientX - rendered.x) / (rendered.width || 1)) * 100));
            yPctImage = Math.max(0, Math.min(100, ((clientY - rendered.y) / (rendered.height || 1)) * 100));
          }
        }
        // If rendered image rect cannot be computed, insideImage remains false
        // which will block the click in placeMarker
        
        return { xPctImage, yPctImage, insideImage };
      };
      
      // Helper function to set zone attribute on last created marker
      const setMarkerZone = (box, zone) => {
        const markers = box.querySelectorAll(".marker-dot");
        const lastMarker = markers[markers.length - 1];
        if (lastMarker) {
          lastMarker.dataset.zone = zone;
        }
      };
      
      const placeMarker = (pos, long, forceGrey = false) => {
        let workflowActive = App.goalMapWorkflow?.active;
        let eventType = App.goalMapWorkflow?.eventType; // 'goal' | 'shot' | null
        let workflowType = App.goalMapWorkflow?.workflowType; // 'scored' | 'conceded' | null
        let isGoalWorkflow = workflowActive && eventType === 'goal';
        let isShotWorkflow = workflowActive && eventType === 'shot';
        let isScoredWorkflow = workflowType === 'scored';
        let isConcededWorkflow = workflowType === 'conceded';
        const neutralGrey = "#444444";
        let currentStep = App.goalMapWorkflow?.collectedPoints?.length || 0;
        
        let pointPlayer = workflowActive
          ? App.goalMapWorkflow.playerName
          : (this.playerFilter || null);
        
        const isGoalBox =
          box.classList.contains("goal-img-box") ||
          box.id === "goalGreenBox" ||
          box.id === "goalRedBox";
        
        if (!pos.insideImage) return;
        
        // ============================================================
        // KRITISCHER FIX: ROTE ZONE SOFORT BEI GOAL-WORKFLOW SPERREN
        // ============================================================
        // 
        // Wenn Goal-Workflow aktiv ist:
        // - workflowType ist noch null → Rote Zone sperren (User muss erst grün wählen)
        // - workflowType ist 'scored' → Rote Zone sperren (grüner Workflow)
        // - workflowType ist 'conceded' → Rote Zone erlaubt (roter Workflow)
        //
        const isRedZone = pos.yPctImage >= this.VERTICAL_SPLIT_THRESHOLD;
        
        if (isGoalWorkflow) {
          // Workflow-Typ noch nicht bestimmt ODER scored (grün) → Rot sperren
          if (!workflowType || workflowType === 'scored') {
            
            // Rote FELD-Zone sperren
            if (box.classList.contains("field-box") && isRedZone) {
              console.log('[Goal Map] RED ZONE BLOCKED - goal workflow active, waiting for green zone click');
              return; // BLOCKIEREN!
            }
            
            // Rotes TOR sperren
            if (box.id === "goalRedBox") {
              console.log('[Goal Map] RED GOAL BLOCKED - goal workflow active');
              return; // BLOCKIEREN!
            }
          }
          
          // ============================================================
          // CONCEDED WORKFLOW: GRÜNE BEREICHE SPERREN
          // ============================================================
          // Während CONCEDED Workflow: Grüne Zone sperren
          if (workflowType === 'conceded') {
            // Grüne FELD-Zone sperren
            if (box.classList.contains("field-box") && !isRedZone) {
              console.log('[Goal Map] GREEN ZONE BLOCKED - conceded workflow active');
              return;
            }
            
            // Grünes TOR sperren
            if (box.id === "goalGreenBox") {
              console.log('[Goal Map] GREEN GOAL BLOCKED - conceded workflow active');
              return;
            }
          }
        }
        // ============================================================
        // ENDE KRITISCHER FIX
        // ============================================================
        
        // Shot Workflow: Only allow clicks in field box (will be handled below)
        if (isShotWorkflow) {
          const isFieldBox = box.classList.contains("field-box");
          if (!isFieldBox) {
            console.log('[Shot Workflow] Please click in the field (green zone)');
            return;
          }
        }
        
        // Opponent Shot Workflow: Only allow clicks in field box (will be handled below)
        if (workflowActive && eventType === 'opponent-shot') {
          const isFieldBox = box.classList.contains("field-box");
          if (!isFieldBox) {
            console.log('[Opponent Shot Workflow] Please click in the field (red zone)');
            return;
          }
        }
        
        // Im Goal-Workflow: Strenge Schritt-Kontrolle
        if (isGoalWorkflow) {
          const isFieldBox = box.classList.contains("field-box");
          const isGreenGoal = box.id === "goalGreenBox";
          const isRedGoal = box.id === "goalRedBox";
          
          // In conceded workflow, do NOT allow clicks in green zone
          if (isFieldBox && isConcededWorkflow && pos.yPctImage < this.VERTICAL_SPLIT_THRESHOLD) {
            console.log('[Goal Workflow] Green zone not allowed in conceded workflow - click in red zone');
            return;
          }
          
          // Schritt 0: NUR Spielfeld erlaubt
          if (currentStep === this.WORKFLOW_STEP_FIELD) {
            if (!isFieldBox) {
              console.log('[Goal Workflow] Step 1: Please click point in field first');
              return; // Blockiere alle anderen Bereiche
            }
            // Detect which half was clicked and set workflow type
            if (isFieldBox && !workflowType) {
              // Use VERTICAL_SPLIT_THRESHOLD: top half (y < 50%) = scored (green), bottom half (y >= 50%) = conceded (red)
              const isRedZone = pos.yPctImage >= this.VERTICAL_SPLIT_THRESHOLD;
              App.goalMapWorkflow.workflowType = isRedZone ? 'conceded' : 'scored';
              console.log(`[Goal Workflow] Detected ${App.goalMapWorkflow.workflowType} workflow at y=${pos.yPctImage}%`);
              
              // Update overlays
              if (App.goalMap && typeof App.goalMap.updatePlayerNameOverlay === 'function') {
                App.goalMap.updatePlayerNameOverlay();
              }
              
              // Goalie should already be set by startGoalMapWorkflow
              // No modal needed here, workflow was started with goalie pre-selected
            }
          }
          // Schritt 1: Nur entsprechendes Tor erlaubt
          else if (currentStep === this.WORKFLOW_STEP_GOAL) {
            if (isScoredWorkflow && !isGreenGoal) {
              console.log('[Goal Workflow] Step 2: Please click point in green goal');
              return;
            }
            if (isConcededWorkflow && !isRedGoal) {
              console.log('[Goal Workflow] Step 2: Please click point in red goal');
              return;
            }
          }
          // Schritt 2: Timebox (wird separat in initTimeTracking behandelt)
          else if (currentStep >= 2) {
            console.log('[Goal Workflow] Step 3: Please click time button');
            return; // Blockiere Spielfeld und Tor komplett
          }
        }
        
        // ROTES TOR: Nur mit Goalie
        if (box.id === "goalRedBox") {
          const activeGoalie = this.getActiveGoalie();
          if (!activeGoalie) {
            alert('Please select a goalie first');
            return;
          }
          // Ohne Workflow oder mit conceded workflow: erlaubt wenn Goalie ausgewählt
          // Im Workflow: Nur in Schritt 1 (nach Feldpunkt) und im conceded workflow erlaubt
          if (workflowActive && (!isConcededWorkflow || currentStep !== this.WORKFLOW_STEP_GOAL)) {
            return;
          }
        }
        
        // TOR-BOXEN: immer Graupunkt
        if (isGoalBox) {
          const sampler = App.markerHandler.createImageSampler(img);
          if (!sampler || !sampler.valid) return;
          
          if (box.id === "goalGreenBox") {
            if (!sampler.isWhiteAt(pos.xPctImage, pos.yPctImage, 180)) return;  // War: 220
          } else if (box.id === "goalRedBox") {
            if (!sampler.isNeutralWhiteAt(pos.xPctImage, pos.yPctImage, 200, 30)) return;  // War: 235, 12
          } else {
            if (!sampler.isWhiteAt(pos.xPctImage, pos.yPctImage, 180)) return;  // War: 220
          }
          
          const color = neutralGrey;
          
          // CRITICAL FIX: For red goal box, use goalie (not field player)
          let playerForGoal = pointPlayer;
          if (box.id === "goalRedBox" && !workflowActive) {
            const activeGoalie = this.getActiveGoalie();
            if (activeGoalie) {
              playerForGoal = activeGoalie.name;
            }
          }
          
          App.markerHandler.createMarkerPercent(
            pos.xPctImage,
            pos.yPctImage,
            color,
            box,
            true,
            playerForGoal
          );
          
          // Set data-zone attribute for goal boxes
          setMarkerZone(box, box.id === 'goalRedBox' ? 'red' : 'green');
          
          this.saveMarkers();
          
          if (workflowActive) {
            App.addGoalMapPoint(
              "goal",
              pos.xPctImage,
              pos.yPctImage,
              color,
              box.id
            );
          }
          return;
        }
        
        // FELD-BOX: grün/rot oder grau je nach Kontext
        if (box.classList.contains("field-box")) {
          // Mobile/Tablet: Validate click is on green or red area (not black corners)
          const sampler = App.markerHandler.createImageSampler(img);
          if (sampler && sampler.valid) {
            const isValidArea = sampler.isGreenOrRedAt(pos.xPctImage, pos.yPctImage);
            if (!isValidArea) {
              console.log('[Field Box] Click blocked: not on green/red area (black corner/edge)');
              return; // Block clicks on black areas
            }
          }
          
          // ROTE ZONE - Ohne Workflow: Goalie-Check erforderlich
          if (!workflowActive && isRedZone) {
            const activeGoalie = this.getActiveGoalie();
            if (!activeGoalie) {
              alert('Please select a goalie first');
              return;
            }
            // Erlaubt wenn Goalie ausgewählt
            console.log('[Goal Map] Red zone allowed - goalie selected');
          }
          
          let color = null;

          // Im Goal-Workflow ist der Feldpunkt immer grau (neutral)
          if (isGoalWorkflow) {
            color = neutralGrey;
          }
          // ========== NEU: MANUELLER CONCEDED WORKFLOW ==========
          // Longpress in ROTER Zone (ohne aktiven Workflow) → Starte manuellen conceded Workflow
          else if (long && isRedZone && !workflowActive) {
            // Prüfe ob Goalie ausgewählt
            const activeGoalie = this.getActiveGoalie();
            if (!activeGoalie) {
              alert('Please select a goalie first');
              return;
            }
            
            color = neutralGrey;  // Grauer Punkt für Gegentor
            
            // Setze den Punkt ZUERST
            App.markerHandler.createMarkerPercent(
              pos.xPctImage,
              pos.yPctImage,
              color,
              box,
              true,
              activeGoalie.name  // Goalie als Spieler zuordnen
            );
            
            // Set data-zone attribute
            setMarkerZone(box, 'red');
            
            this.saveMarkers();
            
            // STARTE MANUELLEN CONCEDED WORKFLOW
            App.goalMapWorkflow = {
              active: true,
              eventType: 'goal',
              workflowType: 'conceded',  // Direkt als conceded setzen!
              playerName: activeGoalie.name,
              collectedPoints: [{
                type: 'field',
                xPct: pos.xPctImage,
                yPct: pos.yPctImage,
                color: color,
                boxId: box.id
              }],
              requiredPoints: 3  // Field, Goal, Time
            };
            
            // Update UI - Grün sperren
            this.updateWorkflowIndicator();
            
            console.log('[Goal Map] Started MANUAL conceded workflow');
            return;  // Wichtig: Return hier, Punkt wurde bereits gesetzt
          }
          // ========== ENDE NEU ==========
          
          // Longpress in ROTER Zone (mit Workflow aktiv) → Grauer Punkt
          else if (long && isRedZone) {
            color = neutralGrey;  // GRAU für Gegentor
          }
          // Longpress in GRÜNER Zone → Grauer Punkt
          else if (long && !isRedZone) {
            color = neutralGrey;
          }
          // Doppelklick (forceGrey) → Grauer Punkt
          else if (forceGrey) {
            color = neutralGrey;
          }
          // Normaler Klick: oben grün, unten rot
          else {
            color = pos.yPctImage > this.VERTICAL_SPLIT_THRESHOLD ? "#ff0000" : "#00ff66";
          }
          
          // SHOT WORKFLOW: Only allow green zone (top half)
          if (workflowActive && eventType === 'shot') {
            if (isRedZone) {
              console.log('[Shot Workflow] Please click in the green zone (top half)');
              return;
            }
            
            // Force green color for shot workflow
            color = "#00ff66";
            
            App.markerHandler.createMarkerPercent(
              pos.xPctImage,
              pos.yPctImage,
              color,
              box,
              true,
              pointPlayer
            );
            
            // Set data-zone attribute for shot workflow
            setMarkerZone(box, 'green');
            
            this.saveMarkers();
            
            // Set workflowType so completeGoalMapWorkflow increments the Shot counter
            App.goalMapWorkflow.workflowType = 'scored';
            
            // Complete shot workflow immediately
            App.addGoalMapPoint(
              "field",
              pos.xPctImage,
              pos.yPctImage,
              color,
              box.id
            );
            // Note: addGoalMapPoint will call completeGoalMapWorkflow which removes overlay
            
            // Auto-navigate back to Game Center after short delay
            setTimeout(() => {
              if (typeof App.showPage === 'function') {
                App.showPage('stats');
              }
            }, App.goalMap.AUTO_NAVIGATION_DELAY_MS);
            
            return;
          }
          
          // OPPONENT SHOT WORKFLOW: Only allow red zone (bottom half)
          if (workflowActive && eventType === 'opponent-shot') {
            if (!isRedZone) {
              console.log('[Opponent Shot Workflow] Please click in the red zone (bottom half)');
              return;
            }
            
            // Force red color for opponent shot workflow
            color = "#ff4c4c";
            
            App.markerHandler.createMarkerPercent(
              pos.xPctImage,
              pos.yPctImage,
              color,
              box,
              true,
              'opponent'
            );
            
            // Set data-zone attribute for opponent shot workflow
            setMarkerZone(box, 'red');
            
            this.saveMarkers();
            
            // Set workflowType to match eventType for opponent-shot workflow
            App.goalMapWorkflow.workflowType = 'opponent-shot';
            
            // Complete opponent shot workflow immediately
            App.addGoalMapPoint(
              "field",
              pos.xPctImage,
              pos.yPctImage,
              color,
              box.id
            );
            
            // Auto-navigate back to Game Center after short delay
            setTimeout(() => {
              if (typeof App.showPage === 'function') {
                App.showPage('stats');
              }
            }, App.goalMap.AUTO_NAVIGATION_DELAY_MS);
            
            return;
          }
          
          // For red zone without workflow: assign goalie name
          // CRITICAL FIX: In red zone, ALWAYS use goalie (not field player filter)
          let playerToAssign = pointPlayer;
          if (isRedZone && !workflowActive) {
            // In red zone without workflow: always use goalie
            const activeGoalie = this.getActiveGoalie();
            if (activeGoalie) {
              playerToAssign = activeGoalie.name;
            }
            // If no goalie selected, pointPlayer stays null or keeps field player value
            // But earlier validation (line ~380) already requires a goalie for red zone, so this is safe
          }
          
          App.markerHandler.createMarkerPercent(
            pos.xPctImage,
            pos.yPctImage,
            color,
            box,
            true,
            playerToAssign
          );
          
          // Set data-zone attribute for normal field point
          setMarkerZone(box, isRedZone ? 'red' : 'green');
          
          this.saveMarkers();
          
          // Auto-Navigation entfernt - killt Workflow-Kontext
          
          if (workflowActive) {
            App.addGoalMapPoint(
              "field",
              pos.xPctImage,
              pos.yPctImage,
              color,
              box.id
            );
          }
        }
      };
      
      // Mouse Events
      img.addEventListener("mousedown", (ev) => {
        isLong = false;
        if (mouseHoldTimer) clearTimeout(mouseHoldTimer);
        mouseHoldTimer = setTimeout(() => {
          isLong = true;
          const pos = getPosFromEvent(ev);
          placeMarker(pos, true);
        }, App.markerHandler.LONG_MARK_MS);
      });
      
      img.addEventListener("mouseup", (ev) => {
        // Ignoriere synthetischen Click nach Touch (Mobile/Tablet)
        if (Date.now() - lastTouchTime < 500) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        
        // NEU: Blockiere wenn kürzlich ein Marker gesetzt wurde
        if (Date.now() - lastMarkerPlacedTime < 500) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        
        if (mouseHoldTimer) {
          clearTimeout(mouseHoldTimer);
          mouseHoldTimer = null;
        }
        const now = Date.now();
        const pos = getPosFromEvent(ev);
        
        if (now - lastMouseUp < 300) {
          lastMarkerPlacedTime = Date.now();  // NEU: Setze Flag VOR placeMarker
          placeMarker(pos, true, true);
          lastMouseUp = 0;
        } else {
          if (!isLong) {
            lastMarkerPlacedTime = Date.now();  // NEU: Setze Flag VOR placeMarker
            placeMarker(pos, false);
          }
          lastMouseUp = now;
        }
        isLong = false;
      });
      
      img.addEventListener("mouseleave", () => {
        if (mouseHoldTimer) {
          clearTimeout(mouseHoldTimer);
          mouseHoldTimer = null;
        }
        isLong = false;
      });
      
      // Touch Events
      img.addEventListener("touchstart", (ev) => {
        ev.preventDefault();      // Prevent default touch behavior (zoom, scroll)
        ev.stopPropagation();     // Stop event bubbling
        isLong = false;
        if (mouseHoldTimer) clearTimeout(mouseHoldTimer);
        mouseHoldTimer = setTimeout(() => {
          isLong = true;
          const touch = ev.touches[0];
          const pos = getPosFromEvent(touch);
          lastMarkerPlacedTime = Date.now();  // NEU: Setze Flag VOR placeMarker
          placeMarker(pos, true);
          if (navigator.vibrate) navigator.vibrate(50);
        }, App.markerHandler.LONG_MARK_MS);
      }, { passive: false });
      
      img.addEventListener("touchend", (ev) => {
        ev.preventDefault();      // Prevent default touch behavior and subsequent click events
        ev.stopPropagation();     // Stop event bubbling to prevent premature navigation
        lastTouchTime = Date.now();  // Store touch timestamp to block synthetic clicks
        
        // NEU: Blockiere wenn kürzlich ein Marker gesetzt wurde (verhindert Doppelmarker)
        if (Date.now() - lastMarkerPlacedTime < 500) {
          return;
        }
        
        if (mouseHoldTimer) {
          clearTimeout(mouseHoldTimer);
          mouseHoldTimer = null;
        }
        const now = Date.now();
        const touch = ev.changedTouches[0];
        const pos = getPosFromEvent(touch);
        
        if (now - lastTouchEnd < 300) {
          lastMarkerPlacedTime = Date.now();  // NEU: Setze Flag VOR placeMarker
          placeMarker(pos, true, true);
          lastTouchEnd = 0;
        } else {
          if (!isLong) {
            lastMarkerPlacedTime = Date.now();  // NEU: Setze Flag VOR placeMarker
            placeMarker(pos, false);
          }
          lastTouchEnd = now;
        }
        isLong = false;
      }, { passive: false });
      
      img.addEventListener("touchcancel", (ev) => {
        ev.preventDefault();      // Prevent default touch behavior
        ev.stopPropagation();     // Stop event bubbling
        if (mouseHoldTimer) {
          clearTimeout(mouseHoldTimer);
          mouseHoldTimer = null;
        }
        isLong = false;
      }, { passive: false });
    });
  },
  
  // Get currently active goalie - simple dropdown check only
  getActiveGoalie() {
    const goalieDropdown = document.getElementById('goalMapGoalieFilter');
    const value = goalieDropdown ? goalieDropdown.value : '';
    // Explicitly check for empty value or "All Goalies"
    if (value && value !== "" && value !== "All Goalies") {
      return { name: value, position: 'G' };
    }
    return null;
  },
  
  // Helper: Check if marker is in GREEN zone (top field half + green goal)
  isGreenZoneMarker(marker, box) {
    // Green goal box = always green zone
    if (box.id === 'goalGreenBox') return true;
    
    // Red goal box = never green zone
    if (box.id === 'goalRedBox') return false;
    
    // For field box: check data-zone attribute first (most reliable)
    if (marker.dataset.zone) {
      return marker.dataset.zone === 'green';
    }
    
    // FALLBACK for old markers without data-zone attribute:
    const color = marker.style.backgroundColor || '';
    
    // Green markers (#00ff66 / rgb(0, 255, 102)) = always green zone
    const isGreenColor = color.includes('0, 255, 102') || color.includes('00ff66') || color === 'rgb(0, 255, 102)';
    if (isGreenColor) {
      return true;
    }
    
    // Grey markers = check position (inverse of red zone check)
    const isGreyColor = color.includes('68, 68, 68') || color.includes('444444') || color === 'rgb(68, 68, 68)';
    if (isGreyColor) {
      const yPctImage = parseFloat(marker.dataset.yPctImage);
      if (!isNaN(yPctImage) && yPctImage > 0) {
        return yPctImage < this.VERTICAL_SPLIT_THRESHOLD;  // < 50% = green zone
      }
      
      const topStr = marker.style.top || '0';
      const top = parseFloat(topStr.replace('%', '')) || 0;
      return top < this.VERTICAL_SPLIT_THRESHOLD;
    }
    
    // Red markers = never green zone
    return false;
  },
  
  // Helper: Check if marker is in RED zone (bottom field half + red goal)
  isRedZoneMarker(marker, box) {
    // Red goal box = always red zone
    if (box.id === 'goalRedBox') return true;
    
    // Green goal box = never red zone
    if (box.id === 'goalGreenBox') return false;
    
    // For field box: check data-zone attribute first (most reliable)
    if (marker.dataset.zone) {
      return marker.dataset.zone === 'red';
    }
    
    // FALLBACK for old markers without data-zone attribute:
    // Check marker color to determine zone
    const color = marker.style.backgroundColor || '';
    
    // Red markers (#ff0000 / rgb(255, 0, 0)) = always red zone (shots)
    const isRedColor = color.includes('255, 0, 0') || color.includes('ff0000') || color === 'rgb(255, 0, 0)';
    if (isRedColor) {
      return true;
    }
    
    // Grey markers (#444444 / rgb(68, 68, 68)) = check position
    const isGreyColor = color.includes('68, 68, 68') || color.includes('444444') || color === 'rgb(68, 68, 68)';
    if (isGreyColor) {
      // Try to get image-relative Y position from data attribute
      const yPctImage = parseFloat(marker.dataset.yPctImage);
      if (!isNaN(yPctImage) && yPctImage > 0) {
        return yPctImage >= this.VERTICAL_SPLIT_THRESHOLD;  // >= 50% = red zone
      }
      
      // Last resort: use style.top (box-relative, less accurate but better than nothing)
      const topStr = marker.style.top || '0';
      const top = parseFloat(topStr.replace('%', '')) || 0;
      return top >= this.VERTICAL_SPLIT_THRESHOLD;
    }
    
    // Green markers = never red zone
    return false;
  },
  
  // Update goalie button title to show neon-pulse when active
  updateGoalieButtonTitle() {
    const goalieFilterSelect = document.getElementById("goalMapGoalieFilter");
    if (!goalieFilterSelect) return;
    
    // KRITISCH: Prüfe ob ein ECHTER Goalie ausgewählt ist (nicht "All Goalies")
    const selectedValue = goalieFilterSelect.value;
    const hasActiveGoalie = selectedValue && selectedValue !== "" && selectedValue !== "All Goalies";
    
    if (hasActiveGoalie) {
      goalieFilterSelect.classList.add("active");
    } else {
      goalieFilterSelect.classList.remove("active");
    }
  },
  
  // Show goalie name overlay - TRANSPARENT text only, no background
  showGoalieNameOverlay(goalieName) {
    // Remove old overlays
    document.querySelectorAll('.goalie-name-overlay, .goalie-name-goal').forEach(el => el.remove());
    
    if (!goalieName) return;
    
    // Extract last name
    const lastName = goalieName.split(' ').pop().toUpperCase();
    
    // Overlay in field (red half) - TRANSPARENT
    const fieldBox = document.getElementById('fieldBox');
    if (fieldBox) {
      const overlay = document.createElement('div');
      overlay.className = 'goalie-name-overlay';
      overlay.textContent = lastName;
      overlay.style.cssText = `
        position: absolute;
        bottom: 25%;
        left: 50%;
        transform: translateX(-50%);
        font-size: 3rem;
        font-weight: bold;
        color: rgba(255, 0, 0, 0.15);
        pointer-events: none;
        z-index: 5;
        text-transform: uppercase;
        letter-spacing: 0.2em;
      `;
      fieldBox.appendChild(overlay);
    }
    
    // Overlay in red goal - TRANSPARENT
    const goalRedBox = document.getElementById('goalRedBox');
    if (goalRedBox) {
      const overlay = document.createElement('div');
      overlay.className = 'goalie-name-goal';
      overlay.textContent = lastName;
      overlay.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        font-size: 1.5rem;
        font-weight: bold;
        color: rgba(255, 0, 0, 0.2);
        pointer-events: none;
        z-index: 5;
        text-transform: uppercase;
      `;
      goalRedBox.appendChild(overlay);
    }
  },
  
  // Update goalie name overlay
  updateGoalieNameOverlay() {
    const goalie = this.getActiveGoalie();
    
    if (goalie && goalie.name) {
      // If goalie is set, show overlay
      this.showGoalieNameOverlay(goalie.name);
    } else {
      // If no goalie, remove overlays
      document.querySelectorAll('.goalie-name-overlay, .goalie-name-goal').forEach(el => el.remove());
    }
  },
  
  // Show player name overlay in GREEN field area during scored workflow
  showPlayerNameOverlay(playerName) {
    // Remove old player overlays
    document.querySelectorAll('.player-name-overlay').forEach(el => el.remove());
    
    if (!playerName) return;
    
    // Extract last name
    const lastName = playerName.split(' ').pop().toUpperCase();
    
    // Overlay in field (GREEN half - top) - TRANSPARENT
    const fieldBox = document.getElementById('fieldBox');
    if (fieldBox) {
      const overlay = document.createElement('div');
      overlay.className = 'player-name-overlay';
      overlay.textContent = lastName;
      overlay.style.cssText = `
        position: absolute;
        top: 25%;
        left: 50%;
        transform: translateX(-50%);
        font-size: 3rem;
        font-weight: bold;
        color: rgba(0, 255, 102, 0.15);
        pointer-events: none;
        z-index: 5;
        text-transform: uppercase;
        letter-spacing: 0.2em;
      `;
      fieldBox.appendChild(overlay);
    }
  },
  
  // Update player name overlay based on workflow state
  updatePlayerNameOverlay() {
    const workflow = App.goalMapWorkflow;
    
    if (workflow?.active && workflow?.playerName) {
      // Show player name for shot workflow OR scored goal workflow
      if (workflow.eventType === 'shot' || 
          (workflow.eventType === 'goal' && workflow.workflowType === 'scored')) {
        this.showPlayerNameOverlay(workflow.playerName);
      } else {
        // For other workflows (conceded), remove player overlays
        document.querySelectorAll('.player-name-overlay').forEach(el => el.remove());
      }
    } else {
      // If no workflow, remove overlays
      document.querySelectorAll('.player-name-overlay').forEach(el => el.remove());
    }
  },
  
  // Restore filter state from localStorage
  restoreFilterState() {
    const teamId = App.helpers.getCurrentTeamId();
    const savedFilter = AppStorage.getItem(`goalMapPlayerFilter_${teamId}`);
    if (savedFilter) {
      this.playerFilter = savedFilter;
      const filterSelect = document.getElementById("goalMapPlayerFilter");
      if (filterSelect) {
        filterSelect.value = savedFilter;
      }
      this.applyPlayerFilter();
    }
    
    // Goalie filter state is restored by refreshGoalieFilter() - no need to duplicate here
    // Just ensure the UI overlays are updated
    this.updateGoalieButtonTitle();
    this.updateGoalieNameOverlay();
  },
  
  // Save all markers to localStorage
  saveMarkers() {
    const boxes = Array.from(document.querySelectorAll(App.selectors.torbildBoxes));
    const allMarkers = boxes.map(box => {
      const markers = [];
      box.querySelectorAll(".marker-dot").forEach(dot => {
        // Save image-relative coordinates (from data attributes)
        const xPctImage = parseFloat(dot.dataset.xPctImage) || 0;
        const yPctImage = parseFloat(dot.dataset.yPctImage) || 0;
        const bg = dot.style.backgroundColor || "";
        const playerName = dot.dataset.player || null;
        const zone = dot.dataset.zone || null;
        markers.push({ xPct: xPctImage, yPct: yPctImage, color: bg, player: playerName, zone: zone });
      });
      return markers;
    });
    
    const teamId = App.helpers.getCurrentTeamId();
    AppStorage.setItem(`goalMapMarkers_${teamId}`, JSON.stringify(allMarkers));
  },
  
  // Restore markers from localStorage
  restoreMarkers() {
    const teamId = App.helpers.getCurrentTeamId();
    const allMarkers = App.helpers.safeJSONParse(`goalMapMarkers_${teamId}`, null);
    if (!allMarkers) return;
    const boxes = Array.from(document.querySelectorAll(App.selectors.torbildBoxes));
    
    // Clear existing markers first to avoid duplicates (idempotent operation)
    boxes.forEach(box => {
      box.querySelectorAll(".marker-dot").forEach(dot => dot.remove());
    });
    
    allMarkers.forEach((markers, boxIndex) => {
      if (boxIndex >= boxes.length) return;
      const box = boxes[boxIndex];
      
      markers.forEach(marker => {
        // Skip markers with invalid coordinates (0, 0, undefined, null, or very small values)
        if (!marker.xPct || !marker.yPct || 
            marker.xPct < 0.1 || marker.yPct < 0.1 ||
            isNaN(marker.xPct) || isNaN(marker.yPct)) {
          console.warn('[Goal Map] Skipping marker with invalid coordinates:', marker);
          return;
        }
        
        App.markerHandler.createMarkerPercent(
          marker.xPct,
          marker.yPct,
          marker.color,
          box,
          true,
          marker.player
        );
        
        // Get the marker we just created (it's the last one in the box)
        const dots = box.querySelectorAll(".marker-dot");
        const lastDot = dots[dots.length - 1];
        
        if (!lastDot) return; // Safety check
        
        // Restore zone attribute or migrate old markers
        if (marker.zone) {
          // Marker has zone attribute - restore it
          lastDot.dataset.zone = marker.zone;
        } else {
          // Migration: Calculate zone for old markers without zone attribute
          if (box.id === 'goalRedBox') {
            lastDot.dataset.zone = 'red';
          } else if (box.id === 'goalGreenBox') {
            lastDot.dataset.zone = 'green';
          } else if (box.classList.contains('field-box')) {
            // For field box: use saved yPct (image coordinates) if available
            if (marker.yPct && marker.yPct > 0) {
              lastDot.dataset.zone = marker.yPct >= this.VERTICAL_SPLIT_THRESHOLD ? 'red' : 'green';
            } else {
              // Fallback: calculate from rendered position
              const topStr = lastDot.style.top || '0';
              const top = parseFloat(topStr.replace('%', '')) || 0;
              lastDot.dataset.zone = top >= this.VERTICAL_SPLIT_THRESHOLD ? 'red' : 'green';
            }
          }
        }
      });
    });
    
    // Save markers to persist any migrated zone attributes
    this.saveMarkers();
    
    // Apply both filters independently to ensure correct marker visibility
    this.applyPlayerFilter(); // Green zone
    
    // Apply goalie filter for red zone
    const savedGoalie = AppStorage.getItem(`goalMapActiveGoalie_${teamId}`);
    if (savedGoalie) {
      const goalies = this.getPlayersFromStorage().filter(p => p.position === "G");
      const goalieNames = goalies.map(g => g.name);
      if (goalieNames.includes(savedGoalie)) {
        this.filterByGoalies([savedGoalie]);
      } else {
        // Goalie doesn't exist, show all red zone markers
        this.filterByGoalies(goalieNames);
      }
    } else {
      // No goalie filter, show all red zone markers
      const goalies = this.getPlayersFromStorage().filter(p => p.position === "G");
      const goalieNames = goalies.map(g => g.name);
      this.filterByGoalies(goalieNames);
    }
  },
  
  // Helper function to calculate display value excluding _anonymous when real players exist
  calculateDisplayValue(playerData) {
    if (!playerData) return 0;
    
    const entries = Object.entries(playerData);
    const hasRealPlayers = entries.some(([name, val]) => name !== '_anonymous' && Number(val) > 0);
    
    if (hasRealPlayers) {
      // Exclude _anonymous when real players exist
      return entries
        .filter(([name]) => name !== '_anonymous')
        .reduce((sum, [, val]) => sum + Number(val), 0);
    } else {
      // Only _anonymous exists, use that value
      return entries.reduce((sum, [, val]) => sum + Number(val), 0);
    }
  },
  
  // Time Tracking mit Spielerzuordnung
  initTimeTracking() {
    if (!this.timeTrackingBox) return;
    
    // Allow re-initialization to fix event listener attachment after page refresh/navigation
    // The flag is now used only to track if we've initialized once, but we allow re-runs
    if (this.timeTrackingInitialized) {
      console.log("[Goal Map] Re-initializing TimeTracking to refresh event listeners...");
      // Continue with re-initialization instead of returning
    } else {
      console.log("[Goal Map] First-time TimeTracking initialization...");
    }
    this.timeTrackingInitialized = true;
    
    const teamId = App.helpers.getCurrentTeamId();
    let timeData = App.helpers.safeJSONParse(`timeData_${teamId}`, {});
    let timeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${teamId}`, {});
    
    // Get current time mode configuration to determine buttonsPerPeriod
    const currentMode = this.getCurrentTimeMode();
    const config = this.timeModeConfigs[currentMode];
    const buttonsPerPeriod = config ? config.buttonsPerPeriod : 4; // Default to 4 for backwards compatibility
    
    console.log('[Goal Map] initTimeTracking with mode:', currentMode, 'buttonsPerPeriod:', buttonsPerPeriod);
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const periodNum = period.dataset.period || `p${pIdx}`;
      const buttons = period.querySelectorAll(".time-btn");
      
      buttons.forEach((btn, idx) => {
        const key = `${periodNum}_${idx}`;
        
        // Determine if this is a conceded button (bottom row) by checking class (new layout) or parent container (legacy)
        const isBottomRow = btn.classList.contains('conceded') || btn.closest('.period-buttons')?.classList.contains('bottom-row');
        
        // Display-Value berechnen based on button row
        let displayValue = 0;
        if (isBottomRow) {
          // Bottom row (red buttons): show goalie data
          const goalieFilterSelect = document.getElementById("goalMapGoalieFilter");
          const selectedGoalie = goalieFilterSelect ? goalieFilterSelect.value : '';
          
          if (selectedGoalie && selectedGoalie !== "") {
            // Specific goalie selected
            displayValue = (timeDataWithPlayers[key] && timeDataWithPlayers[key][selectedGoalie]) 
              ? Number(timeDataWithPlayers[key][selectedGoalie]) : 0;
          } else {
            // "All Goalies" - sum all goalies
            const allGoalies = this.getPlayersFromStorage().filter(p => p.position === "G");
            allGoalies.forEach(goalie => {
              if (timeDataWithPlayers[key] && timeDataWithPlayers[key][goalie.name]) {
                displayValue += Number(timeDataWithPlayers[key][goalie.name]);
              }
            });
          }
        } else {
          // Top row (green buttons): show player data
          if (timeDataWithPlayers[key]) {
            displayValue = this.calculateDisplayValue(timeDataWithPlayers[key]);
          } else if (timeData[periodNum] && typeof timeData[periodNum][idx] !== "undefined") {
            displayValue = Number(timeData[periodNum][idx]);
          }
        }
        
        // CRITICAL: Replace button completely to remove ALL old event listeners
        // This prevents duplicate listeners when initTimeTracking() is called multiple times
        // (e.g., on page navigation). cloneNode(true) creates a fresh button without any listeners.
        // Note: These buttons are only managed by this module, so removing all listeners is safe.
        const newBtn = btn.cloneNode(true);
        newBtn.textContent = displayValue;
        
        // KRITISCH BUG 3 FIX: Handler-State komplett zurücksetzen VOR replaceChild
        delete newBtn.dataset.handlersAttached;
        newBtn._tapState = null;
        newBtn._clickState = null;
        
        btn.parentNode.replaceChild(newBtn, btn);
        
        // JETZT State initialisieren
        newBtn._tapState = {
          lastTapTime: 0,
          tapTimeout: null,
          lastClickTime: 0,
          clickTimeout: null
        };
        const state = newBtn._tapState;
        
        // Handler attached setzen NACH der Initialisierung
        newBtn.dataset.handlersAttached = 'true';
        
        const DOUBLE_CLICK_DELAY = 300;
        const DOUBLE_TAP_DELAY = 300;
        
        // Helper to check if button action is allowed based on workflow constraints
        const isButtonActionAllowed = () => {
          // Determine button type based on class (new column layout) or parent container (legacy layout)
          const isTopRow = newBtn.classList.contains('scored') || newBtn.closest('.period-buttons')?.classList.contains('top-row');
          const isBottomRow = newBtn.classList.contains('conceded') || newBtn.closest('.period-buttons')?.classList.contains('bottom-row');
          
          // Shot-Workflow: KEINE Timebox-Buttons erlaubt
          if (App.goalMapWorkflow?.active && App.goalMapWorkflow?.eventType === 'shot') {
            console.log('[Shot Workflow] Timebox buttons not allowed during shot workflow');
            return false;
          }
          
          // Goal-Workflow: Rote Buttons sperren wenn Typ noch nicht bestimmt oder scored
          if (App.goalMapWorkflow?.active && App.goalMapWorkflow?.eventType === 'goal') {
            const currentStep = App.goalMapWorkflow.collectedPoints?.length || 0;
            const workflowType = App.goalMapWorkflow?.workflowType;
            
            // Nur im Schritt 2 (nach Feld + Tor) sind Timeboxen erlaubt
            if (currentStep !== App.goalMap.WORKFLOW_STEP_TIME) {
              console.log('[Goal Workflow] Timebox only after field and goal');
              return false;
            }
            
            // Workflow-Typ noch nicht bestimmt ODER scored → Rote Buttons sperren
            if (!workflowType || workflowType === 'scored') {
              if (isBottomRow) {
                console.log('[Goal Workflow] RED buttons BLOCKED - workflow type not determined or scored');
                return false;
              }
            }
            
            // Conceded workflow → Grüne Buttons sperren
            if (workflowType === 'conceded') {
              if (isTopRow) {
                console.log('[Goal Workflow] GREEN buttons blocked during conceded workflow');
                return false;
              }
            }
          }
          
          // ROTE BUTTONS ohne Workflow: Goalie muss ausgewählt sein
          if (!App.goalMapWorkflow?.active && isBottomRow) {
            const activeGoalie = App.goalMap.getActiveGoalie();
            if (!activeGoalie) {
              alert('Please select a goalie first');
              return false;
            }
          }
          
          return true;
        };
        
        // Helper function to check if workflow is complete and navigate
        const checkWorkflowCompletion = () => {
          if (App.goalMapWorkflow?.active && App.goalMapWorkflow?.eventType === 'goal') {
            const isComplete = App.goalMapWorkflow?.collectedPoints?.length >= App.goalMapWorkflow?.requiredPoints;
            if (isComplete) {
              setTimeout(() => {
                if (typeof App.showPage === 'function') {
                  App.showPage('stats');
                }
              }, App.goalMap.AUTO_NAVIGATION_DELAY_MS);
            }
          }
        };
        
        const updateValue = (delta) => {
          // CRITICAL: Read teamId and data dynamically at click time to ensure data persistence across team switches.
          // This prevents closure capture of stale team data when switching teams.
          const currentTeamId = App.helpers.getCurrentTeamId();
          let currentTimeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${currentTeamId}`, {});
          let currentTimeData = App.helpers.safeJSONParse(`timeData_${currentTeamId}`, {});
          
          // Determine if this is a bottom-row (red) button based on class (new layout) or parent container (legacy)
          const isBottomRow = newBtn.classList.contains('conceded') || newBtn.closest('.period-buttons')?.classList.contains('bottom-row');
          
          // KRITISCH FIX BUG 1: Workflow-Spieler ZUERST speichern, BEVOR der Workflow enden könnte
          // Der Workflow könnte durch addGoalMapPoint() beendet werden
          const workflowPlayerName = App.goalMapWorkflow?.active ? App.goalMapWorkflow.playerName : null;
          const wasWorkflowActive = App.goalMapWorkflow?.active;
          
          let playerName;
          if (wasWorkflowActive && workflowPlayerName) {
            // Im Workflow: NUR den Workflow-Spieler verwenden, NIEMALS den Filter!
            playerName = workflowPlayerName;
            console.log('[Timebox] Using WORKFLOW player ONLY:', playerName);
          } else if (isBottomRow) {
            // Außerhalb Workflow, rote Buttons: Goalie
            const activeGoalie = this.getActiveGoalie();
            playerName = activeGoalie ? activeGoalie.name : '_anonymous';
          } else {
            // Außerhalb Workflow, grüne Buttons: Filter oder anonymous
            playerName = this.playerFilter || '_anonymous';
          }
          
          if (!currentTimeDataWithPlayers[key]) currentTimeDataWithPlayers[key] = {};
          
          // Im Workflow: Spieler startet IMMER bei 0
          if (typeof currentTimeDataWithPlayers[key][playerName] === 'undefined') {
            if (wasWorkflowActive) {
              // Im Workflow: Neuer Spieler startet IMMER bei 0
              currentTimeDataWithPlayers[key][playerName] = 0;
            } else {
              // Manueller Modus: Vom Button-Text übernehmen
              const currentDisplayValue = parseInt(newBtn.textContent, 10) || 0;
              currentTimeDataWithPlayers[key][playerName] = currentDisplayValue;
            }
          }
          
          const current = Number(currentTimeDataWithPlayers[key][playerName]);
          const newVal = Math.max(0, current + delta);
          currentTimeDataWithPlayers[key][playerName] = newVal;
          
          // Cleanup: Remove entries with value 0
          Object.keys(currentTimeDataWithPlayers[key]).forEach(name => {
            if (currentTimeDataWithPlayers[key][name] === 0) {
              delete currentTimeDataWithPlayers[key][name];
            }
          });
          
          // If the key object is now empty, remove it entirely
          if (Object.keys(currentTimeDataWithPlayers[key]).length === 0) {
            delete currentTimeDataWithPlayers[key];
          }
          
          AppStorage.setItem(`timeDataWithPlayers_${currentTeamId}`, JSON.stringify(currentTimeDataWithPlayers));
          
          // Calculate display value based on button row and filters
          let displayVal = 0;
          
          // KRITISCH BUG 1 FIX: Im Workflow IMMER den Workflow-Spieler-Wert anzeigen
          if (wasWorkflowActive && workflowPlayerName) {
            // Im Workflow: Zeige den Wert für den Workflow-Spieler
            displayVal = newVal;
          } else if (isBottomRow) {
            // Außerhalb Workflow, Bottom row: show goalie filter values
            const goalieFilterSelect = document.getElementById("goalMapGoalieFilter");
            const selectedGoalie = goalieFilterSelect ? goalieFilterSelect.value : '';
            
            if (selectedGoalie && selectedGoalie !== "") {
              // Specific goalie selected
              displayVal = (currentTimeDataWithPlayers[key] && currentTimeDataWithPlayers[key][selectedGoalie]) || 0;
            } else {
              // "All Goalies" - sum all goalies
              const allGoalies = this.getPlayersFromStorage().filter(p => p.position === "G");
              allGoalies.forEach(goalie => {
                displayVal += (currentTimeDataWithPlayers[key] && Number(currentTimeDataWithPlayers[key][goalie.name])) || 0;
              });
            }
          } else {
            // Außerhalb Workflow, Top row: show player filter values
            if (this.playerFilter) {
              displayVal = (currentTimeDataWithPlayers[key] && currentTimeDataWithPlayers[key][this.playerFilter]) || 0;
            } else {
              displayVal = App.goalMap.calculateDisplayValue(currentTimeDataWithPlayers[key]);
            }
          }
          newBtn.textContent = displayVal;
          
          if (!currentTimeData[periodNum]) currentTimeData[periodNum] = {};
          currentTimeData[periodNum][idx] = displayVal;
          AppStorage.setItem(`timeData_${currentTeamId}`, JSON.stringify(currentTimeData));
          
          if (!wasWorkflowActive && isBottomRow) {
            const actualDelta = newVal - current;
            if (actualDelta !== 0) {
              this.adjustOpponentShots(actualDelta, currentTeamId);
            }
          }
          
          if (delta > 0 && wasWorkflowActive) {
            const btnRect = newBtn.getBoundingClientRect();
            const boxRect = this.timeTrackingBox.getBoundingClientRect();
            const xPct = ((btnRect.left + btnRect.width / 2 - boxRect.left) / boxRect.width) * 100;
            const yPct = ((btnRect.top + btnRect.height / 2 - boxRect.top) / boxRect.height) * 100;
            
            App.addGoalMapPoint('time', xPct, yPct, '#444444', 'timeTrackingBox');
            
            // CRITICAL BUG 1 FIX: Cancel all pending timers in stats-table
            // These timers would otherwise trigger changeValue(+1) and start a new workflow
            if (App.statsTable && App.statsTable.container) {
              App.statsTable.container.querySelectorAll('td[data-player][data-cat]').forEach(td => {
                if (td._tapState) {
                  if (td._tapState.tapTimeout) {
                    clearTimeout(td._tapState.tapTimeout);
                    td._tapState.tapTimeout = null;
                  }
                  td._tapState.lastTapTime = 0;
                }
              });
            }
            
            // Auto-Navigation nach komplettem Workflow
            setTimeout(() => {
              if (typeof App.showPage === 'function') {
                App.showPage('stats');
              }
            }, App.goalMap.AUTO_NAVIGATION_DELAY_MS);
          }
        };
        
        newBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          
          const now = Date.now();
          
          // Ignoriere wenn Touch gerade aktiv war
          if (state.lastTapTime > 0 && now - state.lastTapTime < 500) return;
          
          if (now - state.lastClickTime < 50) return;
          state.lastClickTime = now;
          
          // Check if button action is allowed based on workflow constraints
          if (!isButtonActionAllowed()) {
            return;
          }
          
          // In Goal-Workflow: Immediate action without double-click detection
          if (App.goalMapWorkflow?.active && App.goalMapWorkflow?.eventType === 'goal') {
            // Record time button click
            updateValue(1);
            
            // KRITISCH: Prüfe ob Workflow komplett ist und navigiere zurück
            checkWorkflowCompletion();
            
            return; // Workflow-Klick verarbeitet, keine weitere Logik
          }
          
          // Normale Klick-Logik (außerhalb Workflow) - NEUE saubere Doppelklick-Logik
          // Wenn bereits ein Timeout läuft, ist dies ein Doppelklick
          if (state.clickTimeout) {
            clearTimeout(state.clickTimeout);
            state.clickTimeout = null;
            updateValue(-1);  // Doppelklick: -1
            return;
          }
          
          // Starte Timeout für Single-Click
          state.clickTimeout = setTimeout(() => {
            updateValue(+1);  // Single-Click: +1
            state.clickTimeout = null;
          }, DOUBLE_CLICK_DELAY);
        });
        
        // Touch handling for mobile: Single tap (+1) and double tap (-1)
        newBtn.addEventListener("touchend", (e) => {
          e.preventDefault(); // Prevent default to avoid triggering click event as well
          e.stopPropagation();
          
          const now = Date.now();
          
          // Check if button action is allowed based on workflow constraints
          if (!isButtonActionAllowed()) {
            return;
          }
          
          // In Goal-Workflow: Single tap only (immediate action)
          if (App.goalMapWorkflow?.active && App.goalMapWorkflow?.eventType === 'goal') {
            updateValue(1);
            
            // KRITISCH: Prüfe ob Workflow komplett ist und navigiere zurück
            checkWorkflowCompletion();
            
            return;
          }
          
          // Outside workflow: Support double-tap for -1
          // If this is within DOUBLE_TAP_DELAY of last touch, it's a double-tap
          if (state.lastTapTime > 0 && (now - state.lastTapTime < DOUBLE_TAP_DELAY)) {
            clearTimeout(state.tapTimeout);
            state.tapTimeout = null;
            state.lastTapTime = 0;
            updateValue(-1);  // Double-tap: -1
            return;
          }
          
          // Single tap: Wait for potential double-tap
          state.lastTapTime = now;
          state.tapTimeout = setTimeout(() => {
            updateValue(+1);  // Single-tap: +1
            state.tapTimeout = null;
            state.lastTapTime = 0;
          }, DOUBLE_TAP_DELAY);
        }, { passive: false });
      });
    });
    
    if (this.playerFilter) {
      this.applyTimeTrackingFilter();
    }
  },
  
  // Refresh Goalie Filter - updates dropdown with current goalies from Player Selection
  refreshGoalieFilter() {
    const goalieFilterSelect = document.getElementById("goalMapGoalieFilter");
    if (!goalieFilterSelect) return;
    
    const teamId = App.helpers.getCurrentTeamId();
    const savedGoalie = AppStorage.getItem(`goalMapActiveGoalie_${teamId}`);
    
    // Dropdown neu befüllen mit aktuellen Goalies aus Player Selection
    goalieFilterSelect.innerHTML = '<option value="">All Goalies</option>';
    const goalies = this.getPlayersFromStorage().filter(p => p.position === "G");
    goalies.forEach(goalie => {
      const option = document.createElement("option");
      option.value = goalie.name;
      option.textContent = goalie.name;
      goalieFilterSelect.appendChild(option);
    });
    
    // Gespeicherten Goalie wiederherstellen falls noch vorhanden
    if (savedGoalie && goalies.some(g => g.name === savedGoalie)) {
      goalieFilterSelect.value = savedGoalie;
      goalieFilterSelect.classList.add("active");
      this.updateGoalieButtonTitle();
      this.updateGoalieNameOverlay();
      this.filterByGoalies([savedGoalie]);
    } else {
      // Goalie existiert nicht mehr oder keiner gespeichert
      if (savedGoalie) {
        AppStorage.removeItem(`goalMapActiveGoalie_${teamId}`);
      }
      goalieFilterSelect.value = "";
      goalieFilterSelect.classList.remove("active");
      document.querySelectorAll('.goalie-name-overlay, .goalie-name-goal').forEach(el => el.remove());
      
      // Show all goalies when none selected
      const goalieNames = goalies.map(g => g.name);
      this.filterByGoalies(goalieNames);
    }
  },
  
  // Player Filter Dropdown
  // Refresh player filter dropdown options (called every time Goal Map is shown)
  refreshPlayerFilterOptions() {
    const filterSelect = document.getElementById("goalMapPlayerFilter");
    if (!filterSelect) return;
    
    // Save current selection
    const currentValue = filterSelect.value;
    
    // Re-populate dropdown with current players
    filterSelect.innerHTML = '<option value="">All Players</option>';
    // Nur Spieler ohne Goalie-Position (G) in die Liste aufnehmen
    this.getPlayersFromStorage()
      .filter(player => player.position !== "G" && !player.isGoalie)
      .forEach(player => {
        const option = document.createElement("option");
        option.value = player.name;
        option.textContent = player.name;
        filterSelect.appendChild(option);
      });
    
    // Restore selection if player still exists
    const teamId = App.helpers.getCurrentTeamId();
    const savedFilter = AppStorage.getItem(`goalMapPlayerFilter_${teamId}`);
    if (savedFilter) {
      // Check if saved player still exists in dropdown
      const playerStillExists = Array.from(filterSelect.options).some(opt => opt.value === savedFilter);
      if (playerStillExists) {
        filterSelect.value = savedFilter;
        this.playerFilter = savedFilter;
        filterSelect.classList.add("active");
      } else {
        // Player no longer exists, clear filter
        AppStorage.removeItem(`goalMapPlayerFilter_${teamId}`);
        filterSelect.value = "";
        this.playerFilter = null;
        filterSelect.classList.remove("active");
      }
    } else {
      // No saved filter - reset to "All Players"
      filterSelect.value = "";
      this.playerFilter = null;
      filterSelect.classList.remove("active");
    }
    
    // Always apply filter to update markers based on current player selection
    this.applyPlayerFilter();
  },
  
  initPlayerFilter() {
    const filterSelect = document.getElementById("goalMapPlayerFilter");
    if (!filterSelect) return;
    
    // Populate dropdown options
    this.refreshPlayerFilterOptions();
    
    // Avoid duplicate event listeners
    if (!this.playerFilterInitialized) {
      filterSelect.addEventListener("change", () => {
        this.playerFilter = filterSelect.value || null;
        this.applyPlayerFilter();
        
        // NEU: Pulsieren aktivieren/deaktivieren
        if (this.playerFilter) {
          filterSelect.classList.add("active");
        } else {
          filterSelect.classList.remove("active");
        }
      });
      this.playerFilterInitialized = true;
    }
    
    // Goalie Filter - Setup event listener only once
    const goalieFilterSelect = document.getElementById("goalMapGoalieFilter");
    if (goalieFilterSelect && !this.goalieFilterInitialized) {
      goalieFilterSelect.addEventListener("change", () => {
        const teamId = App.helpers.getCurrentTeamId();
        const selectedGoalie = goalieFilterSelect.value;
        
        // Save to localStorage or remove if "All Goalies"
        if (selectedGoalie && selectedGoalie !== "") {
          AppStorage.setItem(`goalMapActiveGoalie_${teamId}`, selectedGoalie);
          goalieFilterSelect.classList.add("active"); // Pulsieren AN
        } else {
          // "All Goalies" selected - remove localStorage and overlays
          AppStorage.removeItem(`goalMapActiveGoalie_${teamId}`);
          goalieFilterSelect.classList.remove("active"); // Pulsieren AUS
          // Remove any existing goalie name overlays
          document.querySelectorAll('.goalie-name-overlay, .goalie-name-goal').forEach(el => el.remove());
        }
        
        // Update UI to show neon-pulse and overlay
        this.updateGoalieButtonTitle();
        this.updateGoalieNameOverlay();
        
        // Also filter display
        if (selectedGoalie) {
          // Filter by single goalie
          this.filterByGoalies([selectedGoalie]);
        } else {
          // Show all goalies
          const goalies = this.getPlayersFromStorage().filter(p => p.position === "G");
          const goalieNames = goalies.map(g => g.name);
          this.filterByGoalies(goalieNames);
        }
      });
      this.goalieFilterInitialized = true;
    }
  },
  
  filterByGoalies(goalieNames) {
    // Player and goalie filters operate independently on different zones
    
    // Detect if "All Goalies" is selected
    const selectedGoalies = this.getPlayersFromStorage().filter(p => p.position === "G");
    const selectedGoalieNames = selectedGoalies.map(g => g.name);
    const isAllGoaliesFilter = (goalieNames.length === selectedGoalieNames.length && 
                                 goalieNames.every(name => selectedGoalieNames.includes(name)));
    
    // Use selected goalie names for "All Goalies" filter (computed once for performance)
    const goalieNamesToShow = isAllGoaliesFilter ? selectedGoalieNames : null;
    
    const boxes = document.querySelectorAll(App.selectors.torbildBoxes);
    boxes.forEach(box => {
      const markers = box.querySelectorAll(".marker-dot");
      markers.forEach(marker => {
        // Only filter RED ZONE markers
        const isRedMarker = this.isRedZoneMarker(marker, box);
        
        if (isRedMarker) {
          const playerName = marker.dataset.player;
          const isLegacyOrOpponentMarker = !playerName || playerName === 'opponent' || playerName === '_anonymous';
          
          if (isAllGoaliesFilter) {
            // Goal Map: Show markers from selected goalies and legacy/unassigned/opponent markers
            if ((playerName && goalieNamesToShow.includes(playerName)) || isLegacyOrOpponentMarker) {
              marker.style.display = '';
            } else {
              marker.style.display = 'none';
            }
          } else if ((playerName && goalieNames.includes(playerName)) || isLegacyOrOpponentMarker) {
            // Marker belongs to selected goalie - show
            marker.style.display = '';
          } else {
            // Marker doesn't belong to selected goalie - hide
            marker.style.display = 'none';
          }
        }
        // Green zone markers are not touched by this function
      });
    });
    
    // Update time tracking to show only goalie times
    this.applyGoalieTimeTrackingFilter(goalieNames);
  },
  
  // Reapply goalie filter based on current dropdown selection
  // This should be called after markers are restored or when the page is shown
  reapplyGoalieFilter() {
    const goalieFilterSelect = document.getElementById("goalMapGoalieFilter");
    if (!goalieFilterSelect) return;
    
    const selectedGoalie = goalieFilterSelect.value;
    const goalies = this.getPlayersFromStorage().filter(p => p.position === "G");
    const goalieNames = goalies.map(g => g.name);
    
    if (selectedGoalie && selectedGoalie !== "") {
      // Single goalie selected
      this.filterByGoalies([selectedGoalie]);
    } else {
      // "All Goalies" (empty string) - show all markers from currently selected goalies
      this.filterByGoalies(goalieNames);
    }
  },
  
  applyGoalieTimeTrackingFilter(goalieNames) {
    if (!this.timeTrackingBox) return;
    
    const teamId = App.helpers.getCurrentTeamId();
    const timeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${teamId}`, {});
    
    // Filter to only currently selected goalies (getPlayersFromStorage returns only active players)
    const selectedGoalies = this.getPlayersFromStorage().filter(p => p.position === "G");
    const selectedGoalieNames = selectedGoalies.map(g => g.name);
    const filteredGoalieNames = goalieNames.filter(name => selectedGoalieNames.includes(name));
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const periodNum = period.dataset.period || `p${pIdx}`;
      const buttons = period.querySelectorAll(".time-btn");
      
      buttons.forEach((btn, idx) => {
        // Only update bottom-row buttons (red zone); skip top row (scored/green buttons)
        // Check by class (new column layout) or parent container (legacy layout)
        const isBottomRow = btn.classList.contains('conceded') || btn.closest('.period-buttons')?.classList.contains('bottom-row');
        if (!isBottomRow) return; // Skip scored (green) buttons - only update conceded (red/goalie) buttons
        
        const key = `${periodNum}_${idx}`;
        const playerData = timeDataWithPlayers[key] || {};
        
        // Sum up time for filtered goalies only
        let displayVal = 0;
        filteredGoalieNames.forEach(goalieName => {
          displayVal += Number(playerData[goalieName]) || 0;
        });
        
        btn.textContent = displayVal;
      });
    });
  },
  
  // Helper: Get list of currently selected player names (excluding goalies)
  getCurrentSelectedPlayerNames() {
    return this.getPlayersFromStorage()
      .filter(p => p.position !== "G" && !p.isGoalie)
      .map(p => p.name);
  },
  
  applyPlayerFilter() {
    const teamId = App.helpers.getCurrentTeamId();
    if (this.playerFilter) {
      AppStorage.setItem(`goalMapPlayerFilter_${teamId}`, this.playerFilter);
    } else {
      AppStorage.removeItem(`goalMapPlayerFilter_${teamId}`);
    }
    
    const boxes = document.querySelectorAll(App.selectors.torbildBoxes);
    boxes.forEach(box => {
      const markers = box.querySelectorAll(".marker-dot");
      markers.forEach(marker => {
        // Only filter GREEN ZONE markers
        const isGreenMarker = this.isGreenZoneMarker(marker, box);
        
        if (isGreenMarker) {
          const playerName = marker.dataset.player;
          
          if (this.playerFilter) {
            // Einzelner Spieler ausgewählt - show only that player's markers
            marker.style.display = (playerName === this.playerFilter) ? '' : 'none';
          } else {
            // "All Players" - show all green zone markers (no filtering)
            marker.style.display = '';
          }
        }
        // Red zone markers are not touched by this function
      });
    });
    
    this.applyTimeTrackingFilter();
  },
  
  applyTimeTrackingFilter() {
    if (!this.timeTrackingBox) return;
    
    const teamId = App.helpers.getCurrentTeamId();
    const timeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${teamId}`, {});
    
    // Get current time mode configuration to determine buttonsPerPeriod
    const currentMode = this.getCurrentTimeMode();
    const config = this.timeModeConfigs[currentMode];
    const buttonsPerPeriod = config ? config.buttonsPerPeriod : 4; // Default to 4 for backwards compatibility
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const periodNum = period.dataset.period || `p${pIdx}`;
      const buttons = period.querySelectorAll(".time-btn");
      
      buttons.forEach((btn, idx) => {
        // Only update top-row buttons (green zone); skip bottom row (goalies)
        // Check by class (new layout) or parent container (legacy)
        const isBottomRow = btn.classList.contains('conceded') || btn.closest('.period-buttons')?.classList.contains('bottom-row');
        if (isBottomRow) return; // Skip bottom row buttons
        
        const key = `${periodNum}_${idx}`;
        const playerData = timeDataWithPlayers[key] || {};
        
        let displayVal = 0;
        if (this.playerFilter) {
          // Einzelner Spieler ausgewählt
          displayVal = Number(playerData[this.playerFilter]) || 0;
        } else {
          // "All Players" - show sum of all players (including anonymous)
          displayVal = Object.values(playerData).reduce((sum, val) => sum + (Number(val) || 0), 0);
        }
        
        btn.textContent = displayVal;
      });
    });
  },
  
  updateWorkflowIndicator() {
    const indicator = document.getElementById("workflowStatusIndicator");
    const textEl = document.getElementById("workflowStatusText");
    if (!indicator || !textEl) return;
    
    // Body-Klassen für CSS-Styling
    document.body.classList.remove('workflow-goal', 'workflow-shot', 'workflow-scored', 'workflow-conceded');
    
    if (App.goalMapWorkflow?.active) {
      // NEUE Klasse: workflow-goal für generelle Goal-Workflow-Sperrung
      if (App.goalMapWorkflow.eventType === 'goal') {
        document.body.classList.add('workflow-goal');
      }
      if (App.goalMapWorkflow.eventType === 'shot') {
        document.body.classList.add('workflow-shot');
      }
      
      // Spezifische Klasse wenn Typ bestimmt ist
      if (App.goalMapWorkflow.workflowType) {
        document.body.classList.add('workflow-' + App.goalMapWorkflow.workflowType);
      }
    }
    
    if (App.goalMapWorkflow?.active) {
      const collected = App.goalMapWorkflow.collectedPoints.length;
      const required = App.goalMapWorkflow.requiredPoints;
      const eventType = App.goalMapWorkflow.eventType;
      const playerName = App.goalMapWorkflow.playerName;
      const workflowType = App.goalMapWorkflow.workflowType;
      
      let workflowDesc = '';
      if (workflowType === 'scored') {
        workflowDesc = '🟢 SCORED';
      } else if (workflowType === 'conceded') {
        workflowDesc = '🔴 CONCEDED';
      }
      
      indicator.style.display = 'block';
      
      // Build text safely using textContent to prevent XSS
      textEl.textContent = '';
      
      const strong = document.createElement('strong');
      const eventTypeText = eventType ? eventType.toUpperCase() : '';
      const workflowText = workflowDesc ? ' - ' + workflowDesc : '';
      const playerText = playerName ? ' - ' + playerName : '';
      strong.textContent = eventTypeText + workflowText + playerText;
      
      textEl.appendChild(strong);
      textEl.appendChild(document.createTextNode(' • '));
      textEl.appendChild(document.createTextNode(`Punkte: ${collected}/${required}`));
      
      if (eventType === 'goal') {
        textEl.appendChild(document.createTextNode(' • 1. Field, 2. Goal, 3. Time'));
      } else {
        textEl.appendChild(document.createTextNode(' • 1. Click field'));
      }
    } else {
      indicator.style.display = 'none';
      textEl.textContent = "";
    }
    
    // Update player name overlay for scored workflow
    this.updatePlayerNameOverlay();
  },
  
  exportGoalMap() {
    if (!confirm("In Season Map exportieren?")) return;
    
    // ACCUMULATE mode: Read markers from Goal Map and append to Season Map data
    // This allows multiple game exports to be combined until user calls reset()
    
    // Try reading from localStorage first (more reliable than DOM)
    const teamId = App.helpers.getCurrentTeamId();
    let allMarkers;
    const storedMarkers = App.helpers.safeJSONParse(`goalMapMarkers_${teamId}`, null);
    
    if (storedMarkers && Array.isArray(storedMarkers) && storedMarkers.length > 0) {
      // Use localStorage data - already in correct format
      allMarkers = storedMarkers;
      console.log('[Goal Map Export] Read markers from localStorage:', allMarkers);
    } else {
      // Fallback to DOM reading
      const boxes = Array.from(document.querySelectorAll(App.selectors.torbildBoxes));
      allMarkers = boxes.map(box => {
        const markers = [];
        box.querySelectorAll(".marker-dot").forEach(dot => {
          const left = dot.style.left || "";
          const top = dot.style.top || "";
          const bg = dot.style.backgroundColor || "";
          const xPct = parseFloat(left.replace("%", "")) || 0;
          const yPct = parseFloat(top.replace("%", "")) || 0;
          const playerName = dot.dataset.player || null;
          
          // Get zone from dataset, with fallback to box ID or position
          let zone = dot.dataset.zone || null;
          if (!zone) {
            // Determine zone based on box ID
            if (box.id === 'goalRedBox') {
              zone = 'red';
            } else if (box.id === 'goalGreenBox') {
              zone = 'green';
            } else {
              // For field box: use Y position and VERTICAL_SPLIT_THRESHOLD
              const yPctImage = parseFloat(dot.dataset.yPctImage) || yPct;
              zone = yPctImage >= this.VERTICAL_SPLIT_THRESHOLD ? 'red' : 'green';
            }
          }
          
          markers.push({ xPct, yPct, color: bg, player: playerName, zone: zone });
        });
        return markers;
      });
      console.log('[Goal Map Export] Read markers from DOM (fallback):', allMarkers);
    }
    
    // ACCUMULATE: Append new markers to existing Season Map markers
    const existingMarkers = App.helpers.safeJSONParse(`seasonMapMarkers_${teamId}`, null);
    
    if (existingMarkers && Array.isArray(existingMarkers)) {
      // Merge: append new markers to each box's marker array
      // Note: The number of boxes (3: fieldBox, goalGreenBox, goalRedBox) is constant.
      // If allMarkers has fewer boxes than existingMarkers, the extra boxes are preserved.
      for (let boxIndex = 0; boxIndex < allMarkers.length; boxIndex++) {
        const newMarkersForBox = allMarkers[boxIndex];
        if (boxIndex < existingMarkers.length) {
          // Append new markers to existing markers for this box
          existingMarkers[boxIndex] = [...existingMarkers[boxIndex], ...newMarkersForBox];
        } else {
          // Box didn't exist before, add it
          existingMarkers.push(newMarkersForBox);
        }
      }
      AppStorage.setItem(`seasonMapMarkers_${teamId}`, JSON.stringify(existingMarkers));
    } else {
      // No existing data, save as-is
      AppStorage.setItem(`seasonMapMarkers_${teamId}`, JSON.stringify(allMarkers));
    }
    
    // Normalize time data to 60-minute timeline (12 x 5-min buckets)
    // Get current time mode to determine how to normalize
    const currentMode = this.getCurrentTimeMode();
    const config = this.timeModeConfigs[currentMode];
    
    console.log('[Goal Map Export] Normalizing data from mode:', currentMode, config);
    
    // Player-bezogene Zeitdaten übernehmen und normalisieren
    const timeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${teamId}`, {});
    console.log('[Goal Map Export] Original timeDataWithPlayers:', timeDataWithPlayers);
    
    // Flatten data from all periods into sequential 5-minute chunks
    // Structure: For each period, collect top row buttons (scored), then bottom row buttons (conceded)
    // With column layout: buttons alternate by index (Column 0: idx 0=scored, 1=conceded; Column 1: idx 2=scored, 3=conceded; ...)
    const flattenedScored = [];  // Top row buttons (scored)
    const flattenedConceded = []; // Bottom row buttons (conceded)
    
    for (let p = 1; p <= config.periods; p++) {
      const periodNum = `p${p}`;
      
      // Collect scored (top row) - even indices: 0, 2, 4, 6...
      for (let col = 0; col < config.buttonsPerPeriod; col++) {
        const btnIdx = col * 2; // Even indices: 0, 2, 4, 6, 8, etc.
        const key = `${periodNum}_${btnIdx}`;
        const playerData = timeDataWithPlayers[key] || {};
        const total = this.calculateDisplayValue(playerData);
        flattenedScored.push(total);
      }
      
      // Collect conceded (bottom row) - odd indices: 1, 3, 5, 7...
      for (let col = 0; col < config.buttonsPerPeriod; col++) {
        const btnIdx = col * 2 + 1; // Odd indices: 1, 3, 5, 7, 9, etc.
        const key = `${periodNum}_${btnIdx}`;
        const playerData = timeDataWithPlayers[key] || {};
        const total = this.calculateDisplayValue(playerData);
        flattenedConceded.push(total);
      }
    }
    
    console.log('[Goal Map Export] Flattened scored:', flattenedScored);
    console.log('[Goal Map Export] Flattened conceded:', flattenedConceded);
    
    // Normalize timeDataWithPlayers to standard 3x20 format (p1, p2, p3)
    // Structure: indices 0-3 = scored (top row), indices 4-7 = conceded (bottom row)
    const normalizedTimeDataWithPlayers = {};
    
    // Collect all unique player names across all time slots
    const allPlayerNames = new Set();
    Object.values(timeDataWithPlayers).forEach(playerData => {
      if (playerData && typeof playerData === 'object') {
        Object.keys(playerData).forEach(name => allPlayerNames.add(name));
      }
    });
    
    // Build flattened per-player arrays for scored (top row)
    const totalScoredButtons = config.periods * config.buttonsPerPeriod;
    const flattenedScoredByPlayer = {};
    
    // Initialize arrays with zeros for all players
    allPlayerNames.forEach(playerName => {
      flattenedScoredByPlayer[playerName] = new Array(totalScoredButtons).fill(0);
    });
    
    // Populate with actual data - even indices (0, 2, 4...)
    let scoredIndex = 0;
    for (let p = 1; p <= config.periods; p++) {
      const periodNum = `p${p}`;
      for (let col = 0; col < config.buttonsPerPeriod; col++) {
        const btnIdx = col * 2; // Even indices
        const key = `${periodNum}_${btnIdx}`;
        const playerData = timeDataWithPlayers[key] || {};
        
        Object.entries(playerData).forEach(([playerName, value]) => {
          if (flattenedScoredByPlayer[playerName]) {
            flattenedScoredByPlayer[playerName][scoredIndex] = value || 0;
          }
        });
        scoredIndex++;
      }
    }
    
    // Build flattened per-player arrays for conceded (bottom row)
    const totalConcededButtons = config.periods * config.buttonsPerPeriod;
    const flattenedConcededByPlayer = {};
    
    // Initialize arrays with zeros for all players
    allPlayerNames.forEach(playerName => {
      flattenedConcededByPlayer[playerName] = new Array(totalConcededButtons).fill(0);
    });
    
    // Populate with actual data - odd indices (1, 3, 5...)
    let concededIndex = 0;
    for (let p = 1; p <= config.periods; p++) {
      const periodNum = `p${p}`;
      for (let col = 0; col < config.buttonsPerPeriod; col++) {
        const btnIdx = col * 2 + 1; // Odd indices
        const key = `${periodNum}_${btnIdx}`;
        const playerData = timeDataWithPlayers[key] || {};
        
        Object.entries(playerData).forEach(([playerName, value]) => {
          if (flattenedConcededByPlayer[playerName]) {
            flattenedConcededByPlayer[playerName][concededIndex] = value || 0;
          }
        });
        concededIndex++;
      }
    }
    
    // Map flattened scored data to normalized format (linear mapping to 12 slots)
    Object.entries(flattenedScoredByPlayer).forEach(([playerName, values]) => {
      for (let i = 0; i < Math.min(values.length, 12); i++) {
        const periodIdx = Math.floor(i / 4); // Which period (0, 1, 2)
        const btnIdx = i % 4; // Which button within period (0-3)
        const periodKey = `p${periodIdx + 1}`;
        const normalizedKey = `${periodKey}_${btnIdx}`;
        
        if (!normalizedTimeDataWithPlayers[normalizedKey]) {
          normalizedTimeDataWithPlayers[normalizedKey] = {};
        }
        normalizedTimeDataWithPlayers[normalizedKey][playerName] = values[i];
      }
    });
    
    // Map flattened conceded data to normalized format (linear mapping to 12 slots)
    Object.entries(flattenedConcededByPlayer).forEach(([playerName, values]) => {
      for (let i = 0; i < Math.min(values.length, 12); i++) {
        const periodIdx = Math.floor(i / 4); // Which period (0, 1, 2)
        const btnIdx = i % 4; // Which button within period (0-3)
        const periodKey = `p${periodIdx + 1}`;
        const normalizedKey = `${periodKey}_${btnIdx + 4}`; // Add 4 for bottom row
        
        if (!normalizedTimeDataWithPlayers[normalizedKey]) {
          normalizedTimeDataWithPlayers[normalizedKey] = {};
        }
        normalizedTimeDataWithPlayers[normalizedKey][playerName] = values[i];
      }
    });
    
    console.log('[Goal Map Export] Normalized timeDataWithPlayers:', normalizedTimeDataWithPlayers);
    
    // ACCUMULATE: Load existing season map time data and add new values
    const existingTimeData = App.helpers.safeJSONParse(`seasonMapTimeDataWithPlayers_${teamId}`, {});
    
    // Merge normalized data INTO existing data (add values)
    Object.entries(normalizedTimeDataWithPlayers).forEach(([key, playerData]) => {
      if (!existingTimeData[key]) {
        existingTimeData[key] = {};
      }
      Object.entries(playerData).forEach(([playerName, value]) => {
        existingTimeData[key][playerName] = (existingTimeData[key][playerName] || 0) + Number(value || 0);
      });
    });
    
    AppStorage.setItem(`seasonMapTimeDataWithPlayers_${teamId}`, JSON.stringify(existingTimeData));
    
    // Linear 60-min mapping: Map buttons directly to 12 slots (0-11)
    // Each slot represents 5 minutes (12 slots × 5 min = 60 min)
    // Button N from Goal Map → Slot N in Momentum Chart
    // For shorter games (e.g., 2x25 = 10 chunks), remaining slots stay at 0
    const momentumData = {
      p1: [0, 0, 0, 0, 0, 0, 0, 0],
      p2: [0, 0, 0, 0, 0, 0, 0, 0],
      p3: [0, 0, 0, 0, 0, 0, 0, 0]
    };
    
    // Map scored data linearly: slot 0-11 → period/button position
    // Slots 0-3 → p1[0-3], Slots 4-7 → p2[0-3], Slots 8-11 → p3[0-3]
    for (let i = 0; i < Math.min(flattenedScored.length, 12); i++) {
      const periodIdx = Math.floor(i / 4); // Which period (0, 1, 2)
      const btnIdx = i % 4; // Which button within period (0-3)
      const periodKey = `p${periodIdx + 1}`;
      
      if (momentumData[periodKey]) {
        momentumData[periodKey][btnIdx] = flattenedScored[i];
      }
    }
    
    // Map conceded data linearly: slot 0-11 → period/button position (offset +4)
    // Slots 0-3 → p1[4-7], Slots 4-7 → p2[4-7], Slots 8-11 → p3[4-7]
    for (let i = 0; i < Math.min(flattenedConceded.length, 12); i++) {
      const periodIdx = Math.floor(i / 4); // Which period (0, 1, 2)
      const btnIdx = i % 4; // Which button within period (0-3)
      const periodKey = `p${periodIdx + 1}`;
      
      if (momentumData[periodKey]) {
        momentumData[periodKey][btnIdx + 4] = flattenedConceded[i];
      }
    }
    
    console.log('[Goal Map Export] Normalized momentumData:', momentumData);
    
    // ACCUMULATE: Load existing momentum data and add new values
    const existingMomentum = App.helpers.safeJSONParse(`seasonMapTimeData_${teamId}`, null);
    
    if (existingMomentum) {
      // Add new values to existing
      ['p1', 'p2', 'p3'].forEach(periodKey => {
        if (existingMomentum[periodKey] && momentumData[periodKey]) {
          for (let i = 0; i < momentumData[periodKey].length; i++) {
            existingMomentum[periodKey][i] = (existingMomentum[periodKey][i] || 0) + (momentumData[periodKey][i] || 0);
          }
        } else if (momentumData[periodKey]) {
          existingMomentum[periodKey] = [...momentumData[periodKey]];
        }
      });
      AppStorage.setItem(`seasonMapTimeData_${teamId}`, JSON.stringify(existingMomentum));
    } else {
      AppStorage.setItem(`seasonMapTimeData_${teamId}`, JSON.stringify(momentumData));
    }
    
    // Alte timeData ebenfalls aktualisieren
    const timeData = this.readTimeTrackingFromBox();
    AppStorage.setItem(`timeData_${teamId}`, JSON.stringify(timeData));
    
    const keep = confirm("Game exported to Season Map. Keep data in Goal Map? (OK = Yes)");
    if (!keep) {
      document.querySelectorAll("#torbildPage .marker-dot").forEach(d => d.remove());
      document.querySelectorAll("#torbildPage .time-btn").forEach(btn => btn.textContent = "0");
      AppStorage.removeItem(`timeData_${teamId}`);
      AppStorage.removeItem(`timeDataWithPlayers_${teamId}`);
      AppStorage.removeItem(`goalMapMarkers_${teamId}`);
    }
    
    // Show the season map page (this already triggers render() via showPage handler)
    App.showPage("seasonMap");
    
    // Note: Removed explicit render() and renderSeasonMomentumGraphic() calls
    // as showPage() already handles these via config.js (lines 155-173)
  },
  
  readTimeTrackingFromBox() {
    const result = {};
    if (!this.timeTrackingBox) return result;
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const key = period.dataset.period || (`p${pIdx}`);
      result[key] = [];
      period.querySelectorAll(".time-btn").forEach(btn => {
        result[key].push(Number(btn.textContent) || 0);
      });
    });
    return result;
  },
  
  adjustOpponentShots(delta, teamId = App.helpers.getCurrentTeamId()) {
    if (!delta) return;
    
    const currentOpp = Number(AppStorage.getItem(`opponentShots_${teamId}`) || 0);
    const nextOpp = Math.max(0, currentOpp + delta);
    AppStorage.setItem(`opponentShots_${teamId}`, String(nextOpp));
    
    const shotCell = document.querySelector('.total-cell[data-cat="Shot"]');
    if (shotCell) {
      shotCell.dataset.opp = String(nextOpp);
      if (App.statsTable && typeof App.statsTable.updateTotals === 'function') {
        App.statsTable.updateTotals();
      }
    }
  },
  
  getConcededGoalsCount(teamId = App.helpers.getCurrentTeamId()) {
    if (!this.timeTrackingBox) return 0;
    
    const timeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${teamId}`, {});
    let concededGoals = 0;
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const periodNum = period.dataset.period || `p${pIdx}`;
      const buttons = period.querySelectorAll(".time-btn");
      
      buttons.forEach((btn, idx) => {
        const isBottomRow = btn.classList.contains('conceded') || btn.closest('.period-buttons')?.classList.contains('bottom-row');
        if (!isBottomRow) return;
        
        const key = `${periodNum}_${idx}`;
        const values = Object.values(timeDataWithPlayers[key] || {});
        concededGoals += values.reduce((sum, value) => sum + (Number(value) || 0), 0);
      });
    });
    
    return concededGoals;
  },
  
  reset() {
    if (!confirm("⚠️ Goal Map zurücksetzen (Marker + Timeboxen)?")) return;
    
    const teamId = App.helpers.getCurrentTeamId();
    const concededGoalsCount = this.getConcededGoalsCount(teamId);
    if (concededGoalsCount > 0) {
      this.adjustOpponentShots(-concededGoalsCount, teamId);
    }
    
    document.querySelectorAll("#torbildPage .marker-dot").forEach(d => d.remove());
    document.querySelectorAll("#torbildPage .time-btn").forEach(b => b.textContent = "0");
    
    AppStorage.removeItem(`timeData_${teamId}`);
    AppStorage.removeItem(`timeDataWithPlayers_${teamId}`);
    AppStorage.removeItem(`goalMapMarkers_${teamId}`);
    
    // Reset initialization flag to allow re-initialization
    this.timeTrackingInitialized = false;
    
    // KRITISCH: Buttons neu initialisieren damit Closures neue leere Daten haben!
    this.initTimeTracking();
    
    alert("Goal Map reset.");
  }
};
