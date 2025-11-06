let sceneGraph = {
  currentScene: "start",
  scenes: {
    "start": {
      name: "start",
      curves: [
        {
          id: 0,
          points: [{x: 100, y: 300}, {x: 700, y: 300}],
          text: "the ancient door beckons",  // Single text string
          type: 'line',
          next: null  // Just one next: {scene: "sceneName", curves: [curveId]}
        }
      ]
    }
  }
};

let currentScene = "start";
let currentCurves = [0];  // Array of active curve indices
let typedText = "";
let targetText = "";
let charAnimations = [];
let awaitingTransition = false;  // True when curves complete, waiting for ENTER

// Editor state
let editorMode = false;
let selectedCurve = 0;
let dragMode = 'none'; // 'none', 'point', 'curve', 'canvas'
let dragIndex = -1;
let dragOffset = {x: 0, y: 0};
let showPanel = true;

// Camera state
let cameraOffset = {x: 0, y: 0};
let cameraZoom = 1.0;
let cameraDragStart = {x: 0, y: 0};

// Undo/redo state
let undoStack = [];
let redoStack = [];
const MAX_UNDO = 50;

// Transition state
let transitioning = false;
let transitionProgress = 0;
let transitionFrom = null;
let transitionTo = null;
let transitionDuration = 0;

function setup() {
  createCanvas(1200, 600);
  textFont('monospace');
  textSize(16);
  
  initCurrentCurves();
}

function initCurrentCurves() {
  if (transitioning) return;

  let scene = sceneGraph.scenes[currentScene];

  // Build target text from the first active curve
  if (currentCurves.length > 0) {
    let firstCurve = scene.curves[currentCurves[0]];
    targetText = firstCurve.text || "";
  } else {
    targetText = "";
  }

  typedText = "";
  awaitingTransition = false;
  window.charAnimState = {};  // Reset animation state
  initCharAnimations();
}

function initCharAnimations() {
  charAnimations = [];
  for (let i = 0; i < targetText.length; i++) {
    charAnimations.push({
      typed: false,
      typedTime: 0,
      bounceScale: 1.0
    });
  }
}

// Undo/Redo functions
function saveState() {
  let state = JSON.stringify(sceneGraph);
  undoStack.push(state);
  if (undoStack.length > MAX_UNDO) {
    undoStack.shift();
  }
  redoStack = []; // Clear redo stack on new action
}

function undo() {
  if (undoStack.length > 0) {
    redoStack.push(JSON.stringify(sceneGraph));
    let state = undoStack.pop();
    sceneGraph = JSON.parse(state);
  }
}

function redo() {
  if (redoStack.length > 0) {
    undoStack.push(JSON.stringify(sceneGraph));
    let state = redoStack.pop();
    sceneGraph = JSON.parse(state);
  }
}

// Camera helpers
function screenToWorld(x, y) {
  return {
    x: (x - cameraOffset.x) / cameraZoom,
    y: (y - cameraOffset.y) / cameraZoom
  };
}

function worldToScreen(x, y) {
  return {
    x: x * cameraZoom + cameraOffset.x,
    y: y * cameraZoom + cameraOffset.y
  };
}

function applyCameraTransform() {
  translate(cameraOffset.x, cameraOffset.y);
  scale(cameraZoom);
}

function isCurveComplete() {
  return typedText.length === targetText.length;
}

function getNextDestination() {
  let scene = sceneGraph.scenes[currentScene];

  // For now, just check the first active curve
  // (Later we can handle multi-curve matching)
  if (currentCurves.length > 0) {
    let curve = scene.curves[currentCurves[0]];
    return curve.next;
  }

  return null;
}

function startTransition(toScene, toCurves) {
  if (!sceneGraph.scenes[toScene]) return;

  transitioning = true;
  transitionFrom = currentScene;
  transitionTo = toScene;
  transitionProgress = 0;
  transitionDuration = 1000; // ms

  // Store the target curves for after transition
  window.targetCurves = toCurves;
}

function draw() {
  background(255);

  if (editorMode) {
    drawEditor();
  } else {
    if (transitioning) {
      drawTransition();
    } else {
      drawGame();
    }
  }
}

function drawTransition() {
  let fromScene = sceneGraph.scenes[transitionFrom];
  let toScene = sceneGraph.scenes[transitionTo];

  transitionProgress += deltaTime;
  let t = constrain(transitionProgress / transitionDuration, 0, 1);
  // Ease in-out
  t = t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2;

  // Draw fading from scene
  push();
  tint(255, 255 * (1 - t));
  // Just draw the completed text for the from scene
  let fromCurve = fromScene.curves[fromScene.curves.length - 1];
  let fromText = fromCurve.text || "";
  let positions = getTextPositions(fromCurve, fromText);
  noStroke();
  fill(0, 255 * (1 - t));
  for (let i = 0; i < fromText.length; i++) {
    let char = fromText[i];
    let pos = positions[i];
    push();
    translate(pos.x, pos.y);
    rotate(pos.angle);
    textAlign(CENTER, CENTER);
    textSize(24);
    text(char, 0, 0);
    pop();
  }
  pop();

  // Draw fading in to scene
  push();
  let toCurve = toScene.curves[0];
  let toText = toCurve.text || "";
  let toPositions = getTextPositions(toCurve, toText);
  noStroke();
  fill(0, 255 * t);
  for (let i = 0; i < toText.length; i++) {
    let char = toText[i];
    let pos = toPositions[i];
    push();
    translate(pos.x, pos.y);
    rotate(pos.angle);
    textAlign(CENTER, CENTER);
    textSize(24);
    text(char, 0, 0);
    pop();
  }
  pop();

  // Check if transition is complete
  if (transitionProgress >= transitionDuration) {
    transitioning = false;
    currentScene = transitionTo;
    currentCurves = window.targetCurves || [0];
    delete window.targetCurves;
    initCurrentCurves();
  }

  // UI
  fill(0, 100);
  textAlign(LEFT);
  textSize(16);
  text(`Transitioning: ${transitionFrom} -> ${transitionTo}`, 10, 20);
}

function drawGame() {
  let scene = sceneGraph.scenes[currentScene];
  let currentTime = millis();

  // Draw all curves in scene with dashed lines
  for (let i = 0; i < scene.curves.length; i++) {
    let isActive = currentCurves.includes(i);
    stroke(isActive ? color(150, 40) : color(220, 20));
    strokeWeight(isActive ? 1 : 0.5);
    noFill();

    // Draw dashed line
    drawDashedSpline(scene.curves[i], 8, 4);
  }

  // Draw text for all active curves
  noStroke();
  for (let i = 0; i < currentCurves.length; i++) {
    let curveIdx = currentCurves[i];
    let curve = scene.curves[curveIdx];
    let curveText = curve.text || "";
    let positions = getTextPositions(curve, curveText);

    for (let charIdx = 0; charIdx < curveText.length; charIdx++) {
      let char = curveText[charIdx];
      let pos = positions[charIdx % positions.length];  // Wrap if text longer than curve

      // Check if this character has been typed
      let isTyped = charIdx < typedText.length && char === typedText[charIdx];

      // Animation state
      let animKey = curveIdx * 10000 + charIdx;
      if (!window.charAnimState) window.charAnimState = {};
      if (!window.charAnimState[animKey]) {
        window.charAnimState[animKey] = {
          typed: false,
          typedTime: 0,
          bounceScale: 1.0
        };
      }
      let anim = window.charAnimState[animKey];

      if (isTyped && !anim.typed) {
        anim.typed = true;
        anim.typedTime = currentTime;
      }

      if (anim.typed) {
        let timeSinceTyped = currentTime - anim.typedTime;
        if (timeSinceTyped < 300) {
          let bounceT = timeSinceTyped / 300;
          anim.bounceScale = 1 + 0.5 * sin(bounceT * PI * 3) * (1 - bounceT);
        } else {
          anim.bounceScale = 1.0;
        }
      }

      let wobbleX = 0;
      let wobbleY = 0;
      if (anim.typed) {
        let wobbleSpeed = 0.002;
        let wobbleAmount = 0.8;
        wobbleX = sin(currentTime * wobbleSpeed + charIdx * 0.5) * wobbleAmount;
        wobbleY = cos(currentTime * wobbleSpeed * 1.3 + charIdx * 0.7) * wobbleAmount * 0.5;
      }

      fill(0, isTyped ? 255 : 127);

      push();
      translate(pos.x + wobbleX, pos.y + wobbleY);
      rotate(pos.angle);
      scale(anim.bounceScale);
      textAlign(CENTER, CENTER);
      textSize(24);
      text(char, 0, 0);
      pop();
    }
  }

  // Cursor (on first active curve)
  if (!awaitingTransition && currentCurves.length > 0 && typedText.length < targetText.length) {
    let curve = scene.curves[currentCurves[0]];
    let curveText = curve.text || "";
    let positions = getTextPositions(curve, curveText);
    let cursorPos = positions[typedText.length % positions.length];
    fill(0, 127);
    noStroke();
    ellipse(cursorPos.x, cursorPos.y + 10, 4, 4);
  }

  // UI
  fill(0, 100);
  textAlign(LEFT);
  textSize(16);
  text(`Scene: ${scene.name} | Curves: ${currentCurves.join(',')} | ${typedText.length}/${targetText.length}`, 10, 20);
  text(`TAB: editor`, 10, 40);

  // Show next destination when awaiting cross-scene transition
  if (awaitingTransition) {
    let next = getNextDestination();

    if (next) {
      let targetScene = sceneGraph.scenes[next.scene];
      if (targetScene) {
        // Draw a subtle prompt
        fill(0, 180);
        noStroke();
        rect(10, height - 60, width - 20, 50);

        fill(255, 220);
        textSize(15);
        textAlign(LEFT);
        text(`Press ENTER to continue → [${next.scene}]`, 20, height - 35);

        textSize(12);
        let curveTexts = next.curves.map(idx => {
          let c = targetScene.curves[idx];
          return c ? `"${c.text}"` : '?';
        }).join(' + ');
        text(`  ${curveTexts}`, 20, height - 18);
      }
    }
  }
}

function drawEditor() {
  let scene = sceneGraph.scenes[currentScene];
  let panelWidth = showPanel ? 250 : 0;
  let canvasArea = {x: panelWidth, y: 0, w: width - panelWidth, h: height};

  // Draw canvas area background
  fill(250);
  noStroke();
  rect(canvasArea.x, canvasArea.y, canvasArea.w, canvasArea.h);

  // Apply camera transform for canvas content
  push();
  translate(panelWidth, 0); // Offset for panel
  applyCameraTransform();

  // Draw grid
  stroke(230);
  strokeWeight(1 / cameraZoom);
  let gridSize = 50;
  let startX = floor((-cameraOffset.x / cameraZoom) / gridSize) * gridSize;
  let startY = floor((-cameraOffset.y / cameraZoom) / gridSize) * gridSize;
  let endX = startX + (canvasArea.w / cameraZoom) + gridSize;
  let endY = startY + (canvasArea.h / cameraZoom) + gridSize;

  for (let x = startX; x <= endX; x += gridSize) {
    line(x, startY, x, endY);
  }
  for (let y = startY; y <= endY; y += gridSize) {
    line(startX, y, endX, y);
  }

  // Draw curves
  for (let i = 0; i < scene.curves.length; i++) {
    let curve = scene.curves[i];
    let isSelected = i === selectedCurve;

    // Draw curve
    stroke(isSelected ? color(255, 0, 0) : color(100));
    strokeWeight((isSelected ? 2 : 1) / cameraZoom);
    noFill();
    drawSpline(curve);

    // Draw points
    for (let j = 0; j < curve.points.length; j++) {
      let p = curve.points[j];
      fill(isSelected ? color(255, 0, 0) : color(100));
      noStroke();
      let size = (isSelected ? 8 : 4) / cameraZoom;
      ellipse(p.x, p.y, size, size);

      // Point labels for selected curve
      if (isSelected) {
        fill(0);
        textAlign(CENTER);
        textSize(12 / cameraZoom);
        text(j, p.x, p.y - 12 / cameraZoom);
      }
    }

    // Draw text preview
    if (curve.points.length >= 2 && curve.text) {
      let curveText = curve.text;
      let positions = getTextPositions(curve, curveText);
      noStroke();
      fill(isSelected ? color(0) : color(100, 100));

      for (let k = 0; k < curveText.length; k++) {
        let char = curveText[k];
        let pos = positions[k];

        push();
        translate(pos.x, pos.y);
        rotate(pos.angle);
        textAlign(CENTER, CENTER);
        textSize((isSelected ? 16 : 12) / cameraZoom);
        text(char, 0, 0);
        pop();
      }
    }
  }

  pop(); // End camera transform

  // Draw panel (no camera transform)
  if (showPanel) {
    drawPanel(scene);
  }

  // Status bar (no camera transform)
  fill(0);
  textAlign(LEFT);
  textSize(11);
  text(`TAB: game | P: panel | ↑↓: curves | SPACE+drag: pan | Scroll: zoom | Shift+click: insert | Alt+drag: move curve | DEL: point | Ctrl+Z: undo`, panelWidth + 10, height - 10);
}

function drawPanel(scene) {
  // Panel background
  fill(230);
  stroke(200);
  rect(0, 0, 250, height);

  // Scene selector
  fill(0);
  textAlign(LEFT);
  textSize(14);
  text("SCENE", 10, 20);

  fill(200);
  stroke(100);
  rect(60, 8, 180, 20);

  fill(0);
  textAlign(CENTER);
  textSize(12);
  text(scene.name, 150, 22);

  // Scene buttons
  fill(180);
  stroke(100);
  rect(10, 35, 52, 18);
  rect(67, 35, 52, 18);
  rect(124, 35, 52, 18);
  rect(181, 35, 54, 18);

  fill(0);
  textSize(10);
  text("NEW", 36, 47);
  text("SWITCH", 93, 47);
  text("DELETE", 150, 47);
  text("NEXT", 208, 47);

  fill(0);
  textAlign(LEFT);
  textSize(14);
  text("CURVES", 10, 68);

  let y = 88;
  for (let i = 0; i < scene.curves.length; i++) {
    let curve = scene.curves[i];
    let isSelected = i === selectedCurve;
    
    // Curve item background
    if (isSelected) {
      fill(200);
      noStroke();
      rect(5, y - 15, 240, 60);
    }
    
    // Curve info
    fill(isSelected ? color(0) : color(60));
    textSize(12);
    text(`Curve ${i}`, 10, y);
    text(`Points: ${curve.points.length}`, 10, y + 15);
    let curveText = curve.text || "";
    text(`"${curveText.substring(0, 20)}${curveText.length > 20 ? '...' : ''}"`, 10, y + 30);
    
    // Buttons
    if (isSelected) {
      fill(180);
      stroke(100);
      rect(160, y - 10, 35, 15);
      rect(200, y - 10, 35, 15);
      rect(160, y + 8, 35, 15);
      rect(200, y + 8, 35, 15);
      rect(160, y + 26, 75, 15);

      fill(0);
      textAlign(CENTER);
      textSize(10);
      text("TEXT", 177, y);
      text("ADD", 217, y);
      text("DEL", 177, y + 18);
      text("DUP", 217, y + 18);

      let typeLabel = curve.type === 'smooth' ? "SMOOTH" : "LINE";
      text(typeLabel, 197.5, y + 36);
    }
    
    y += 70;
  }
  
  // Add new curve button
  fill(180);
  stroke(100);
  rect(10, y, 230, 25);
  fill(0);
  textAlign(CENTER);
  textSize(12);
  text("+ ADD NEW CURVE", 125, y + 16);
}

function getTextPositions(spline, text) {
  // If text is provided, use it; otherwise use spline.text
  if (!text) {
    text = spline.text || "";
  }

  let positions = [];

  for (let i = 0; i < text.length; i++) {
    let t = text.length > 1 ? i / (text.length - 1) : 0.5;
    let pos = getPointOnSpline(spline, t);
    let nextT = text.length > 1 ? (i + 0.01) / (text.length - 1) : 0.51;
    let nextPos = getPointOnSpline(spline, nextT);
    let angle = atan2(nextPos.y - pos.y, nextPos.x - pos.x);

    positions.push({x: pos.x, y: pos.y, angle: angle});
  }

  return positions;
}

function drawSpline(spline) {
  if (spline.points.length < 2) return;

  if (spline.type === 'smooth' && spline.points.length >= 3) {
    // Draw Catmull-Rom spline
    noFill();
    beginShape();

    // Sample the curve
    let samples = 50;
    for (let i = 0; i <= samples; i++) {
      let t = i / samples;
      let pos = getPointOnSpline(spline, t);
      vertex(pos.x, pos.y);
    }

    endShape();
  } else {
    // Draw simple polyline
    beginShape();
    for (let p of spline.points) {
      vertex(p.x, p.y);
    }
    endShape();
  }
}

function drawDashedSpline(spline, dashLength, gapLength) {
  if (spline.points.length < 2) return;

  let samples = 100;
  let points = [];

  // Sample the spline
  for (let i = 0; i <= samples; i++) {
    let t = i / samples;
    let pos = getPointOnSpline(spline, t);
    points.push(pos);
  }

  // Draw dashed line
  let totalDist = 0;
  let dashOn = true;
  let dashDist = 0;

  for (let i = 0; i < points.length - 1; i++) {
    let p1 = points[i];
    let p2 = points[i + 1];
    let segmentDist = dist(p1.x, p1.y, p2.x, p2.y);

    let segmentProgress = 0;
    while (segmentProgress < segmentDist) {
      let remainingInDash = (dashOn ? dashLength : gapLength) - dashDist;
      let distToTravel = min(remainingInDash, segmentDist - segmentProgress);

      let t1 = segmentProgress / segmentDist;
      let t2 = (segmentProgress + distToTravel) / segmentDist;

      let x1 = lerp(p1.x, p2.x, t1);
      let y1 = lerp(p1.y, p2.y, t1);
      let x2 = lerp(p1.x, p2.x, t2);
      let y2 = lerp(p1.y, p2.y, t2);

      if (dashOn) {
        line(x1, y1, x2, y2);
      }

      dashDist += distToTravel;
      segmentProgress += distToTravel;

      if (dashDist >= (dashOn ? dashLength : gapLength)) {
        dashOn = !dashOn;
        dashDist = 0;
      }
    }
  }
}

// Catmull-Rom spline interpolation
function catmullRom(t, p0, p1, p2, p3) {
  let t2 = t * t;
  let t3 = t2 * t;

  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2*p0 - 5*p1 + 4*p2 - p3) * t2 +
    (-p0 + 3*p1 - 3*p2 + p3) * t3
  );
}

function getPointOnSpline(spline, t) {
  t = constrain(t, 0, 1);

  if (spline.points.length < 2) return {x: 0, y: 0};

  if (spline.type === 'smooth' && spline.points.length >= 3) {
    // Catmull-Rom spline with arc-length parameterization
    let n = spline.points.length;

    // Build arc-length table
    let arcLengths = [0];
    let totalLength = 0;
    let samples = 100;

    for (let seg = 0; seg < n - 1; seg++) {
      let p0 = spline.points[Math.max(0, seg - 1)];
      let p1 = spline.points[seg];
      let p2 = spline.points[seg + 1];
      let p3 = spline.points[Math.min(n - 1, seg + 2)];

      let prevX = p1.x;
      let prevY = p1.y;

      for (let i = 1; i <= samples; i++) {
        let segT = i / samples;
        let x = catmullRom(segT, p0.x, p1.x, p2.x, p3.x);
        let y = catmullRom(segT, p0.y, p1.y, p2.y, p3.y);

        let segLen = dist(prevX, prevY, x, y);
        totalLength += segLen;

        prevX = x;
        prevY = y;
      }
      arcLengths.push(totalLength);
    }

    // Find segment based on arc length
    let targetDist = t * totalLength;
    let segIndex = 0;

    for (let i = 0; i < arcLengths.length - 1; i++) {
      if (targetDist >= arcLengths[i] && targetDist <= arcLengths[i + 1]) {
        segIndex = i;
        break;
      }
    }

    // Binary search for the right t value in this segment
    let p0 = spline.points[Math.max(0, segIndex - 1)];
    let p1 = spline.points[segIndex];
    let p2 = spline.points[Math.min(n - 1, segIndex + 1)];
    let p3 = spline.points[Math.min(n - 1, segIndex + 2)];

    let segStartLen = arcLengths[segIndex];
    let segEndLen = arcLengths[segIndex + 1];
    let segT = (targetDist - segStartLen) / (segEndLen - segStartLen);
    segT = constrain(segT, 0, 1);

    return {
      x: catmullRom(segT, p0.x, p1.x, p2.x, p3.x),
      y: catmullRom(segT, p0.y, p1.y, p2.y, p3.y)
    };
  } else {
    // Simple polyline with arc-length parameterization
    let totalLength = 0;
    let lengths = [];

    for (let i = 0; i < spline.points.length - 1; i++) {
      let len = dist(
        spline.points[i].x, spline.points[i].y,
        spline.points[i+1].x, spline.points[i+1].y
      );
      lengths.push(len);
      totalLength += len;
    }

    let targetDist = t * totalLength;
    let accum = 0;

    for (let i = 0; i < lengths.length; i++) {
      if (accum + lengths[i] >= targetDist) {
        let segT = (targetDist - accum) / lengths[i];
        let p0 = spline.points[i];
        let p1 = spline.points[i+1];
        return {
          x: lerp(p0.x, p1.x, segT),
          y: lerp(p0.y, p1.y, segT)
        };
      }
      accum += lengths[i];
    }

    return spline.points[spline.points.length - 1];
  }
}

function mousePressed(event) {
  if (!editorMode) return;

  let scene = sceneGraph.scenes[currentScene];
  let panelWidth = showPanel ? 250 : 0;

  // Check panel clicks
  if (mouseX < panelWidth && showPanel) {
    handlePanelClick(scene);
    return;
  }

  // Convert to world coordinates
  let worldPos = screenToWorld(mouseX - panelWidth, mouseY);

  // Check for spacebar + mouse for panning
  if (keyIsDown(32)) { // SPACE
    dragMode = 'canvas';
    cameraDragStart = {x: mouseX, y: mouseY};
    return;
  }

  let curve = scene.curves[selectedCurve];

  // Check for point dragging
  for (let i = 0; i < curve.points.length; i++) {
    let p = curve.points[i];
    let screenP = worldToScreen(p.x, p.y);
    if (dist(mouseX - panelWidth, mouseY, screenP.x, screenP.y) < 10) {
      saveState();
      dragMode = 'point';
      dragIndex = i;
      dragOffset.x = worldPos.x - p.x;
      dragOffset.y = worldPos.y - p.y;
      return;
    }
  }

  // Check for clicking on curve path (for inserting points)
  if (mouseButton === CENTER || (mouseButton === LEFT && keyIsDown(SHIFT))) {
    let closestT = -1;
    let minDist = 15 / cameraZoom; // threshold in world space

    for (let t = 0; t <= 1; t += 0.01) {
      let pos = getPointOnSpline(curve, t);
      let screenP = worldToScreen(pos.x, pos.y);
      let d = dist(mouseX - panelWidth, mouseY, screenP.x, screenP.y);
      if (d < minDist * cameraZoom) {
        closestT = t;
        minDist = d / cameraZoom;
      }
    }

    if (closestT >= 0) {
      saveState();
      let newPoint = getPointOnSpline(curve, closestT);
      // Find which segment to insert into
      let segmentIndex = Math.min(
        Math.floor(closestT * (curve.points.length - 1)),
        curve.points.length - 2
      );
      curve.points.splice(segmentIndex + 1, 0, {x: newPoint.x, y: newPoint.y});
      return;
    }
  }

  // Check for Alt + click to drag entire curve
  if (keyIsDown(ALT)) {
    // Check if click is near any point of the selected curve
    for (let i = 0; i < curve.points.length; i++) {
      let p = curve.points[i];
      let screenP = worldToScreen(p.x, p.y);
      if (dist(mouseX - panelWidth, mouseY, screenP.x, screenP.y) < 30) {
        saveState();
        dragMode = 'curve';
        dragOffset.x = worldPos.x;
        dragOffset.y = worldPos.y;
        return;
      }
    }
  }

  // Add new point to selected curve (left click on empty space)
  if (mouseButton === LEFT) {
    saveState();
    curve.points.push({x: worldPos.x, y: worldPos.y});
  }
}

function handlePanelClick(scene) {
  // Scene management buttons
  if (mouseY >= 35 && mouseY <= 53) {
    // NEW button
    if (mouseX >= 10 && mouseX <= 62) {
      let sceneName = prompt("New scene name:", "scene_" + Object.keys(sceneGraph.scenes).length);
      if (sceneName && !sceneGraph.scenes[sceneName]) {
        saveState();
        sceneGraph.scenes[sceneName] = {
          name: sceneName,
          curves: [
            {
              id: 0,
              points: [{x: 300, y: 300}, {x: 500, y: 300}],
              text: "new scene text",
              type: 'line',
              next: null
            }
          ]
        };
        currentScene = sceneName;
        selectedCurve = 0;
      }
      return;
    }
    // SWITCH button
    else if (mouseX >= 67 && mouseX <= 119) {
      let sceneNames = Object.keys(sceneGraph.scenes);
      let sceneList = sceneNames.join("\n");
      let targetScene = prompt("Switch to scene:\n\n" + sceneList, currentScene);
      if (targetScene && sceneGraph.scenes[targetScene]) {
        currentScene = targetScene;
        selectedCurve = 0;
      }
      return;
    }
    // DELETE button
    else if (mouseX >= 124 && mouseX <= 176) {
      if (Object.keys(sceneGraph.scenes).length > 1) {
        if (confirm(`Delete scene "${scene.name}"?`)) {
          saveState();
          delete sceneGraph.scenes[scene.name];
          currentScene = Object.keys(sceneGraph.scenes)[0];
          selectedCurve = 0;
        }
      } else {
        alert("Cannot delete the last scene!");
      }
      return;
    }
    // NEXT button - set where this curve goes next
    else if (mouseX >= 181 && mouseX <= 235) {
      let curve = scene.curves[selectedCurve];

      let currentNext = curve.next ? `${curve.next.scene}:${curve.next.curves.join(',')}` : "";
      let newNext = prompt(
        `Format: sceneName:curveId\nExample: start:1 or forest:0\n\nCurrent next:`,
        currentNext
      );

      if (newNext !== null) {
        saveState();
        if (!newNext.trim()) {
          curve.next = null;
        } else {
          let [sceneName, curvesStr] = newNext.split(':');
          sceneName = sceneName.trim();
          curvesStr = (curvesStr || "0").trim();

          if (sceneGraph.scenes[sceneName]) {
            let curveIndices = curvesStr.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n));
            if (curveIndices.length > 0) {
              curve.next = {scene: sceneName, curves: curveIndices};
            }
          }
        }
      }
      return;
    }
  }

  let y = 95;

  // Check curve selection
  for (let i = 0; i < scene.curves.length; i++) {
    if (mouseY >= y - 15 && mouseY <= y + 45) {
      selectedCurve = i;
      
      // Check button clicks for selected curve
      if (i === selectedCurve) {
        // TEXT button
        if (mouseX >= 160 && mouseX <= 195 && mouseY >= y - 10 && mouseY <= y + 5) {
          let curve = scene.curves[i];
          let newText = prompt("Enter text:", curve.text || "");
          if (newText !== null) {
            saveState();
            curve.text = newText;
          }
        }
        // ADD button
        else if (mouseX >= 200 && mouseX <= 235 && mouseY >= y - 10 && mouseY <= y + 5) {
          saveState();
          let curve = scene.curves[i];
          let lastPoint = curve.points[curve.points.length - 1];
          curve.points.push({x: lastPoint.x + 50, y: lastPoint.y});
        }
        // DEL button
        else if (mouseX >= 160 && mouseX <= 195 && mouseY >= y + 8 && mouseY <= y + 23) {
          if (scene.curves.length > 1) {
            saveState();
            scene.curves.splice(i, 1);
            selectedCurve = Math.min(selectedCurve, scene.curves.length - 1);
          }
        }
        // DUP button
        else if (mouseX >= 200 && mouseX <= 235 && mouseY >= y + 8 && mouseY <= y + 23) {
          saveState();
          let newCurve = JSON.parse(JSON.stringify(scene.curves[i]));
          newCurve.id = scene.curves.length;
          // Offset duplicate
          newCurve.points.forEach(p => {
            p.x += 20;
            p.y += 20;
          });
          scene.curves.push(newCurve);
          selectedCurve = scene.curves.length - 1;
        }
        // SMOOTH/LINE toggle button
        else if (mouseX >= 160 && mouseX <= 235 && mouseY >= y + 26 && mouseY <= y + 41) {
          saveState();
          scene.curves[i].type = scene.curves[i].type === 'smooth' ? 'line' : 'smooth';
        }
      }
      return;
    }
    y += 70;
  }
  
  // Add new curve button
  if (mouseY >= y && mouseY <= y + 25) {
    saveState();
    scene.curves.push({
      id: scene.curves.length,
      points: [{x: 300, y: 300}, {x: 500, y: 300}],
      text: "new curve",
      type: 'line',
      next: null
    });
    selectedCurve = scene.curves.length - 1;
  }
}

function mouseDragged() {
  if (!editorMode || dragMode === 'none') return;

  let scene = sceneGraph.scenes[currentScene];
  let curve = scene.curves[selectedCurve];
  let panelWidth = showPanel ? 250 : 0;

  if (dragMode === 'canvas') {
    let dx = mouseX - cameraDragStart.x;
    let dy = mouseY - cameraDragStart.y;
    cameraOffset.x += dx;
    cameraOffset.y += dy;
    cameraDragStart = {x: mouseX, y: mouseY};
  } else if (dragMode === 'point') {
    let worldPos = screenToWorld(mouseX - panelWidth, mouseY);
    curve.points[dragIndex].x = worldPos.x - dragOffset.x;
    curve.points[dragIndex].y = worldPos.y - dragOffset.y;
  } else if (dragMode === 'curve') {
    let worldPos = screenToWorld(mouseX - panelWidth, mouseY);
    let dx = worldPos.x - dragOffset.x;
    let dy = worldPos.y - dragOffset.y;
    for (let p of curve.points) {
      p.x += dx;
      p.y += dy;
    }
    dragOffset.x = worldPos.x;
    dragOffset.y = worldPos.y;
  }
}

function mouseWheel(event) {
  if (!editorMode) return;

  let panelWidth = showPanel ? 250 : 0;
  if (mouseX < panelWidth) return; // Don't zoom in panel

  // Zoom towards mouse position
  let worldBefore = screenToWorld(mouseX - panelWidth, mouseY);

  let zoomFactor = event.delta > 0 ? 0.9 : 1.1;
  cameraZoom *= zoomFactor;
  cameraZoom = constrain(cameraZoom, 0.1, 5);

  let worldAfter = screenToWorld(mouseX - panelWidth, mouseY);

  // Adjust offset to keep mouse position stable
  cameraOffset.x += (worldAfter.x - worldBefore.x) * cameraZoom;
  cameraOffset.y += (worldAfter.y - worldBefore.y) * cameraZoom;

  return false; // Prevent default scrolling
}

function mouseReleased() {
  dragMode = 'none';
  dragIndex = -1;
}

function keyPressed() {
  if (keyCode === 9) { // TAB - toggle mode
    editorMode = !editorMode;
    if (!editorMode) {
      currentCurves = [0];
      initCurrentCurves();
    }
    return false;
  }

  if (editorMode) {
    let scene = sceneGraph.scenes[currentScene];
    let curve = scene.curves[selectedCurve];

    // Undo/Redo
    if ((keyCode === 90 || key === 'z') && (keyIsDown(CONTROL) || keyIsDown(91))) { // Ctrl+Z or Cmd+Z
      if (keyIsDown(SHIFT)) {
        redo();
      } else {
        undo();
      }
      return false;
    }

    // Delete point (DELETE or BACKSPACE when not dragging)
    if ((keyCode === DELETE || keyCode === BACKSPACE) && dragMode === 'none') {
      if (curve.points.length > 2) {
        // Find closest point to mouse
        let panelWidth = showPanel ? 250 : 0;
        let closestIndex = -1;
        let minDist = 20; // pixels

        for (let i = 0; i < curve.points.length; i++) {
          let p = curve.points[i];
          let screenP = worldToScreen(p.x, p.y);
          let d = dist(mouseX - panelWidth, mouseY, screenP.x, screenP.y);
          if (d < minDist) {
            minDist = d;
            closestIndex = i;
          }
        }

        if (closestIndex >= 0) {
          saveState();
          curve.points.splice(closestIndex, 1);
        }
      }
      return false;
    }

    // Arrow keys to change selected curve
    if (keyCode === UP_ARROW) {
      selectedCurve = (selectedCurve - 1 + scene.curves.length) % scene.curves.length;
      return false;
    }
    if (keyCode === DOWN_ARROW) {
      selectedCurve = (selectedCurve + 1) % scene.curves.length;
      return false;
    }

    // P key to toggle panel
    if (key === 'p' || key === 'P') {
      showPanel = !showPanel;
      return false;
    }

    return false;
  }

  // Game mode typing
  let scene = sceneGraph.scenes[currentScene];

  // Handle ENTER when awaiting transition
  if (awaitingTransition && keyCode === ENTER) {
    let next = getNextDestination();
    if (next) {
      startTransition(next.scene, next.curves);
    }
    return false;
  }

  // Handle BACKSPACE
  if (keyCode === BACKSPACE && !awaitingTransition) {
    if (typedText.length > 0) {
      typedText = typedText.slice(0, -1);
    }
    return false;
  }

  // Handle character input (only when not awaiting transition)
  if (key.length === 1 && !awaitingTransition) {
    if (typedText.length < targetText.length) {
      let expected = targetText[typedText.length];
      if (key === expected) {
        typedText += key;

        // Check if we just completed the curve
        if (typedText.length === targetText.length) {
          // Curve complete! Check what's next
          let next = getNextDestination();

          if (next && next.scene === currentScene) {
            // Check if target curve has text (avoid infinite loop on empty curves)
            let targetScene = sceneGraph.scenes[next.scene];
            let hasValidText = false;
            for (let curveIdx of next.curves) {
              let targetCurve = targetScene.curves[curveIdx];
              if (targetCurve && targetCurve.text && targetCurve.text.length > 0) {
                hasValidText = true;
                break;
              }
            }

            if (hasValidText) {
              // Auto-advance to next curve in same scene (use setTimeout to avoid sync loops)
              setTimeout(() => {
                currentCurves = next.curves;
                initCurrentCurves();
              }, 50);
            } else {
              // Target curve is empty, don't advance
              awaitingTransition = true;
            }
          } else if (next && next.scene !== currentScene) {
            // Cross-scene transition needed
            awaitingTransition = true;
          }
          // else: no next, just stay complete
        }
      }
    }
  }

  return false;
}