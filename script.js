import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js";

// ----- Cube Creation -----
const faceColors = [0xff8c00, 0xdc143c, 0x1e90ff, 0x32cd32, 0xffff00, 0xffffff];

function createFaceMaterials() {
  return Array(6).fill().map(() => new THREE.MeshBasicMaterial({ color: 0x000000 }));
}

function createRoundedStickerGeometry() {
  const width = 0.8, height = 0.8, radius = 0.1;
  const shape = new THREE.Shape();
  const x = -width / 2, y = -height / 2;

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

function addSticker(subCube, face, color) {
  const sticker = new THREE.Mesh(
    createRoundedStickerGeometry(),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
  );
  switch (face) {
    case 'right':  sticker.position.set(0.501, 0, 0); sticker.rotation.y =  Math.PI / 2; break;
    case 'left':   sticker.position.set(-0.501, 0, 0); sticker.rotation.y = -Math.PI / 2; break;
    case 'top':    sticker.position.set(0, 0.501, 0);  sticker.rotation.x = -Math.PI / 2; break;
    case 'bottom': sticker.position.set(0, -0.501, 0); sticker.rotation.x =  Math.PI / 2; break;
    case 'front':  sticker.position.set(0, 0, 0.501);  break;
    case 'back':   sticker.position.set(0, 0, -0.501); sticker.rotation.y =  Math.PI; break;
  }
  subCube.add(sticker);
}

// Sections for navigation
const sections = ['projects', 'tech', 'contact', 'home'];
let currentSectionIndex = -1;

// ----- Click Handler for Hero Cube -----
function handleCubeClick() {
  currentSectionIndex = (currentSectionIndex + 1) % sections.length;
  const nextSection = sections[currentSectionIndex];

  if (nextSection === 'home') {
    solveHeroCube();
  } else {
    scrambleHeroCubeForSection(nextSection);
  }

  document.getElementById(nextSection).scrollIntoView({ behavior: 'smooth' });
}

function initHeroCube() {
  const heroCanvas = document.getElementById('heroCanvas');
  const w = heroCanvas.clientWidth;
  const h = heroCanvas.clientHeight;

  const heroScene = new THREE.Scene();
  const heroCamera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);
  heroCamera.position.set(11, 9, 15);
  heroCamera.lookAt(-20, 0, 0);

  const heroRenderer = new THREE.WebGLRenderer({ canvas: heroCanvas, antialias: true, alpha: true });
  heroRenderer.setSize(w, h);

  heroScene.add(new THREE.AmbientLight(0xffffff, 1));
  const heroLight = new THREE.PointLight(0xffffff, 0.5);
  heroLight.position.set(5, 5, 5);
  heroScene.add(heroLight);

  const heroSpacing = 1.025;
  const heroCubes = [];

  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < 3; y++) {
      for (let z = 0; z < 3; z++) {
        const subCube = new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          createFaceMaterials()
        );
        subCube.position.set((x - 1) * heroSpacing, (y - 1) * heroSpacing, (z - 1) * heroSpacing);
        if (x === 0) addSticker(subCube, 'left', faceColors[1]);
        if (x === 2) addSticker(subCube, 'right', faceColors[0]);
        if (y === 0) addSticker(subCube, 'bottom', faceColors[3]);
        if (y === 2) addSticker(subCube, 'top', faceColors[2]);
        if (z === 0) addSticker(subCube, 'back', faceColors[5]);
        if (z === 2) addSticker(subCube, 'front', faceColors[4]);
        heroCubes.push(subCube);
        heroScene.add(subCube);
      }
    }
  }

  let heroRotatingGroup = null;
  let heroRotationAxis = null;
  let heroRotationSpeed = 0;
  let heroRemainingAngle = 0;
  let heroRotationQueue = [];
  
  // Store scramble history per section
  const sectionMoves = {
    projects: [],
    tech: [],
    contact: []
  };
  

  function generateRandomMoves(count) {
    const moves = [];
    const axes = ['x', 'y', 'z'];
    const idxs = [-heroSpacing, 0, heroSpacing];
    for (let i = 0; i < count; i++) {
      const axis = axes[Math.floor(Math.random() * 3)];
      const idx = idxs[Math.floor(Math.random() * 3)];
      const ang = Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1);
      moves.push({ axis, index: idx, angle: ang });
    }
    return moves;
  }
  
  window.scrambleHeroCubeForSection = function(section) {
    const newMoves = generateRandomMoves(4); // always 4
    sectionMoves[section].push(...newMoves);
    heroRotationQueue.push(...newMoves);
  };
  
  window.solveHeroCube = function() {
    // Collect all moves
    const allMoves = Object.values(sectionMoves).flat();

    // Reverse them into solution
    const solution = allMoves.slice().reverse().map(m => ({
      axis: m.axis,
      index: m.index,
      angle: -m.angle
    }));
  
    heroRotationQueue.push(...solution);
  
    // Reset section histories
    for (const key in sectionMoves) {
      sectionMoves[key] = [];
    }
  };
  

  function getHeroLayerCubes(axis, index) {
    return heroCubes.filter(c => Math.abs(c.position[axis] - index) < 0.01);
  }

  function rotateHeroLayer(axis, index, angle) {
    if (heroRotatingGroup) return;
    const layer = getHeroLayerCubes(axis, index);
    heroRotatingGroup = new THREE.Group();
    layer.forEach(c => { heroScene.attach(c); heroRotatingGroup.add(c); });
    heroScene.add(heroRotatingGroup);
    heroRotationAxis = new THREE.Vector3(
      axis === 'x' ? 1 : 0,
      axis === 'y' ? 1 : 0,
      axis === 'z' ? 1 : 0
    );
    heroRemainingAngle = angle;
    heroRotationSpeed = angle / 20;
  }

  function performHeroRotation() {
    const step = Math.sign(heroRemainingAngle) * Math.min(Math.abs(heroRotationSpeed), Math.abs(heroRemainingAngle));
    heroRotatingGroup.rotateOnAxis(heroRotationAxis, step);
    heroRemainingAngle -= step;
    if (Math.abs(heroRemainingAngle) < 0.001) {
      heroRotatingGroup.children.slice().forEach(c => {
        heroScene.attach(c);
        heroScene.add(c);
      });
      heroScene.remove(heroRotatingGroup);
      heroRotatingGroup = null;
    }
  }

  window.addEventListener('resize', () => {
    const ww = heroCanvas.clientWidth;
    const hh = heroCanvas.clientHeight;
    heroCamera.aspect = ww / hh;
    heroCamera.updateProjectionMatrix();
    heroRenderer.setSize(ww, hh);
  });

  (function animateHero() {
    requestAnimationFrame(animateHero);
    heroScene.rotation.x += 0.005;
    heroScene.rotation.y += 0.003;
    if (heroRotatingGroup) {
      performHeroRotation();
    } else if (heroRotationQueue.length) {
      const { axis, index, angle } = heroRotationQueue.shift();
      rotateHeroLayer(axis, index, angle);
    }
    heroRenderer.render(heroScene, heroCamera);
  })();

  heroCanvas.addEventListener('click', handleCubeClick);
}


// Initialization
initHeroCube();
window.dispatchEvent(new Event('resize'));

// Scroll handling
window.addEventListener("scroll", () => {
  document.getElementById("scrollTopBtn").style.display =
    window.scrollY > 300 ? "block" : "none";
});

document.getElementById("scrollTopBtn").addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// Flip-card effect
document.addEventListener("DOMContentLoaded", () => {
  const toggleImg = document.querySelector('.toggle-img');
  toggleImg.addEventListener('click', () => {
    toggleImg.classList.toggle('flipped');
  });
});

document.addEventListener("DOMContentLoaded", function() {
  // Theme management
  const body = document.body;
  
  // Set initial theme
  if (!body.getAttribute('data-theme')) {
    body.setAttribute('data-theme', 'dark');
  }
  
  // Toggle theme function
  function toggleTheme() {
    const currentTheme = body.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    
    // Add transition class for smooth theme change
    body.classList.add('theme-transition');
    
    // Change theme
    body.setAttribute('data-theme', newTheme);
    
    // Store preference in localStorage (optional)
    localStorage.setItem('preferred-theme', newTheme);
    
    // Remove transition class after animation
    setTimeout(() => {
      body.classList.remove('theme-transition');
    }, 500);
    
  }
  
  // Load saved theme preference
  function loadThemePreference() {
    const savedTheme = localStorage.getItem('preferred-theme');
    if (savedTheme && savedTheme !== body.getAttribute('data-theme')) {
      body.setAttribute('data-theme', savedTheme);
    }
  }
  
  // Enhance existing profile picture click handler
  const existingToggleImg = document.querySelector('.toggle-img');
  if (existingToggleImg) {
    // Remove existing click listener and add enhanced one
    const newToggleImg = existingToggleImg.cloneNode(true);
    existingToggleImg.parentNode.replaceChild(newToggleImg, existingToggleImg);
    
    newToggleImg.addEventListener('click', function(e) {
      // First, handle the existing flip animation
      newToggleImg.classList.toggle('flipped');
      
      // Then, toggle the theme after a short delay
      setTimeout(() => {
        toggleTheme();
      }, 300);
    });
  }
  
  // Optional: Add keyboard shortcut (Ctrl/Cmd + Shift + T)
  document.addEventListener('keydown', function(e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'T') {
      e.preventDefault();
      toggleTheme();
    }
  });
  
  // Initialize saved preferences
  loadThemePreference();
  
  // Optional: Add theme indicator click functionality
  const themeIndicator = document.getElementById('theme-indicator');
  if (themeIndicator) {
    themeIndicator.addEventListener('click', toggleTheme);
    themeIndicator.style.cursor = 'pointer';
    themeIndicator.title = 'Toggle theme (or click profile picture)';
  }
  
  // Add smooth transition class to CSS
  const style = document.createElement('style');
  style.textContent = `
    .theme-transition * {
      transition: background-color 0.5s ease, color 0.5s ease, border-color 0.5s ease !important;
    }
  `;
  document.head.appendChild(style);

  initCredentials();
});

function initCredentials() {
  const track = document.querySelector('.credentials-track');
  if (!track) return;

  const items = track.querySelectorAll('.credential');

  items.forEach((item) => {
    const btn = item.querySelector('.credential-btn');
    if (!btn) return;

    const setActive = () => {
      items.forEach((el) => {
        el.classList.remove('credential-active');
        const b = el.querySelector('.credential-btn');
        if (b) b.setAttribute('aria-pressed', 'false');
      });
      item.classList.add('credential-active');
      btn.setAttribute('aria-pressed', 'true');
    };

    btn.addEventListener('click', setActive);
  });
}
