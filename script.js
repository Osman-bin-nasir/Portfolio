// The cube is decoration, so its library loads on the side: a slow or blocked
// CDN must never hold up navigation, the project tabs or the scroll reveals.
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.min.js";
let THREE = null;
let idleStatus = null;

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------------
// The cube.
//   click  -> turn to the next face of the site, cube scrambles
//   return -> every move replays backwards, cube solves itself
// ---------------------------------------------------------------------

const STICKER_COLORS = {
  right: 0xf97316,
  left: 0xe23636,
  top: 0xffd702,
  bottom: 0xf2f1ed,
  front: 0x2e7ce6,
  back: 0x19b763,
};
const SPACING = 1.03;
const TURNS_PER_SCRAMBLE = 4;
const AXIS_LIST = ["x", "y", "z"];
const FACE_LETTERS = {
  x: { "-1": "L", "1": "R" },
  y: { "-1": "D", "1": "U" },
  z: { "-1": "B", "1": "F" },
};
const SECTION_ORDER = ["home", "projects", "experience", "wins", "tech", "contact"];

const notationFor = (move) => {
  const letter = FACE_LETTERS[move.axis][String(move.index / SPACING)];
  return move.angle > 0 ? letter : letter + "\u2032"; // ′
};

function createRoundedStickerGeometry() {
  const width = 0.82;
  const height = 0.82;
  const radius = 0.12;
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return new THREE.ShapeGeometry(shape);
}

function addSticker(cubie, faceName) {
  const sticker = new THREE.Mesh(
    createRoundedStickerGeometry(),
    new THREE.MeshBasicMaterial({ color: STICKER_COLORS[faceName], side: THREE.DoubleSide })
  );
  sticker.position.set(0, 0, 0);
  if (faceName === "right")  { sticker.position.x =  0.501; sticker.rotation.y =  Math.PI / 2; }
  if (faceName === "left")   { sticker.position.x = -0.501; sticker.rotation.y = -Math.PI / 2; }
  if (faceName === "top")    { sticker.position.y =  0.501; sticker.rotation.x = -Math.PI / 2; }
  if (faceName === "bottom") { sticker.position.y = -0.501; sticker.rotation.x =  Math.PI / 2; }
  if (faceName === "front")  { sticker.position.z =  0.501; }
  if (faceName === "back")   { sticker.position.z = -0.501; sticker.rotation.y =  Math.PI; }
  cubie.add(sticker);
}

function initCube() {
  const canvas = document.getElementById("heroCanvas");
  const statusEl = document.getElementById("cubeStatus");
  const stageEl = document.getElementById("cubeButton");
  if (!canvas || !statusEl || !stageEl) return null;

  idleStatus ??= statusEl.innerHTML;
  const setStatus = (html) => { statusEl.innerHTML = html; };

  let renderer = null;
  if (THREE) {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    } catch (err) {
      cubeLayer?.classList.add("is-flat"); // no WebGL: navigation still works, just without the show
    }
  }

  // shared navigation, usable with or without WebGL
  const currentSectionIndex = () => {
    const docHeight = document.documentElement.scrollHeight;
    if (window.innerHeight + window.scrollY >= docHeight - 40) {
      return SECTION_ORDER.length - 1;
    }
    let idx = 0;
    for (let i = 0; i < SECTION_ORDER.length; i++) {
      const el = document.getElementById(SECTION_ORDER[i]);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= 180) {
        idx = i;
      }
    }
    return idx;
  };

  let pendingNavIndex = null;
  let pendingNavUntil = 0;

  const scrollToSectionEl = (id) => {
    if (id === "home") {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
      return;
    }
    const target = document.getElementById(id);
    if (!target) return;
    const y = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 84);
    window.scrollTo({ top: y, behavior: prefersReducedMotion ? "auto" : "smooth" });
  };

  const nextSectionId = () => {
    const now = performance.now();
    const baseIdx = pendingNavIndex !== null && now < pendingNavUntil
      ? pendingNavIndex
      : currentSectionIndex();
    const nextIdx = (baseIdx + 1) % SECTION_ORDER.length;
    pendingNavIndex = nextIdx;
    pendingNavUntil = now + 950;
    return SECTION_ORDER[nextIdx];
  };

  const scrambleStatusFor = (sectionName) => {
    statusEl.textContent = `turning to ${sectionName}`;
  };

  const goToSectionNoGL = (id) => {
    recordSection(id);
    const idx = SECTION_ORDER.indexOf(id);
    if (idx !== -1) {
      pendingNavIndex = idx;
      pendingNavUntil = performance.now() + 950;
    }
    scrollToSectionEl(id);
    scrambleStatusFor(id.toUpperCase());
  };

  if (!renderer) {
    stageEl.onclick = () => goToSectionNoGL(nextSectionId());
    return {
      goToSection: goToSectionNoGL,
      solveIfNeeded: () => setStatus(idleStatus),
      currentSectionId: () => SECTION_ORDER[currentSectionIndex()],
      isNavigatingAwayFromHome: () =>
        pendingNavIndex !== null && pendingNavIndex !== 0 && performance.now() < pendingNavUntil,
    };
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(4.6, 3.6, 7.6);
  camera.lookAt(0, 0, 0);

  // build 3×3×3
  const cubies = [];
  for (let ix = -1; ix <= 1; ix++) {
    for (let iy = -1; iy <= 1; iy++) {
      for (let iz = -1; iz <= 1; iz++) {
        const cubie = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial({ color: 0x101013 }))
        );
        cubie.position.set(ix * SPACING, iy * SPACING, iz * SPACING);
        if (ix === 1) addSticker(cubie, "right");
        if (ix === -1) addSticker(cubie, "left");
        if (iy === 1) addSticker(cubie, "top");
        if (iy === -1) addSticker(cubie, "bottom");
        if (iz === 1) addSticker(cubie, "front");
        if (iz === -1) addSticker(cubie, "back");
        cubies.push(cubie);
        scene.add(cubie);
      }
    }
  }

  const HALF_PI = Math.PI / 2;
  const eulerScratch = new THREE.Euler();

  const queue = [];        // pending animated turns
  const history = [];      // scrambles applied since last solve
  let pivot = null;        // group mid-turn
  let activeMove = null;
  let progress = 0;
  let sessionStart = null; // wall clock when the cube first got scrambled
  let expectingSolve = false;
  let movesUndoneCount = 0;

  const snapAll = () => {
    cubies.forEach((cubie) => {
      cubie.position.set(
        Math.round(cubie.position.x / SPACING) * SPACING,
        Math.round(cubie.position.y / SPACING) * SPACING,
        Math.round(cubie.position.z / SPACING) * SPACING
      );
      eulerScratch.setFromQuaternion(cubie.quaternion, "XYZ");
      eulerScratch.x = Math.round(eulerScratch.x / HALF_PI) * HALF_PI;
      eulerScratch.y = Math.round(eulerScratch.y / HALF_PI) * HALF_PI;
      eulerScratch.z = Math.round(eulerScratch.z / HALF_PI) * HALF_PI;
      cubie.quaternion.setFromEuler(eulerScratch);
    });
  };

  const randomMoves = (count) => {
    const moves = [];
    let previousFaceKey = "";
    while (moves.length < count) {
      const axis = AXIS_LIST[Math.floor(Math.random() * 3)];
      const sign = Math.random() < 0.5 ? -1 : 1;
      const faceKey = axis + sign;
      if (faceKey === previousFaceKey) continue; // avoid U U pairs that cancel visually
      previousFaceKey = faceKey;
      moves.push({
        axis,
        index: sign * SPACING,
        angle: sign * HALF_PI,
      });
    }
    return moves;
  };

  const beginTurn = (move) => {
    pivot = new THREE.Group();
    cubies
      .filter((c) => Math.abs(c.position[move.axis] - move.index) < 0.01)
      .forEach((c) => pivot.add(c));
    scene.add(pivot);
    activeMove = move;
    progress = 0;
  };

  const endTurn = () => {
    pivot.updateMatrixWorld(true);
    [...pivot.children].forEach((c) => scene.attach(c));
    scene.remove(pivot);
    pivot = null;
    activeMove = null;
    snapAll();
  };

  // dt is 1 at 60fps, so a turn takes the same time on every screen
  const stepTurn = (dt) => {
    const totalFrames = prefersReducedMotion ? 1 : (expectingSolve ? 12 : 16);
    const remaining = activeMove.angle - progress;
    const delta = Math.sign(activeMove.angle) * Math.min(Math.abs((activeMove.angle / totalFrames) * dt), Math.abs(remaining));
    pivot.rotateOnAxis(axisVectorFor(activeMove.axis), delta);
    progress += delta;
    if (Math.abs(remaining) - Math.abs(delta) < 0.001) endTurn();
  };

  const axisVectors = {};
  const axisVectorFor = (axis) =>
    (axisVectors[axis] ??= new THREE.Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0));

  const enqueueScrambleFor = (sectionName) => {
    expectingSolve = false;
    const moves = randomMoves(TURNS_PER_SCRAMBLE);
    history.push(...moves);
    queue.push(...moves.map((m) => ({ ...m })));
    if (!sessionStart) sessionStart = performance.now();
    setStatus(`SCRAMBLE\u00A0<span class="alg">${moves.map(notationFor).join(" ")}</span>\u00A0·\u00A0turning to ${sectionName}`);
  };

  const enqueueSolve = () => {
    if (!history.length) {
      if (!expectingSolve) setStatus(idleStatus);
      return expectingSolve;
    }
    const toUndo = history.splice(0);
    movesUndoneCount += toUndo.length;
    const inverse = toUndo.reverse().map((m) => ({ ...m, angle: -m.angle }));
    queue.push(...inverse);
    setStatus(`SOLVING&nbsp;<span class="alg">${inverse.slice(-5).map(notationFor).join("\u2026")}</span>`);
    return true;
  };

  const solveIfNeeded = () => {
    if (history.length) {
      expectingSolve = enqueueSolve();
    } else if (!queue.length && !pivot && !expectingSolve) {
      setStatus(idleStatus); // the caption may be left over from before the 3D cube loaded
    }
  };

  const announceSolved = () => {
    const seconds = sessionStart ? ((performance.now() - sessionStart) / 1000).toFixed(2) : null;
    const timer = seconds && Number(seconds) >= 1 ? ` · ${seconds}s` : "";
    setStatus(`<b>SOLVED</b> · ${movesUndoneCount} moves undone${timer}`);
    expectingSolve = false;
    movesUndoneCount = 0;
    sessionStart = null;
    setTimeout(() => {
      if (!queue.length && !pivot && !history.length) setStatus(idleStatus);
    }, 5000);
  };

  // ---- navigation -----------------------------------------------------
  const goToSection = (id) => {
    const target = document.getElementById(id);
    if (!target) return;
    recordSection(id);
    const idx = SECTION_ORDER.indexOf(id);
    if (idx !== -1) {
      pendingNavIndex = idx;
      pendingNavUntil = performance.now() + 950;
    }
    if (id === "home") {
      expectingSolve = enqueueSolve();
    } else {
      enqueueScrambleFor(id.toUpperCase());
    }
    scrollToSectionEl(id);
  };

  stageEl.onclick = () => goToSection(nextSectionId());

  // drag to spin; a press that never travels is still a click to the next section
  const DRAG_THRESHOLD = 6;
  const SPIN_PER_PX = 0.009;
  let drag = null;
  let dragEndedAt = -Infinity;
  const spin = { x: 0, y: 0 }; // leftover momentum, radians per 60fps frame

  stageEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travelled: 0, movedAt: 0 };
    spin.x = spin.y = 0;
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.travelled += Math.hypot(dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.travelled < DRAG_THRESHOLD) return;
    drag.movedAt = performance.now();
    stageEl.classList.add("is-dragging");
    spin.x = dy * SPIN_PER_PX;
    spin.y = dx * SPIN_PER_PX;
    scene.rotation.x += spin.x;
    scene.rotation.y += spin.y;
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const now = performance.now();
    if (drag.travelled >= DRAG_THRESHOLD) dragEndedAt = now;
    // paused before letting go, or prefers less motion: stop where it is
    if (prefersReducedMotion || now - drag.movedAt > 80) spin.x = spin.y = 0;
    drag = null;
    stageEl.classList.remove("is-dragging");
  };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  // the browser fires a click right after a drag; swallow only that one
  cubeLayer.addEventListener("click", (e) => {
    if (performance.now() - dragEndedAt < 60) e.stopPropagation();
  }, true);

  // the stage button resizes between hero and docked modes; track it
  let appliedStageSize = 0;
  const syncRendererToStage = () => {
    const size = Math.round(stageEl.clientWidth);
    if (size > 0 && Math.abs(size - appliedStageSize) > 1) {
      appliedStageSize = size;
      renderer.setSize(size, size, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
    }
  };
  syncRendererToStage();
  window.addEventListener("resize", () => camera.updateProjectionMatrix());

  // ---- render loop ------------------------------------------------------
  let lastFrameAt = performance.now();
  (function frame() {
    requestAnimationFrame(frame);
    const now = performance.now();
    // capped so the cube doesn't leap after the tab was in the background
    const dt = Math.min((now - lastFrameAt) / (1000 / 60), 3);
    lastFrameAt = now;
    syncRendererToStage();
    if (!drag) {
      scene.rotation.x += spin.x * dt;
      scene.rotation.y += spin.y * dt;
      const friction = Math.pow(0.95, dt);
      spin.x *= friction;
      spin.y *= friction;
    }
    if (!prefersReducedMotion && !drag) {
      scene.rotation.y += 0.0032 * dt;
      scene.rotation.x += 0.0016 * dt;
    }
    if (!pivot && queue.length) {
      beginTurn(queue.shift());
    }
    if (pivot) {
      stepTurn(prefersReducedMotion ? 1 : dt);
    }
    if (expectingSolve && !pivot && !queue.length) {
      announceSolved();
    }
    renderer.render(scene, camera);
  })();

  return {
    goToSection,
    solveIfNeeded,
    currentSectionId: () => SECTION_ORDER[currentSectionIndex()],
    isNavigatingAwayFromHome: () =>
      pendingNavIndex !== null && pendingNavIndex !== 0 && performance.now() < pendingNavUntil,
  };
}

// ---------------------------------------------------------------------
// Cube placement: hero centerpiece at home, companion after
// ---------------------------------------------------------------------
const cubeLayer = document.getElementById("cubeLayer");
const stackedHero = window.matchMedia("(max-width: 1020px)");
let cubeController = null;
let wasDocked = false;

const setCubeMode = (mode) => {
  if (!cubeLayer) return;
  cubeLayer.classList.toggle("mode-hero", mode === "hero");
  cubeLayer.classList.toggle("mode-docked", mode === "docked");
};

const syncActiveNav = () => {
  const activeId = cubeController ? cubeController.currentSectionId() : "home";
  document.querySelectorAll(".nav-links a").forEach((l) => {
    const isActive = l.getAttribute("data-section") === activeId;
    l.classList.toggle("active", isActive);
    if (isActive) l.setAttribute("aria-current", "true");
    else l.removeAttribute("aria-current");
  });
};

// keep the address bar on the section you jumped to, so it can be copied and
// the back button returns to where you were
const recordSection = (id) => {
  const url = id === "home" ? location.pathname + location.search : `#${id}`;
  if (id !== (location.hash.slice(1) || "home")) history.pushState(null, "", url);
};

const updateCubeMode = () => {
  const heroEl = document.getElementById("home");
  if (!heroEl) return;
  const scrollY = window.scrollY || window.pageYOffset;
  // Dock before the timeline can scroll under the fixed cube caption.
  const dockAt = stackedHero.matches ? 80 : 24;
  if (scrollY > dockAt) {
    wasDocked = true;
    setCubeMode("docked");
  } else {
    setCubeMode("hero");
    if (wasDocked && !cubeController?.isNavigatingAwayFromHome()) {
      wasDocked = false;
      cubeController?.solveIfNeeded();
    }
  }
  syncActiveNav();
};

cubeController = initCube(); // plain navigation until the 3D library arrives
import(THREE_URL)
  .then((module) => {
    THREE = module;
    cubeController = initCube();
    updateCubeMode();
    cubeLayer?.classList.add("is-ready");
  })
  .catch(() => cubeLayer?.classList.add("is-flat"));

if (cubeLayer) {
  window.addEventListener("scroll", updateCubeMode, { passive: true });
  window.addEventListener("resize", updateCubeMode);
  updateCubeMode();
}

// ---------------------------------------------------------------------
// Nav behaviour
// ---------------------------------------------------------------------
const navToggle = document.getElementById("navToggle");
const navLinks = document.getElementById("navLinks");

if (navToggle && navLinks) {
  navToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = navLinks.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  });

  navLinks.querySelectorAll("a").forEach((link) =>
    link.addEventListener("click", (e) => {
      navLinks.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Open menu");
      const sec = link.getAttribute("data-section");
      if (sec && cubeController) {
        e.preventDefault();
        cubeController.goToSection(sec);
      }
    })
  );

  // Also wire brand link and hero section anchors so cube animates consistently
  document.querySelectorAll('.brand[href^="#"], .cta-row a[href^="#"], .proof a[href^="#"], .footer-top').forEach((link) => {
    link.addEventListener("click", (e) => {
      const sec = link.getAttribute("href").slice(1);
      if (SECTION_ORDER.includes(sec) && cubeController) {
        e.preventDefault();
        cubeController.goToSection(sec);
      }
    });
  });

  document.addEventListener("click", (e) => {
    if (navLinks.classList.contains("open") && !navLinks.contains(e.target) && !navToggle.contains(e.target)) {
      navLinks.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Open menu");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && navLinks.classList.contains("open")) {
      navLinks.classList.remove("open");
      navToggle.setAttribute("aria-expanded", "false");
      navToggle.setAttribute("aria-label", "Open menu");
      navToggle.focus();
    }
  });
}

// active nav highlighting is synced with scroll & cube navigation via syncActiveNav()

const footerYear = document.getElementById("footerYear");
if (footerYear) footerYear.textContent = Math.max(2026, new Date().getFullYear());

// reveal-on-scroll
if (!prefersReducedMotion) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          revealObserver.unobserve(entry.target);
        }
      });
    },
    // by distance, not share of the block: tall blocks stayed hidden on short screens
    { rootMargin: "0px 0px -6% 0px" }
  );
  document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));
} else {
  document.querySelectorAll(".reveal").forEach((el) => el.classList.add("in-view"));
}

// ---------------------------------------------------------------------
// Project console: list on the left, detail stage on the right
// ---------------------------------------------------------------------
document.querySelectorAll(".proj-console").forEach((consoleEl) => {
  const items = [...consoleEl.querySelectorAll(".proj-item")];
  const panels = [...consoleEl.querySelectorAll(".proj-panel")];
  if (!items.length || !panels.length) return;

  const activate = (item) => {
    items.forEach((b) => {
      b.classList.toggle("is-active", b === item);
      b.setAttribute("aria-selected", String(b === item));
      b.tabIndex = b === item ? 0 : -1;
    });
    panels.forEach((panel) => {
      panel.classList.toggle("is-active", panel.id === `panel-${item.dataset.proj}`);
    });
    if (window.innerWidth <= 768) {
      // move only the tab strip; scrollIntoView would also stop a page scroll in progress
      const strip = item.parentElement;
      const offset = item.getBoundingClientRect().left - strip.getBoundingClientRect().left;
      strip.scrollBy({
        left: offset - (strip.clientWidth - item.offsetWidth) / 2,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    }
  };

  // each project has its own address (#project-connect4), so it can be linked to
  const itemForHash = (hash) => items.find((item) => `#project-${item.dataset.proj}` === hash);
  const choose = (item) => {
    activate(item);
    history.replaceState({ opened: true }, "", `#project-${item.dataset.proj}`);
  };
  const openFromAddress = () => {
    const item = itemForHash(location.hash);
    if (!item) return;
    activate(item);
    // scroll only for a link just opened; on reload or Back the browser puts you where you were
    if (history.state?.opened) return;
    history.replaceState({ opened: true }, "");
    document.getElementById("projects")?.scrollIntoView();
  };
  openFromAddress();
  window.addEventListener("hashchange", openFromAddress);

  document.querySelectorAll('.proof a[href^="#project-"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      const item = itemForHash(link.hash);
      if (!item) return;
      e.preventDefault();
      cubeController.goToSection("projects");
      choose(item);
    });
  });

  items.forEach((item, idx) => {
    item.addEventListener("click", () => choose(item));
    item.addEventListener("keydown", (e) => {
      let nextIdx = null;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") nextIdx = (idx + 1) % items.length;
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") nextIdx = (idx - 1 + items.length) % items.length;
      if (e.key === "Home") nextIdx = 0;
      if (e.key === "End") nextIdx = items.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        items[nextIdx].focus();
        choose(items[nextIdx]);
      }
    });
  });
});

// ---------------------------------------------------------------------
// (no clipboard control — email lives on the Email tile)
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// Theme: the nav button switches it, and so does flipping the portrait
// (click instantly, or hover to charge the ring). index.html applies the
// saved theme before first paint.
// ---------------------------------------------------------------------
const root = document.documentElement;
const themeToggle = document.getElementById("themeToggle");
const portraitBtn = document.getElementById("themePortrait");
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

const syncThemeUI = () => {
  const isLight = root.getAttribute("data-theme") === "light";
  portraitBtn?.classList.toggle("flipped", isLight);
  themeToggle?.setAttribute("aria-label", `Switch to ${isLight ? "dark" : "light"} theme`);
  themeColorMeta?.setAttribute("content", isLight ? "#F2F1ED" : "#131317");
};

let theme = root.getAttribute("data-theme"); // the page itself catches up a frame later
const toggleTheme = () => {
  const next = theme === "dark" ? "light" : "dark";
  theme = next;
  try {
    localStorage.setItem("preferred-theme", next);
  } catch (err) {
    // storage blocked: the switch still works for this visit
  }
  const apply = () => {
    root.setAttribute("data-theme", next);
    syncThemeUI();
  };
  // fade the whole page together where the browser can; otherwise just switch
  if (document.startViewTransition && !prefersReducedMotion) document.startViewTransition(apply);
  else apply();
};

syncThemeUI();
themeToggle?.addEventListener("click", toggleTheme);

if (portraitBtn) {
  const CHARGE_MS = 1350;
  let chargeTimer = null;
  let lockedUntilLeave = false;

  const cancelCharge = () => {
    if (chargeTimer) {
      clearTimeout(chargeTimer);
      chargeTimer = null;
    }
    portraitBtn.classList.remove("is-charging");
  };

  portraitBtn.addEventListener("pointerenter", (e) => {
    if (prefersReducedMotion || e.pointerType === "touch" || lockedUntilLeave) return;
    cancelCharge();
    // force reflow so consecutive hovers always start cleanly from top-right
    void portraitBtn.offsetWidth;
    portraitBtn.classList.add("is-charging");
    chargeTimer = setTimeout(() => {
      chargeTimer = null;
      lockedUntilLeave = true;
      portraitBtn.classList.remove("is-charging");
      toggleTheme();
    }, CHARGE_MS);
  });

  portraitBtn.addEventListener("pointerleave", () => {
    lockedUntilLeave = false;
    cancelCharge();
  });

  portraitBtn.addEventListener("click", () => {
    cancelCharge();
    lockedUntilLeave = true;
    toggleTheme();
  });
}
