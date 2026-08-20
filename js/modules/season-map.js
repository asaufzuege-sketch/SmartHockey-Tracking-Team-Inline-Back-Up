
// Shows only data exported from the Goal Map.
// NO new markers from clicks in Season Map.

App.seasonMap = {
  timeTrackingBox: null,
  playerFilter: null,
  timeTrackingInitialized: false, // Flag to prevent duplicate initialization
  playerFilterInitialized: false, // Flag to prevent duplicate player filter event listeners
  goalieFilterInitialized: false, // Flag to prevent duplicate goalie filter event listeners
  // Vertical split threshold (Y-coordinate) that separates green zone (scored/upper) from red zone (conceded/lower)
  VERTICAL_SPLIT_THRESHOLD: 50,
  // Mobile breakpoint for responsive behavior
  MOBILE_BREAKPOINT: 768,
  // Heatmap configuration
  HEATMAP_RENDER_DELAY: 150, // ms delay after marker rendering to ensure proper positioning
  HEATMAP_RADIUS_FACTOR: 0.12, // Heatmap gradient radius as percentage of field width (consistent across all orientations)
  HEATMAP_MIN_OPACITY: 0.15, // Minimum opacity for low-density areas (raised for visible edge halos)
  HEATMAP_MAX_OPACITY: 0.98, // Maximum opacity for high-density areas
  HEATMAP_DENSITY_POWER: 1.65, // Power function exponent for density scaling (> 1 emphasizes dense centers)
  HEATMAP_DENSITY_SCALE: 2.8, // Scales accumulated alpha so overlapping markers become visibly darker than isolated points
  HEATMAP_MIN_DENSITY_SCALE: 0.1, // Lower bound so density scaling cannot collapse to a visually ineffective value
  HEATMAP_BLUR_FACTOR: 0.32, // Post-blur radius factor (blur px = heatmap radius * factor, min 3px)
  HEATMAP_MIN_BLUR_PX: 6, // Minimum blur radius in px to avoid harsh edges on very small radii
  HEATMAP_GRADIENT_CENTER_OPACITY: 0.18, // Base per-marker density deposited at the center before blur/compositing
  HEATMAP_GRADIENT_OUTER_OPACITY: 0.065, // Soft outer density contribution that helps neighboring zones merge
  HEATMAP_GRADIENT_EDGE_OPACITY: 0.022, // Very soft edge opacity to avoid harsh heatmap cutoffs
  HEATMAP_TARGET_S_BOOST: 1.0, // Target saturation at maximum density
  HEATMAP_TARGET_L_DROP: 0.18, // Lightness drop at maximum density (reduced to keep colours vivid, not muddy)
  HEATMAP_NEUTRAL_SATURATION_THRESHOLD: 0.08, // Treat very low-saturation colors as neutral greys for density tinting
  HEATMAP_NEUTRAL_MAX_SATURATION: 0.12, // Keep grey clusters mostly neutral even at maximum density
  HEATMAP_NEUTRAL_SATURATION_BOOST: 0.04, // Slight saturation lift prevents dense grey zones from looking flat
  HEATMAP_NEUTRAL_MIN_LIGHTNESS_FACTOR: 0.35, // Prevent dense neutral clusters from collapsing fully to black
  HEATMAP_COLORED_MIN_LIGHTNESS_FACTOR: 0.68, // High lightness floor keeps dense colored clusters vivid, not near-black
  HEATMAP_GRADIENT_MIDPOINT_OPACITY: 0.6, // Opacity multiplier at gradient midpoint for smoother transitions
  HEATMAP_MAX_DPR: 3, // Cap DPR to balance sharp rendering and processing cost
  
  // Helper to detect mobile viewport
  isMobileView() {
    return window.innerWidth <= this.MOBILE_BREAKPOINT;
  },
  
  // Get heatmap radius factor (single consistent value for all viewports/orientations)
  getHeatmapRadiusFactor() {
    return this.HEATMAP_RADIUS_FACTOR;
  },
  
  init() {
    this.timeTrackingBox = document.getElementById("seasonMapTimeTrackingBox");
    this.playerFilter = null;
    
    // Buttons
    document.getElementById("exportSeasonMapBtn")?.addEventListener("click", () => {
      this.exportFromGoalMap();
    });
    
    document.getElementById("exportSeasonMapPageBtn")?.addEventListener("click", () => {
      this.exportAsImage();
    });
    
    document.getElementById("resetSeasonMapBtn")?.addEventListener("click", () => {
      this.reset();
    });
    
    // Time Tracking read-only
    this.initTimeTracking();
    
    // Player Filter
    this.initPlayerFilter();
    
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
        // Re-render heatmap when switching between mobile/desktop views
        this.renderHeatmap();
      }, 100);
    };
    window.addEventListener("resize", this.resizeListener);
  },
  
  // -----------------------------
  // Player Filter
  // -----------------------------
  
  // Refresh player and goalie filter dropdowns (called on page show/render)
  refreshPlayerFilters() {
    const filterSelect = document.getElementById("seasonMapPlayerFilter");
    const goalieFilterSelect = document.getElementById("seasonMapGoalieFilter");
    
    if (!filterSelect && !goalieFilterSelect) return;
    
    // Get current roster to verify positions
    const currentRoster = App.helpers.getPlayersFromStorage();
    const rosterMap = new Map(currentRoster.map(p => [p.name, p.position]));
    
    // Collect all unique players from season data (markers and time data)
    const allPlayers = new Set();
    
    const teamId = App.helpers.getCurrentTeamId();
    const allMarkers = App.helpers.safeJSONParse(`seasonMapMarkers_${teamId}`, []);
    if (allMarkers) {
      allMarkers.forEach(markersForBox => {
        if (Array.isArray(markersForBox)) {
          markersForBox.forEach(m => {
            if (m.player) {
              allPlayers.add(m.player);
            }
          });
        }
      });
    }
    
    // Get players from time data
    const timeDataRaw = AppStorage.getItem(`seasonMapTimeDataWithPlayers_${teamId}`);
    if (timeDataRaw) {
      try {
        const timeData = JSON.parse(timeDataRaw);
        Object.values(timeData).forEach(playerData => {
          if (typeof playerData === 'object' && playerData !== null) {
            Object.keys(playerData).forEach(playerName => {
              allPlayers.add(playerName);
            });
          }
        });
      } catch (e) {
        console.warn("Failed to parse seasonMapTimeDataWithPlayers for player filter", e);
      }
    }
    
    // STRICT SEPARATION: Determine which players are goalies and which are field players
    const goalies = [];
    const fieldPlayers = [];
    
    // Process historical players from data
    Array.from(allPlayers).forEach(name => {
      const position = rosterMap.get(name);
      
      if (position === "G") {
        // Current roster goalie - goes ONLY to goalie filter
        goalies.push(name);
      } else if (position !== undefined && position !== "G") {
        // Current roster field player - goes ONLY to field player filter
        fieldPlayers.push(name);
      } else {
        // Historical player not in current roster - determine from zone data
        if (this.isHistoricalGoalie(name)) {
          // Has red zone markers - is a goalie
          goalies.push(name);
        } else {
          // No red zone markers or only green zone markers - is a field player
          fieldPlayers.push(name);
        }
      }
    });
    
    // Add current roster players who might not have historical data yet
    currentRoster.forEach(p => {
      if (p.position === "G") {
        if (!goalies.includes(p.name)) {
          goalies.push(p.name);
        }
      } else {
        if (!fieldPlayers.includes(p.name)) {
          fieldPlayers.push(p.name);
        }
      }
    });
    
    // Update field player filter dropdown
    if (filterSelect) {
      // Save current selection
      const savedFilter = AppStorage.getItem(`seasonMapPlayerFilter_${teamId}`);
      
      filterSelect.innerHTML = '<option value="">All Players</option>';
      fieldPlayers.forEach(playerName => {
        const option = document.createElement("option");
        option.value = playerName;
        option.textContent = playerName;
        filterSelect.appendChild(option);
      });
      
      // Restore saved filter if player still exists
      if (savedFilter && fieldPlayers.includes(savedFilter)) {
        filterSelect.value = savedFilter;
        this.playerFilter = savedFilter;
        filterSelect.classList.add("active");
      } else if (savedFilter) {
        // Saved player no longer exists, clear filter
        AppStorage.removeItem(`seasonMapPlayerFilter_${teamId}`);
        filterSelect.value = "";
        this.playerFilter = null;
        filterSelect.classList.remove("active");
      }
    }
    
    // Update goalie filter dropdown
    if (goalieFilterSelect) {
      const savedGoalie = AppStorage.getItem(`seasonMapActiveGoalie_${teamId}`);
      
      goalieFilterSelect.innerHTML = '<option value="">All Goalies</option>';
      goalies.forEach(goalieName => {
        const option = document.createElement("option");
        option.value = goalieName;
        option.textContent = goalieName;
        goalieFilterSelect.appendChild(option);
      });
      
      // Restore saved goalie if still exists
      if (savedGoalie && goalies.includes(savedGoalie)) {
        goalieFilterSelect.value = savedGoalie;
        goalieFilterSelect.classList.add("active");
      } else if (savedGoalie) {
        // Saved goalie no longer exists, clear filter
        AppStorage.removeItem(`seasonMapActiveGoalie_${teamId}`);
        goalieFilterSelect.value = "";
        goalieFilterSelect.classList.remove("active");
      }
    }
  },
  
  // Initialize player filter (sets up event listeners once)
  initPlayerFilter() {
    const filterSelect = document.getElementById("seasonMapPlayerFilter");
    const goalieFilterSelect = document.getElementById("seasonMapGoalieFilter");
    
    // Populate filter dropdowns with latest data
    this.refreshPlayerFilters();
    
    // Set up event listeners (only once)
    if (filterSelect && !this.playerFilterInitialized) {
      filterSelect.addEventListener("change", () => {
        this.playerFilter = filterSelect.value || null;
        this.applyPlayerFilter();
        
        if (this.playerFilter) {
          filterSelect.classList.add("active");
        } else {
          filterSelect.classList.remove("active");
        }
      });
      this.playerFilterInitialized = true;
    }
    
    if (goalieFilterSelect && !this.goalieFilterInitialized) {
      goalieFilterSelect.addEventListener("change", () => {
        const selectedGoalie = goalieFilterSelect.value;
        const teamId = App.helpers.getCurrentTeamId();
        
        if (selectedGoalie && selectedGoalie !== "") {
          AppStorage.setItem(`seasonMapActiveGoalie_${teamId}`, selectedGoalie);
          goalieFilterSelect.classList.add("active");
          this.filterByGoalies([selectedGoalie]);
        } else {
          AppStorage.removeItem(`seasonMapActiveGoalie_${teamId}`);
          goalieFilterSelect.classList.remove("active");
          const allGoalies = this.getAllGoaliesFromData();
          this.filterByGoalies(allGoalies);
        }
      });
      this.goalieFilterInitialized = true;
    }
  },
  
  // Helper: Refresh momentum graphic if available
  refreshMomentumGraphic() {
    if (typeof window.renderSeasonMomentumGraphic === 'function') {
      window.renderSeasonMomentumGraphic();
    }
  },
  
  // Helper: Determine if a player name is a goalie based on historical marker data
  // Returns true if the player has any markers in the red zone (goalie zone)
  isHistoricalGoalie(playerName) {
    const teamId = App.helpers.getCurrentTeamId();
    const allMarkers = App.helpers.safeJSONParse(`seasonMapMarkers_${teamId}`, []);
    if (!allMarkers || allMarkers.length === 0) return false;
    
    // Check if this player has any markers with zone === 'red'
    for (const markersForBox of allMarkers) {
      if (Array.isArray(markersForBox)) {
        for (const m of markersForBox) {
          if (m.player === playerName && m.zone === 'red') {
            return true;
          }
        }
      }
    }
    return false;
  },
  
  // Helper: Check if marker is in GREEN zone
  isGreenZoneMarker(marker, box) {
    if (box.id === 'seasonGoalGreenBox') return true;
    if (box.id === 'seasonGoalRedBox') return false;
    
    if (marker.dataset.zone) {
      return marker.dataset.zone === 'green';
    }
    
    const color = marker.style.backgroundColor || '';
    const isGreenColor = color.includes('0, 255, 102') || color.includes('00ff66');
    if (isGreenColor) return true;
    
    const isGreyColor = color.includes('68, 68, 68') || color.includes('444444');
    if (isGreyColor) {
      const yPctImage = parseFloat(marker.dataset.yPctImage);
      if (!isNaN(yPctImage) && yPctImage > 0) {
        return yPctImage < this.VERTICAL_SPLIT_THRESHOLD;
      }
      const top = parseFloat((marker.style.top || '0').replace('%', '')) || 0;
      return top < this.VERTICAL_SPLIT_THRESHOLD;
    }
    
    return false;
  },
  
  // Helper: Check if marker is in RED zone
  isRedZoneMarker(marker, box) {
    if (box.id === 'seasonGoalRedBox') return true;
    if (box.id === 'seasonGoalGreenBox') return false;
    
    if (marker.dataset.zone) {
      return marker.dataset.zone === 'red';
    }
    
    const color = marker.style.backgroundColor || '';
    const isRedColor = color.includes('255, 0, 0') || color.includes('ff0000');
    if (isRedColor) return true;
    
    const isGreyColor = color.includes('68, 68, 68') || color.includes('444444');
    if (isGreyColor) {
      const yPctImage = parseFloat(marker.dataset.yPctImage);
      if (!isNaN(yPctImage) && yPctImage > 0) {
        return yPctImage >= this.VERTICAL_SPLIT_THRESHOLD;
      }
      const top = parseFloat((marker.style.top || '0').replace('%', '')) || 0;
      return top >= this.VERTICAL_SPLIT_THRESHOLD;
    }
    
    return false;
  },
  
  // Get all unique goalies from season data
  getAllGoaliesFromData() {
    const allGoalies = new Set();
    
    const teamId = App.helpers.getCurrentTeamId();
    const markersRaw = AppStorage.getItem(`seasonMapMarkers_${teamId}`);
    if (markersRaw) {
      try {
        const allMarkers = JSON.parse(markersRaw);
        allMarkers.forEach(markersForBox => {
          if (Array.isArray(markersForBox)) {
            markersForBox.forEach(m => {
              if (m.player && m.zone === 'red') {
                allGoalies.add(m.player);
              }
            });
          }
        });
      } catch (e) {}
    }
    
    return Array.from(allGoalies);
  },
  
  filterByGoalies(goalieNames, skipStatsRender = false) {
    const allGoalies = this.getAllGoaliesFromData();
    const isAllGoaliesFilter = (goalieNames.length === allGoalies.length && 
                                 goalieNames.every(name => allGoalies.includes(name)));
    
    const boxes = document.querySelectorAll(App.selectors.seasonMapBoxes);
    boxes.forEach(box => {
      const markers = box.querySelectorAll(".marker-dot");
      markers.forEach(marker => {
        const isRedMarker = this.isRedZoneMarker(marker, box);
        
        if (isRedMarker) {
          const playerName = marker.dataset.player;
          
          if (isAllGoaliesFilter) {
            marker.style.display = '';
          } else if (playerName && goalieNames.includes(playerName)) {
            marker.style.display = '';
          } else {
            marker.style.display = 'none';
          }
        }
      });
    });
    
    this.applyGoalieTimeTrackingFilter(goalieNames);
    
    // Update Momentum Graphic when goalie filter changes
    this.refreshMomentumGraphic();
    
    // Update heatmap after filter change
    this.renderHeatmap();
    
    // Update goalie statistics (skip during initial render to avoid counting before all filters applied)
    if (!skipStatsRender) {
      this.renderGoalAreaStats();
    }
  },
  
  applyGoalieTimeTrackingFilter(goalieNames) {
    if (!this.timeTrackingBox) return;
    
    const teamId = App.helpers.getCurrentTeamId();
    const timeDataWithPlayers = App.helpers.safeJSONParse(`seasonMapTimeDataWithPlayers_${teamId}`, {});
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const periodNum = period.dataset.period || `sp${pIdx + 1}`;
      const buttons = period.querySelectorAll(".time-btn");
      
      buttons.forEach((btn, idx) => {
        // Map season period to goal map period for data lookup
        const goalMapPeriod = periodNum.replace('sp', 'p');
        const key = `${goalMapPeriod}_${idx}`;
        const playerData = timeDataWithPlayers[key] || {};
        
        let displayVal = 0;
        goalieNames.forEach(goalieName => {
          displayVal += Number(playerData[goalieName]) || 0;
        });
        
        btn.textContent = displayVal;
      });
    });
  },
  
  applyPlayerFilter(skipStatsRender = false) {
    const teamId = App.helpers.getCurrentTeamId();
    if (this.playerFilter) {
      AppStorage.setItem(`seasonMapPlayerFilter_${teamId}`, this.playerFilter);
    } else {
      AppStorage.removeItem(`seasonMapPlayerFilter_${teamId}`);
    }
    
    const boxes = document.querySelectorAll(App.selectors.seasonMapBoxes);
    boxes.forEach(box => {
      const markers = box.querySelectorAll(".marker-dot");
      markers.forEach(marker => {
        const isGreenMarker = this.isGreenZoneMarker(marker, box);
        
        if (isGreenMarker) {
          if (this.playerFilter) {
            marker.style.display = (marker.dataset.player === this.playerFilter) ? '' : 'none';
          } else {
            marker.style.display = '';
          }
        }
      });
    });
    
    this.applyTimeTrackingFilter();
    
    // Update Momentum Graphic when player filter changes
    this.refreshMomentumGraphic();
    
    // Update heatmap after filter change
    this.renderHeatmap();
    
    // Update goalie statistics (skip during initial render to avoid counting before all filters applied)
    if (!skipStatsRender) {
      this.renderGoalAreaStats();
    }
  },
  
  // Apply player filter to time tracking
  applyTimeTrackingFilter() {
    if (!this.timeTrackingBox) return;
    
    const teamId = App.helpers.getCurrentTeamId();
    const timeDataWithPlayers = App.helpers.safeJSONParse(`seasonMapTimeDataWithPlayers_${teamId}`, {});
    
    this.timeTrackingBox.querySelectorAll(".period").forEach((period, pIdx) => {
      const periodNum = period.dataset.period || `sp${pIdx + 1}`;
      const buttons = period.querySelectorAll(".time-btn");
      
      buttons.forEach((btn, idx) => {
        const goalMapPeriod = periodNum.replace('sp', 'p');
        const key = `${goalMapPeriod}_${idx}`;
        const playerData = timeDataWithPlayers[key] || {};
        
        let displayVal = 0;
        if (this.playerFilter) {
          displayVal = Number(playerData[this.playerFilter]) || 0;
        } else {
          displayVal = Object.values(playerData).reduce((sum, val) => sum + (Number(val) || 0), 0);
        }
        
        btn.textContent = displayVal;
      });
    });
  },
  
  // -----------------------------
  // Render: Marker aus Storage laden (READ ONLY)
  // -----------------------------
  render() {
    const boxes = Array.from(document.querySelectorAll(App.selectors.seasonMapBoxes));
    
    // CRITICAL: Remove ALL existing markers before creating new ones
    boxes.forEach(box => box.querySelectorAll(".marker-dot").forEach(d => d.remove()));
    
    // CSS steuert die Bildgröße - kein JavaScript-Override mehr nötig
    // Stelle sicher dass die Boxen relativ positioniert sind für Marker
    boxes.forEach(box => {
      box.style.position = 'relative';
    });
    
    // Marker laden (werden NICHT neu gesetzt, nur angezeigt)
    const teamId = App.helpers.getCurrentTeamId();
    const allMarkers = App.helpers.safeJSONParse(`seasonMapMarkers_${teamId}`, null);
    if (allMarkers) {
      allMarkers.forEach((markersForBox, idx) => {
        const box = boxes[idx];
        if (!box || !Array.isArray(markersForBox)) return;
          
          markersForBox.forEach(m => {
            // Skip markers with invalid coordinates (0, 0, undefined, null, or very small values)
            if (!m.xPct || !m.yPct || 
                m.xPct < 0.1 || m.yPct < 0.1 ||
                isNaN(m.xPct) || isNaN(m.yPct)) {
              console.warn('[Season Map] Skipping marker with invalid coordinates:', m);
              return;
            }
            
            App.markerHandler.createMarkerPercent(
              m.xPct,
              m.yPct,
              m.color || "#444444",
              box,
              false, // NICHT interaktiv (kein Entfernen per Klick)
              m.player || null
            );
            
            // Restore zone attribute
            const dots = box.querySelectorAll(".marker-dot");
            const lastDot = dots[dots.length - 1];
            if (lastDot && m.zone) {
              lastDot.dataset.zone = m.zone;
            }
          });
        });
    }
    
    // Apply filters after restoring
    this.applyPlayerFilter(true); // Skip stats render - will be called after both filters applied
    
    const savedGoalie = AppStorage.getItem(`seasonMapActiveGoalie_${teamId}`);
    if (savedGoalie) {
      this.filterByGoalies([savedGoalie], true); // Skip stats render - will be called after both filters applied
    } else {
      const allGoalies = this.getAllGoaliesFromData();
      this.filterByGoalies(allGoalies, true); // Skip stats render - will be called after both filters applied
    }
    
    // Reposition markers after rendering to ensure correct placement
    if (App.markerHandler && typeof App.markerHandler.repositionMarkers === 'function') {
      setTimeout(() => {
        App.markerHandler.repositionMarkers();
      }, 100);
    }
    
    // Render heatmap after markers are positioned
    setTimeout(() => {
      this.renderHeatmap();
      // Render goalie statistics (5 zones with percentages and counts)
      this.renderGoalAreaStats();
    }, this.HEATMAP_RENDER_DELAY);
  },
  
  // -----------------------------
  // Heatmap Rendering
  // -----------------------------
  renderHeatmap() {
    const fieldBox = document.getElementById('seasonFieldBox');
    if (!fieldBox) return;
    
    // Remove existing heatmap
    const existingCanvas = fieldBox.querySelector('.heatmap-canvas');
    if (existingCanvas) existingCanvas.remove();
    
    // Create canvas overlay
    const canvas = document.createElement('canvas');
    canvas.className = 'heatmap-canvas';
    
    const img = fieldBox.querySelector('img');
    if (!img) return;
    
    // Compute rendered image rectangle (accounting for object-fit: contain)
    const renderedImageRect = App.markerHandler.computeRenderedImageRect(img);
    if (!renderedImageRect || !renderedImageRect.valid) {
      console.warn('[Season Map] Cannot render heatmap: image rect not available');
      return;
    }
    
    const dpr = Math.max(1, Math.min(this.HEATMAP_MAX_DPR, window.devicePixelRatio || 1));
    
    // Set canvas size to match rendered image in physical pixels (HiDPI aware)
    canvas.width = Math.round(renderedImageRect.width * dpr);
    canvas.height = Math.round(renderedImageRect.height * dpr);
    
    // Validate canvas dimensions
    if (canvas.width === 0 || canvas.height === 0) {
      console.warn('[Season Map] Cannot render heatmap: image not loaded or has zero dimensions');
      return;
    }
    
    // Position canvas at top-left of container (image fills container)
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.position = 'absolute';
    canvas.style.width = `${renderedImageRect.width}px`;
    canvas.style.height = `${renderedImageRect.height}px`;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      console.warn('[Season Map] Cannot render heatmap: canvas context unavailable');
      return;
    }
    ctx.scale(dpr, dpr);
    
    // Get all markers
    const markers = fieldBox.querySelectorAll('.marker-dot');
    
    // Separate markers by ACTUAL COLOR instead of zone
    const greenMarkers = []; // Green markers: Tore erzielt (scored goals)
    const greyMarkers = [];  // Grey markers: Schüsse daneben (missed shots)
    const redMarkers = [];   // Red markers: Gegentore (conceded goals)
    
    markers.forEach(marker => {
      // Skip hidden markers
      if (marker.style.display === 'none') return;
      
      const yPct = parseFloat(marker.dataset.yPctImage) || 0;
      const xPct = parseFloat(marker.dataset.xPctImage) || 0;
      
      // Skip markers with invalid coordinates (0,0 or out of bounds)
      if (xPct < 0.1 || yPct < 0.1 || xPct >= 100 || yPct >= 100) return;
      
      // Determine marker color from backgroundColor
      // Parse RGB values for robust comparison (handles rgb/rgba formats)
      const bgColor = marker.style.backgroundColor || '';
      
      // Parse color to RGB values
      let r = 0, g = 0, b = 0;
      const rgbMatch = bgColor.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (rgbMatch) {
        r = parseInt(rgbMatch[1], 10);
        g = parseInt(rgbMatch[2], 10);
        b = parseInt(rgbMatch[3], 10);
      }
      
      // Helper to check if color is grey (r ≈ g ≈ b within tolerance)
      const isGreyColor = (r, g, b) => {
        return r > 50 && r < 100 && 
               g > 50 && g < 100 && 
               b > 50 && b < 100 && 
               Math.abs(r - g) < 20 && 
               Math.abs(r - b) < 20;
      };
      
      // Categorize by color with tolerance for slight variations
      // Green: rgb(0, 255, 102) - scored goals
      if (r < 50 && g > 200 && b > 50 && b < 150) {
        greenMarkers.push({ x: xPct, y: yPct });
      }
      // Grey: rgb(68, 68, 68) - missed shots
      else if (isGreyColor(r, g, b)) {
        greyMarkers.push({ x: xPct, y: yPct });
      }
      // Red: rgb(255, 0, 0) - conceded goals
      else if (r > 200 && g < 50 && b < 50) {
        redMarkers.push({ x: xPct, y: yPct });
      }
    });
    
    // Draw heatmaps for each color type
    // Green markers (scored goals) → green glow
    this.drawHeatmapZone(ctx, greenMarkers, renderedImageRect.width, renderedImageRect.height, 'rgba(0, 255, 102, 0.6)', dpr);
    
    // Grey markers (missed shots) → grey glow
    this.drawHeatmapZone(ctx, greyMarkers, renderedImageRect.width, renderedImageRect.height, 'rgba(68, 68, 68, 0.6)', dpr);
    
    // Red markers (conceded goals) → red glow
    this.drawHeatmapZone(ctx, redMarkers, renderedImageRect.width, renderedImageRect.height, 'rgba(255, 0, 0, 0.6)', dpr);
    
    fieldBox.appendChild(canvas);
  },
  
  drawHeatmapZone(ctx, markers, width, height, color, dpr = 1) {
    if (markers.length === 0) return;
    
    // Calculate radius proportional to field width so circles scale consistently
    // across all orientations.
    const radiusFactor = this.getHeatmapRadiusFactor();
    const radius = width * radiusFactor;
    
    // Parse base color to extract RGB values
    const baseColorMatch = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!baseColorMatch) {
      console.warn('[Season Map] Invalid color format for heatmap:', color);
      return;
    }
    
    const r = parseInt(baseColorMatch[1], 10);
    const g = parseInt(baseColorMatch[2], 10);
    const b = parseInt(baseColorMatch[3], 10);
    
    // Validate RGB values are in valid range
    if (r < 0 || r > 255 || g < 0 || g > 255 || b < 0 || b > 255) {
      console.warn('[Season Map] Invalid RGB values for heatmap:', { r, g, b });
      return;
    }
    
    // Stage 1: Accumulate additive density on offscreen canvas
    const offscreenCanvas = document.createElement('canvas');
    const physicalWidth = Math.round(width * dpr);
    const physicalHeight = Math.round(height * dpr);
    offscreenCanvas.width = physicalWidth;
    offscreenCanvas.height = physicalHeight;
    const offCtx = offscreenCanvas.getContext('2d');
    if (!offCtx) return;
    offCtx.scale(dpr, dpr);
    offCtx.globalCompositeOperation = 'lighter';
    const centerOpacity = Math.max(0, Math.min(1, this.HEATMAP_GRADIENT_CENTER_OPACITY));
    const midpointOpacity = Math.max(0, Math.min(1, this.HEATMAP_GRADIENT_MIDPOINT_OPACITY));
    const outerOpacity = Math.max(0, Math.min(1, this.HEATMAP_GRADIENT_OUTER_OPACITY));
    const edgeOpacity = Math.max(0, Math.min(1, this.HEATMAP_GRADIENT_EDGE_OPACITY));
    markers.forEach(marker => {
      const x = (marker.x / 100) * width;
      const y = (marker.y / 100) * height;
      
      const gradient = offCtx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0.0, `rgba(0, 0, 0, ${centerOpacity.toFixed(3)})`);
      gradient.addColorStop(0.35, `rgba(0, 0, 0, ${(centerOpacity * midpointOpacity).toFixed(3)})`);
      gradient.addColorStop(0.7, `rgba(0, 0, 0, ${outerOpacity.toFixed(3)})`);
      gradient.addColorStop(0.9, `rgba(0, 0, 0, ${edgeOpacity.toFixed(3)})`);
      gradient.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      
      offCtx.fillStyle = gradient;
      offCtx.beginPath();
      offCtx.arc(x, y, radius, 0, Math.PI * 2);
      offCtx.fill();
    });

    // Stage 2: Apply a soft post-blur to merge neighboring halos
    const blurPx = Math.max(this.HEATMAP_MIN_BLUR_PX, radius * this.HEATMAP_BLUR_FACTOR);
    let densityCanvas = offscreenCanvas;
    let densityCtx = offCtx;
    const blurredOff = document.createElement('canvas');
    blurredOff.width = physicalWidth;
    blurredOff.height = physicalHeight;
    const blurredOffCtx = blurredOff.getContext('2d');
    if (blurredOffCtx) {
      blurredOffCtx.scale(dpr, dpr);
      blurredOffCtx.filter = `blur(${blurPx}px)`;
      blurredOffCtx.drawImage(offscreenCanvas, 0, 0, width, height);
      blurredOffCtx.filter = 'none';
      densityCanvas = blurredOff;
      densityCtx = blurredOffCtx;
    }
    
    const rgbToHsl = (red, green, blue) => {
      const redNorm = red / 255;
      const greenNorm = green / 255;
      const blueNorm = blue / 255;
      const max = Math.max(redNorm, greenNorm, blueNorm);
      const min = Math.min(redNorm, greenNorm, blueNorm);
      const delta = max - min;
      let hue = 0;
      let saturation = 0;
      const lightness = (max + min) / 2;
      if (delta !== 0) {
        const denominator = 1 - Math.abs((2 * lightness) - 1);
        saturation = denominator > 0 ? delta / denominator : 0;
        switch (max) {
          case redNorm:
            hue = ((greenNorm - blueNorm) / delta) % 6;
            break;
          case greenNorm:
            hue = ((blueNorm - redNorm) / delta) + 2;
            break;
          default:
            hue = ((redNorm - greenNorm) / delta) + 4;
            break;
        }
        hue = (hue * 60 + 360) % 360;
      }
      return [hue, saturation, lightness];
    };
    const hslToRgb = (hue, saturation, lightness) => {
      const chroma = (1 - Math.abs((2 * lightness) - 1)) * saturation;
      const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
      const m = lightness - (chroma / 2);
      let redPrime = 0;
      let greenPrime = 0;
      let bluePrime = 0;
      if (hue < 60) {
        redPrime = chroma; greenPrime = x;
      } else if (hue < 120) {
        redPrime = x; greenPrime = chroma;
      } else if (hue < 180) {
        greenPrime = chroma; bluePrime = x;
      } else if (hue < 240) {
        greenPrime = x; bluePrime = chroma;
      } else if (hue < 300) {
        redPrime = x; bluePrime = chroma;
      } else {
        redPrime = chroma; bluePrime = x;
      }
      return [
        Math.round((redPrime + m) * 255),
        Math.round((greenPrime + m) * 255),
        Math.round((bluePrime + m) * 255)
      ];
    };
    
    // Stage 3: Map density alpha and color using HSL saturation/lightness scaling
    // Read physical pixels so density scaling stays crisp on HiDPI backstores.
    const img = densityCtx.getImageData(0, 0, physicalWidth, physicalHeight);
    const data = img.data;
    let hasDensity = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) {
        hasDensity = true;
        break;
      }
    }
    if (!hasDensity) return;
    
    const minOp = this.HEATMAP_MIN_OPACITY;
    const maxOp = this.HEATMAP_MAX_OPACITY;
    const range = maxOp - minOp;
    const power = this.HEATMAP_DENSITY_POWER;
    const densityScale = Math.max(this.HEATMAP_MIN_DENSITY_SCALE, this.HEATMAP_DENSITY_SCALE);
    const targetSaturation = Math.max(0, Math.min(1, this.HEATMAP_TARGET_S_BOOST));
    const baseHsl = rgbToHsl(r, g, b);
    const isNeutralColor = baseHsl[1] < this.HEATMAP_NEUTRAL_SATURATION_THRESHOLD;
    const maxTargetSaturation = isNeutralColor
      ? Math.min(this.HEATMAP_NEUTRAL_MAX_SATURATION, baseHsl[1] + this.HEATMAP_NEUTRAL_SATURATION_BOOST)
      : targetSaturation;
    const saturationDelta = maxTargetSaturation - baseHsl[1];
    const targetLightnessDrop = Math.max(0, Math.min(1, this.HEATMAP_TARGET_L_DROP));
    const minLightnessFactor = isNeutralColor
      ? this.HEATMAP_NEUTRAL_MIN_LIGHTNESS_FACTOR
      : this.HEATMAP_COLORED_MIN_LIGHTNESS_FACTOR;
    
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      
      const ratio = Math.min(1, (alpha / 255) * densityScale);
      const enhanced = Math.pow(ratio, power);
      const opacity = minOp + (enhanced * range);
      const saturation = baseHsl[1] + (saturationDelta * enhanced);
      const minLightness = Math.max(0, baseHsl[2] * minLightnessFactor);
      const lightness = Math.max(minLightness, baseHsl[2] - (targetLightnessDrop * enhanced));
      const [rNew, gNew, bNew] = hslToRgb(baseHsl[0], Math.min(1, saturation), lightness);
      data[i + 3] = Math.round(Math.min(1, opacity) * 255);
      data[i] = rNew;
      data[i + 1] = gNew;
      data[i + 2] = bNew;
    }
    
    densityCtx.putImageData(img, 0, 0);
    
    const previousCompositeOperation = ctx.globalCompositeOperation;
    const previousImageSmoothingEnabled = ctx.imageSmoothingEnabled;
    const previousImageSmoothingQuality = ctx.imageSmoothingQuality;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(densityCanvas, 0, 0, width, height);
    ctx.imageSmoothingEnabled = previousImageSmoothingEnabled;
    ctx.imageSmoothingQuality = previousImageSmoothingQuality;
    ctx.globalCompositeOperation = previousCompositeOperation;
  },
  
  // -----------------------------
  // Export aus Goal Map → Season Map
  // -----------------------------
  exportFromGoalMap() {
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
      console.log('[Season Map Export] Read markers from localStorage:', allMarkers);
    } else {
      // Fallback to DOM reading
      const boxes = Array.from(document.querySelectorAll(App.selectors.torbildBoxes));
      allMarkers = boxes.map(box => {
        const markers = [];
        // Add null check for box
        if (!box) return markers;
        
        box.querySelectorAll(".marker-dot").forEach(dot => {
          // CRITICAL FIX: Read from dataset (image-relative coordinates) instead of style
          // This ensures we export the exact percentages that heatmap uses
          const xPct = parseFloat(dot.dataset.xPctImage) || 0;
          const yPct = parseFloat(dot.dataset.yPctImage) || 0;
          const bg = dot.style.backgroundColor || "";
          
          // Validate parsed coordinates - skip invalid markers (NaN, undefined, or very small values close to 0)
          // The < 0.1 check handles both zero and very small values that are likely invalid
          if (isNaN(xPct) || isNaN(yPct) || xPct < 0.1 || yPct < 0.1) {
            console.warn('[Season Map Export] Skipping marker with invalid coordinates:', { xPct, yPct });
            return;
          }
          
          const playerName = dot.dataset.player || null;
          
          // Determine zone based on box and position
          const zone = dot.dataset.zone || (yPct >= this.VERTICAL_SPLIT_THRESHOLD ? "red" : "green");
          
          markers.push({ xPct, yPct, color: bg, player: playerName, zone });
        });
        return markers;
      });
      console.log('[Season Map Export] Read markers from DOM (fallback):', allMarkers);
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
    // Target format constants for normalization
    const NORMALIZED_PERIODS = 3;
    const NORMALIZED_BUTTONS_PER_PERIOD = 4;
    const NORMALIZED_TOTAL_SLOTS = NORMALIZED_PERIODS * NORMALIZED_BUTTONS_PER_PERIOD; // 12 slots
    
    // Get current time mode to determine how to normalize
    const currentMode = AppStorage.getItem(`goalMapTimeMode_${teamId}`) || '3x20';
    const config = App.goalMap.timeModeConfigs[currentMode];
    
    console.log('[Season Map Export] Normalizing data from mode:', currentMode, config);
    
    // Player-bezogene Zeitdaten übernehmen und normalisieren
    const timeDataWithPlayers = App.helpers.safeJSONParse(`timeDataWithPlayers_${teamId}`, {});
    console.log('[Season Map Export] Original timeDataWithPlayers:', timeDataWithPlayers);
    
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
        const total = Object.values(playerData).reduce((sum, val) => sum + Number(val || 0), 0);
        flattenedScored.push(total);
      }
      
      // Collect conceded (bottom row) - odd indices: 1, 3, 5, 7...
      for (let col = 0; col < config.buttonsPerPeriod; col++) {
        const btnIdx = col * 2 + 1; // Odd indices: 1, 3, 5, 7, 9, etc.
        const key = `${periodNum}_${btnIdx}`;
        const playerData = timeDataWithPlayers[key] || {};
        const total = Object.values(playerData).reduce((sum, val) => sum + Number(val || 0), 0);
        flattenedConceded.push(total);
      }
    }
    
    console.log('[Season Map Export] Flattened scored:', flattenedScored);
    console.log('[Season Map Export] Flattened conceded:', flattenedConceded);
    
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
    
    // Map flattened scored data to normalized format (linear mapping to normalized slots)
    Object.entries(flattenedScoredByPlayer).forEach(([playerName, values]) => {
      const maxSlots = Math.min(values.length, NORMALIZED_TOTAL_SLOTS);
      for (let i = 0; i < maxSlots; i++) {
        const periodIdx = Math.floor(i / NORMALIZED_BUTTONS_PER_PERIOD); // Which period (0, 1, 2)
        const btnIdx = i % NORMALIZED_BUTTONS_PER_PERIOD; // Which button within period (0-3)
        const periodKey = `p${periodIdx + 1}`;
        const normalizedKey = `${periodKey}_${btnIdx}`;
        
        if (!normalizedTimeDataWithPlayers[normalizedKey]) {
          normalizedTimeDataWithPlayers[normalizedKey] = {};
        }
        normalizedTimeDataWithPlayers[normalizedKey][playerName] = values[i];
      }
    });
    
    // Map flattened conceded data to normalized format (linear mapping to normalized slots)
    Object.entries(flattenedConcededByPlayer).forEach(([playerName, values]) => {
      const maxSlots = Math.min(values.length, NORMALIZED_TOTAL_SLOTS);
      for (let i = 0; i < maxSlots; i++) {
        const periodIdx = Math.floor(i / NORMALIZED_BUTTONS_PER_PERIOD); // Which period (0, 1, 2)
        const btnIdx = i % NORMALIZED_BUTTONS_PER_PERIOD; // Which button within period (0-3)
        const periodKey = `p${periodIdx + 1}`;
        const normalizedKey = `${periodKey}_${btnIdx + NORMALIZED_BUTTONS_PER_PERIOD}`; // Add 4 for bottom row
        
        if (!normalizedTimeDataWithPlayers[normalizedKey]) {
          normalizedTimeDataWithPlayers[normalizedKey] = {};
        }
        normalizedTimeDataWithPlayers[normalizedKey][playerName] = values[i];
      }
    });
    
    console.log('[Season Map Export] Normalized timeDataWithPlayers:', normalizedTimeDataWithPlayers);
    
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
    
    // Linear 60-min mapping: Map buttons directly to normalized slots (0-11)
    // Each slot represents 5 minutes (12 slots × 5 min = 60 min)
    // Button N from Goal Map → Slot N in Momentum Chart
    // For shorter games (e.g., 2x25 = 10 chunks), remaining slots stay at 0
    const BUTTONS_PER_PERIOD_TOTAL = NORMALIZED_BUTTONS_PER_PERIOD * 2; // 4 scored + 4 conceded = 8
    const momentumData = {
      p1: new Array(BUTTONS_PER_PERIOD_TOTAL).fill(0),
      p2: new Array(BUTTONS_PER_PERIOD_TOTAL).fill(0),
      p3: new Array(BUTTONS_PER_PERIOD_TOTAL).fill(0)
    };
    
    // Map scored data linearly: slot 0-11 → period/button position
    // Slots 0-3 → p1[0-3], Slots 4-7 → p2[0-3], Slots 8-11 → p3[0-3]
    for (let i = 0; i < Math.min(flattenedScored.length, NORMALIZED_TOTAL_SLOTS); i++) {
      const periodIdx = Math.floor(i / NORMALIZED_BUTTONS_PER_PERIOD); // Which period (0, 1, 2)
      const btnIdx = i % NORMALIZED_BUTTONS_PER_PERIOD; // Which button within period (0-3)
      const periodKey = `p${periodIdx + 1}`;
      
      if (momentumData[periodKey]) {
        momentumData[periodKey][btnIdx] = flattenedScored[i];
      }
    }
    
    // Map conceded data linearly: slot 0-11 → period/button position (offset +4)
    // Slots 0-3 → p1[4-7], Slots 4-7 → p2[4-7], Slots 8-11 → p3[4-7]
    for (let i = 0; i < Math.min(flattenedConceded.length, NORMALIZED_TOTAL_SLOTS); i++) {
      const periodIdx = Math.floor(i / NORMALIZED_BUTTONS_PER_PERIOD); // Which period (0, 1, 2)
      const btnIdx = i % NORMALIZED_BUTTONS_PER_PERIOD; // Which button within period (0-3)
      const periodKey = `p${periodIdx + 1}`;
      
      if (momentumData[periodKey]) {
        momentumData[periodKey][btnIdx + NORMALIZED_BUTTONS_PER_PERIOD] = flattenedConceded[i];
      }
    }
    
    console.log('[Season Map Export] Normalized momentumData:', momentumData);
    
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
  
  // liest die Zeitdaten aus der Goal Map Box
  readTimeTrackingFromBox() {
    const result = {};
    const box = document.getElementById("timeTrackingBox");
    if (!box) return result;
    
    box.querySelectorAll(".period").forEach((period, pIdx) => {
      const key = period.dataset.period || (`p${pIdx}`);
      result[key] = [];
      period.querySelectorAll(".time-btn").forEach(btn => {
        result[key].push(Number(btn.textContent) || 0);
      });
    });
    return result;
  },
  
  // schreibt Zeitdaten in die SeasonMap-Zeitbox
  writeTimeTrackingToBox(timeDataWithPlayers) {
    if (!this.timeTrackingBox || !timeDataWithPlayers) return;
    
    const periods = Array.from(this.timeTrackingBox.querySelectorAll(".period"));
    periods.forEach((period, pIdx) => {
      const periodKey = period.dataset.period || `sp${pIdx}`;
      period.querySelectorAll(".time-btn").forEach((btn, btnIdx) => {
        const buttonId = `${periodKey}_${btnIdx}`;
        const playerData = timeDataWithPlayers[buttonId] || {};
        
        let count = 0;
        if (this.playerFilter) {
          count = playerData[this.playerFilter] || 0;
        } else {
          count = Object.values(playerData).reduce((sum, val) => sum + (Number(val) || 0), 0);
        }
        
        btn.textContent = count;
      });
    });
  },
  
  // Zeitbuttons deaktivieren (read-only)
  initTimeTracking() {
    if (!this.timeTrackingBox) return;
    
    // Allow re-initialization to fix event listener attachment after page refresh/navigation
    if (this.timeTrackingInitialized) {
      console.log("[Season Map] Re-initializing TimeTracking to refresh event listeners...");
      // Continue with re-initialization instead of returning
    } else {
      console.log("[Season Map] First-time TimeTracking initialization...");
    }
    this.timeTrackingInitialized = true;
    
    // Make bottom-row buttons (conceded goals) interactive for goalie assignment
    this.timeTrackingBox.querySelectorAll(".time-btn").forEach((btn, index) => {
      const period = btn.closest(".period");
      const isBottomRow = btn.closest(".period-buttons")?.classList.contains("bottom-row");
      
      if (isBottomRow) {
        // Bottom-row buttons (conceded goals) are interactive
        // Clone button to remove any existing event listeners (prevents duplicates on re-initialization)
        // Note: These buttons are only managed by this module, so removing all listeners is safe.
        const newBtn = btn.cloneNode(true);
        newBtn.disabled = false;
        newBtn.classList.remove("disabled-readonly");
        btn.parentNode.replaceChild(newBtn, btn);
        
        // Add click handler for goalie selection on the new button
        newBtn.addEventListener("click", () => {
          this.handleConcededGoalClick(newBtn, period);
        });
      } else {
        // Top-row buttons (scored goals) remain read-only
        btn.disabled = true;
        btn.classList.add("disabled-readonly");
      }
    });
  },
  
  // Handle click on conceded goal time button (red zone)
  handleConcededGoalClick(btn, period) {
    // Get current goalies from selectedPlayers
    const goalies = App.helpers.getPlayersFromStorage()
      .filter(p => p && p.position === "G")
      .map(g => g.name);
    
    if (goalies.length === 0) {
      alert("No goalies available. Please select goalies in Player Selection first.");
      return;
    }
    
    // Show goalie selection modal
    this.showGoalieSelectionModal(goalies, (selectedGoalie) => {
      if (selectedGoalie) {
        // Get the key for this button
        const periodNum = period.dataset.period;
        const buttons = Array.from(period.querySelectorAll(".time-btn"));
        const btnIndex = buttons.indexOf(btn);
        const key = `${periodNum}_${btnIndex}`;
        
        // Update time data with goalie assignment
        const teamId = App.helpers.getCurrentTeamId();
        let timeDataWithPlayers = App.helpers.safeJSONParse(`seasonMapTimeDataWithPlayers_${teamId}`, {});
        
        if (!timeDataWithPlayers[key]) {
          timeDataWithPlayers[key] = {};
        }
        
        // Increment the count for this goalie
        if (!timeDataWithPlayers[key][selectedGoalie]) {
          timeDataWithPlayers[key][selectedGoalie] = 0;
        }
        timeDataWithPlayers[key][selectedGoalie] += 1;
        
        // Save to localStorage
        AppStorage.setItem(`seasonMapTimeDataWithPlayers_${teamId}`, JSON.stringify(timeDataWithPlayers));
        
        // Update button display
        const total = Object.values(timeDataWithPlayers[key])
          .reduce((sum, val) => sum + Number(val), 0);
        btn.textContent = total;
        
        console.log(`Conceded goal assigned to ${selectedGoalie} at ${key}`);
      }
    });
  },
  
  // Show goalie selection modal
  showGoalieSelectionModal(goalies, callback) {
    const modal = document.getElementById("goalieSelectionModal");
    const list = document.getElementById("goalieSelectionList");
    const confirmBtn = document.getElementById("goalieSelectionConfirm");
    const cancelBtn = document.getElementById("goalieSelectionCancel");
    
    if (!modal || !list || !confirmBtn || !cancelBtn) {
      console.error("Goalie selection modal elements not found");
      return;
    }
    
    // Clear previous content
    list.innerHTML = "";
    
    // Use event delegation instead of adding listeners to each label
    const handleListClick = (e) => {
      const label = e.target.closest('.goalie-option');
      if (label) {
        const radio = label.querySelector('input[type="radio"]');
        if (radio) {
          radio.checked = true;
          confirmBtn.disabled = false;
        }
      }
    };
    
    // Populate with goalies
    goalies.forEach(goalieName => {
      const label = document.createElement("label");
      label.className = "goalie-option";
      
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "goalieSelect";
      radio.value = goalieName;
      
      const span = document.createElement("span");
      span.textContent = goalieName;
      
      label.appendChild(radio);
      label.appendChild(span);
      list.appendChild(label);
    });
    
    // Add event listener to list container
    list.addEventListener("click", handleListClick);
    
    // Disable confirm button initially
    confirmBtn.disabled = true;
    
    // Show modal
    modal.style.display = "flex";
    
    // Handle confirm
    const handleConfirm = () => {
      const selected = list.querySelector('input[name="goalieSelect"]:checked');
      if (selected) {
        callback(selected.value);
      }
      cleanup();
    };
    
    // Handle cancel
    const handleCancel = () => {
      callback(null);
      cleanup();
    };
    
    // Handle background click
    const handleModalClick = (e) => {
      if (e.target === modal) {
        handleCancel();
      }
    };
    
    // Cleanup function
    const cleanup = () => {
      modal.style.display = "none";
      confirmBtn.removeEventListener("click", handleConfirm);
      cancelBtn.removeEventListener("click", handleCancel);
      modal.removeEventListener("click", handleModalClick);
      list.removeEventListener("click", handleListClick);
    };
    
    // Attach event listeners
    confirmBtn.addEventListener("click", handleConfirm);
    cancelBtn.addEventListener("click", handleCancel);
    modal.addEventListener("click", handleModalClick);
  },
  
  // Goal-Area-Statistik (Zonen im Tor)
  renderGoalAreaStats() {
    const seasonMapRoot = document.getElementById("seasonMapPage");
    if (!seasonMapRoot) return;
    
    const goalBoxIds = ["seasonGoalGreenBox", "seasonGoalRedBox"];
    goalBoxIds.forEach(id => {
      const box = document.getElementById(id);
      if (!box) return;
      
      box.querySelectorAll(".goal-area-label").forEach(el => el.remove());
      
      // Filter markers based on box type
      const isRedGoal = (id === "seasonGoalRedBox");
      const markers = Array.from(box.querySelectorAll(".marker-dot")).filter(m => {
        // Skip hidden markers
        if (m.style.display === 'none') return false;
        
        // For red goal box (conceded), use goalie filter
        if (isRedGoal) {
          const teamId = App.helpers.getCurrentTeamId();
          const savedGoalie = AppStorage.getItem(`seasonMapActiveGoalie_${teamId}`);
          if (savedGoalie && savedGoalie !== "") {
            // Specific goalie selected - only show their markers
            return m.dataset.player === savedGoalie;
          }
          // "All Goalies" - show all markers
          return true;
        }
        
        // For green goal box (scored), use player filter
        if (this.playerFilter) {
          return m.dataset.player === this.playerFilter;
        }
        return true;
      });
      
      // Deduplicate markers before counting
      // Note: This deduplicates at the DOM level after rendering, using pixel coordinates
      // Different from export deduplication which operates on data before rendering
      const seen = new Set();
      const uniq = markers.filter(m => {
        const left = Math.round(parseFloat(m.style.left) || 0);
        const top  = Math.round(parseFloat(m.style.top)  || 0);
        // Use null character as separator to avoid conflicts with player names containing colons
        const key = `${left}\0${top}\0${m.dataset.player || ''}\0${box.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      
      const total = uniq.length;
      
      const counts = { tl: 0, tr: 0, bl: 0, bm: 0, br: 0 };
      uniq.forEach(m => {
        const left = parseFloat(m.style.left) || 0;
        const top = parseFloat(m.style.top) || 0;
        if (top < 50) {
          if (left < 50) counts.tl++;
          else counts.tr++;
        } else {
          if (left < 33.3333) counts.bl++;
          else if (left < 66.6667) counts.bm++;
          else counts.br++;
        }
      });
      
      const areas = [
        { key: "tl", x: 25, y: 22 },
        { key: "tr", x: 75, y: 22 },
        { key: "bl", x: 16, y: 75 },
        { key: "bm", x: 50, y: 75 },
        { key: "br", x: 84, y: 75 }
      ];
      
      areas.forEach(a => {
        const cnt = counts[a.key] || 0;
        const pct = total ? Math.round((cnt / total) * 100) : 0;
        const div = document.createElement("div");
        div.className = "goal-area-label";
        div.style.cssText = `
          position: absolute;
          left: ${a.x}%;
          top: ${a.y}%;
          transform: translate(-50%,-50%);
          pointer-events: none;
          font-weight: 800;
          opacity: 0.45;
          font-size: 36px;
          color: #000000;
          text-shadow: 0 1px 2px rgba(255,255,255,0.06);
          line-height: 1;
          user-select: none;
          white-space: nowrap;
        `;
        div.textContent = `${cnt} (${pct}%)`;
        box.appendChild(div);
      });
    });
  },
  
  // Reset NUR für Season Map Anzeige
  reset() {
    if (!confirm("⚠️ Season Map zurücksetzen (Marker + Timeboxen)?")) return;
    
    // Marker entfernen
    document.querySelectorAll("#seasonMapPage .marker-dot").forEach(d => d.remove());
    
    // Time Buttons zurücksetzen
    document.querySelectorAll("#seasonMapPage .time-btn").forEach(btn => btn.textContent = "0");
    
    // LocalStorage Daten löschen
    const teamId = App.helpers.getCurrentTeamId();
    AppStorage.removeItem(`seasonMapMarkers_${teamId}`);
    AppStorage.removeItem(`seasonMapTimeData_${teamId}`);
    AppStorage.removeItem(`seasonMapTimeDataWithPlayers_${teamId}`);
    AppStorage.removeItem(`seasonMapMomentumMarkers_${teamId}`); // Clean up momentum markers too
    AppStorage.removeItem(`seasonMapPlayerFilter_${teamId}`); // Clear saved filter selection
    AppStorage.removeItem(`seasonMapActiveGoalie_${teamId}`); // Clear saved goalie filter selection
    
    // Reset initialization flag to allow re-initialization
    this.timeTrackingInitialized = false;
    
    // Momentum Container leeren (korrekter ID: seasonMapMomentum)
    const momentumContainer = document.getElementById("seasonMapMomentum");
    if (momentumContainer) {
      momentumContainer.innerHTML = "";
    }
    
    // Momentum-Grafik neu rendern mit leeren Daten
    // Timeout benötigt, damit localStorage-Änderungen vor dem Rendering propagiert werden
    if (typeof window.renderSeasonMomentumGraphic === 'function') {
      setTimeout(() => {
        window.renderSeasonMomentumGraphic();
      }, 50);
    }
    
    // Goal Area Labels zurücksetzen (falls vorhanden)
    document.querySelectorAll("#seasonMapPage .goal-area-label").forEach(label => {
      label.textContent = "0";
    });
    
    // Refresh filter dropdowns to clear old player names
    this.refreshPlayerFilters();
    
    console.log('[Season Map] Reset completed - Momentum container cleared and re-rendered');
    
    alert("Season Map reset.");
  },
  
  exportAsImage() {
    const seasonMapPage = document.getElementById("seasonMapPage");

    if (!seasonMapPage) {
      console.error("Season Map page not found");
      return;
    }

    if (typeof html2canvas === 'undefined') {
      console.error("html2canvas is not loaded");
      alert("Export library not loaded. Please refresh the page and try again.");
      return;
    }

    console.log("Generating Season Map image...");

    // Read intrinsic image dimensions before building the export container
    const fieldImgEl = document.querySelector('#seasonFieldBox img');
    const goalGreenImgEl = document.querySelector('#seasonGoalGreenBox img');

    // Fixed export layout constants
    const EXPORT_PADDING = 16;
    const EXPORT_INNER_WIDTH = 800;
    const LAYOUT_GAP = 20;
    const GOAL_GAP = 15;

    // Calculate column widths and layout height based on intrinsic image dimensions.
    // We want the field box height to equal the combined goal column height so the
    // row stays aligned.  Solving:
    //   fieldColWidth * (fieldNH/fieldNW) = goalColWidth * (goalNH/goalNW) * n + GOAL_GAP*(n-1)
    //   fieldColWidth + LAYOUT_GAP + goalColWidth = EXPORT_INNER_WIDTH
    let fieldColWidth, goalColWidth, layoutHeight, goalBoxHeight;
    // Derive goal count dynamically so this works if the layout structure ever changes
    const goalCount = seasonMapPage.querySelectorAll('.goal-img-box').length || 2;

    if (fieldImgEl && fieldImgEl.naturalWidth > 0 && goalGreenImgEl && goalGreenImgEl.naturalWidth > 0) {
      const fa = fieldImgEl.naturalHeight / fieldImgEl.naturalWidth;
      const ga = goalGreenImgEl.naturalHeight / goalGreenImgEl.naturalWidth;
      const n = goalCount;
      // fc * fa = (IW - LG - fc) * ga * n + GOAL_GAP * (n - 1)
      // fc * (fa + ga*n) = (IW - LG) * ga * n + GOAL_GAP * (n - 1)
      fieldColWidth = Math.round(((EXPORT_INNER_WIDTH - LAYOUT_GAP) * ga * n + GOAL_GAP * (n - 1)) / (fa + ga * n));
      goalColWidth = EXPORT_INNER_WIDTH - LAYOUT_GAP - fieldColWidth;
      layoutHeight = Math.round(fieldColWidth * fa);
      goalBoxHeight = Math.round((layoutHeight - GOAL_GAP * (goalCount - 1)) / goalCount);
    } else {
      // Fallback proportions pre-calculated for the Inline images:
      // field 428×825 (fa≈1.93), goals 543×332 (ga≈0.61), goalCount=2,
      // EXPORT_INNER_WIDTH=800, LAYOUT_GAP=20, GOAL_GAP=15
      fieldColWidth = 308;
      goalColWidth = 472;
      layoutHeight = 594;
      goalBoxHeight = 290;
    }

    // Filter info
    const playerFilter = this.playerFilter || "All Players";
    const goalieSelect = document.getElementById("seasonMapGoalieFilter");
    const goalieFilter = (goalieSelect && goalieSelect.value) ? goalieSelect.value : "All Goalies";

    // =========================================================
    // Build the export container entirely from scratch so that
    // CSS media queries (e.g. landscape orientation rules) cannot
    // bleed into the exported image.  No layout clone is used.
    // =========================================================
    const exportContainer = document.createElement('div');
    exportContainer.style.cssText = `
      position: absolute;
      left: -9999px;
      background-color: #ffffff;
      padding: ${EXPORT_PADDING}px;
      width: ${EXPORT_INNER_WIDTH + EXPORT_PADDING * 2}px;
    `;

    // Header
    const header = document.createElement('div');
    header.style.cssText = `
      padding: 12px 16px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 18px;
      font-weight: 700;
      color: #000000;
      background: #ffffff;
      margin-bottom: 16px;
      text-align: center;
      border-bottom: 2px solid #333;
    `;
    header.textContent = `Player: ${playerFilter} | Goalie: ${goalieFilter}`;
    exportContainer.appendChild(header);

    // Layout row — inline pixel styles only, no class names that CSS could override
    const layoutDiv = document.createElement('div');
    layoutDiv.style.cssText = `
      display: flex;
      flex-direction: row;
      width: ${EXPORT_INNER_WIDTH}px;
      height: ${layoutHeight}px;
      align-items: stretch;
      gap: ${LAYOUT_GAP}px;
    `;

    // ---- Field column ----
    const fieldCol = document.createElement('div');
    fieldCol.style.cssText = `
      flex: none;
      width: ${fieldColWidth}px;
      height: ${layoutHeight}px;
      position: relative;
    `;

    const fieldBox = document.createElement('div');
    fieldBox.style.cssText = `
      position: relative;
      width: ${fieldColWidth}px;
      height: ${layoutHeight}px;
      background-color: #ffffff;
      overflow: hidden;
    `;

    // Field image — fills box exactly (dimensions already match intrinsic aspect ratio)
    const fieldImg = document.createElement('img');
    fieldImg.src = fieldImgEl ? fieldImgEl.src : 'Spielfeld Overlay Inline.png';
    fieldImg.style.cssText = `
      display: block;
      width: 100%;
      height: 100%;
      object-fit: fill;
    `;
    fieldBox.appendChild(fieldImg);

    // Copy heatmap canvas pixel data into a fresh canvas element
    const originalCanvas = document.querySelector('#seasonFieldBox .heatmap-canvas');
    if (originalCanvas) {
      const canvasCopy = document.createElement('canvas');
      canvasCopy.width = originalCanvas.width;
      canvasCopy.height = originalCanvas.height;
      canvasCopy.style.cssText = `
        position: absolute;
        left: 0;
        top: 0;
        width: ${fieldColWidth}px;
        height: ${layoutHeight}px;
        pointer-events: none;
      `;
      canvasCopy.getContext('2d').drawImage(originalCanvas, 0, 0);
      fieldBox.appendChild(canvasCopy);
    }

    // Clone marker-dots using image-relative dataset coordinates so that
    // the current screen layout (object-fit letterboxing) has no effect
    const originalFieldBox = document.getElementById('seasonFieldBox');
    if (originalFieldBox) {
      originalFieldBox.querySelectorAll('.marker-dot').forEach(dot => {
        if (dot.style.display === 'none') return;
        const xPct = parseFloat(dot.dataset.xPctImage);
        const yPct = parseFloat(dot.dataset.yPctImage);
        if (isNaN(xPct) || isNaN(yPct)) return;
        const newDot = document.createElement('div');
        newDot.style.cssText = `
          position: absolute;
          left: ${xPct}%;
          top: ${yPct}%;
          transform: translate(-50%, -50%);
          width: 8px;
          height: 8px;
          border-radius: 50%;
          border: 1px solid #000;
          box-shadow: 0 0 2px rgba(0,0,0,0.5);
          background-color: ${dot.style.backgroundColor};
          pointer-events: none;
        `;
        fieldBox.appendChild(newDot);
      });
    }

    fieldCol.appendChild(fieldBox);
    layoutDiv.appendChild(fieldCol);

    // ---- Goal column ----
    const goalCol = document.createElement('div');
    goalCol.style.cssText = `
      flex: none;
      display: flex;
      flex-direction: column;
      width: ${goalColWidth}px;
      height: ${layoutHeight}px;
      gap: ${GOAL_GAP}px;
    `;

    const goalBoxDefs = [
      { id: 'seasonGoalGreenBox', fallbackSrc: 'Tor Grün.png'  },
      { id: 'seasonGoalRedBox',   fallbackSrc: 'Tor Rot.png'   }
    ];

    goalBoxDefs.forEach(def => {
      const originalGoalBox = document.getElementById(def.id);
      if (!originalGoalBox) return;

      const imgEl = originalGoalBox.querySelector('img');

      const goalBox = document.createElement('div');
      goalBox.style.cssText = `
        position: relative;
        flex: none;
        width: ${goalColWidth}px;
        height: ${goalBoxHeight}px;
        background-color: #ffffff;
        overflow: hidden;
      `;

      // Goal image — fills box exactly
      const goalImg = document.createElement('img');
      goalImg.src = (imgEl && imgEl.src) ? imgEl.src : def.fallbackSrc;
      goalImg.style.cssText = `
        display: block;
        width: 100%;
        height: 100%;
        object-fit: fill;
      `;
      goalBox.appendChild(goalImg);

      // Clone marker-dots using image-relative dataset coordinates
      originalGoalBox.querySelectorAll('.marker-dot').forEach(dot => {
        if (dot.style.display === 'none') return;
        const xPct = parseFloat(dot.dataset.xPctImage);
        const yPct = parseFloat(dot.dataset.yPctImage);
        if (isNaN(xPct) || isNaN(yPct)) return;
        const newDot = document.createElement('div');
        newDot.style.cssText = `
          position: absolute;
          left: ${xPct}%;
          top: ${yPct}%;
          transform: translate(-50%, -50%);
          width: 8px;
          height: 8px;
          border-radius: 50%;
          border: 1px solid #000;
          box-shadow: 0 0 2px rgba(0,0,0,0.5);
          background-color: ${dot.style.backgroundColor};
          pointer-events: none;
        `;
        goalBox.appendChild(newDot);
      });

      // Clone goal-area-label text overlays (they use % positions and are safe to clone)
      originalGoalBox.querySelectorAll('.goal-area-label').forEach(label => {
        const labelClone = label.cloneNode(true);
        goalBox.appendChild(labelClone);
      });

      goalCol.appendChild(goalBox);
    });

    layoutDiv.appendChild(goalCol);
    exportContainer.appendChild(layoutDiv);

    // Clone the momentum container (no orientation-sensitive layout inside)
    const momentumContainer = seasonMapPage.querySelector('#seasonMapMomentum');
    if (momentumContainer) {
      const momentumClone = momentumContainer.cloneNode(true);
      exportContainer.appendChild(momentumClone);
    }

    document.body.appendChild(exportContainer);

    const cleanupTempContainer = () => {
      if (document.body.contains(exportContainer)) {
        document.body.removeChild(exportContainer);
      }
    };

    html2canvas(exportContainer, {
      scale: 2,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      allowTaint: true
    }).then(canvas => {
      cleanupTempContainer();

      canvas.toBlob(blob => {
        if (!blob) {
          alert("Error: Failed to create image blob");
          return;
        }

        try {
          const date = App.helpers.getCurrentDateString();
          // Filename includes filter info - sanitize player name for filename
          const filterSuffix = playerFilter !== "All Players"
            ? `_${playerFilter.replace(/[^a-zA-Z0-9]/g, '_')}`
            : '';
          const filename = `season_map_${date}${filterSuffix}.png`;

          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = filename;
          link.style.display = 'none';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(link.href);

          console.log("Season Map export completed:", filename);
        } catch (error) {
          console.error("Error creating download:", error);
          alert("Error creating download: " + error.message);
        }
      }, 'image/png');
    }).catch(error => {
      cleanupTempContainer();
      console.error("Error capturing season map:", error);
      alert("Error capturing season map: " + error.message);
    });
  }
};
