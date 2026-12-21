import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { resolveInterviewerProfile } from "../../utils/interviewerProfiles";

const EMOTION_MAP = {
  friendly: { smile: 0.58, frown: 0, browInner: 0.25, browDown: 0, squint: 0.14, tilt: 0.03, nodBias: 0.03 },
  greeting: { smile: 0.65, frown: 0, browInner: 0.28, browDown: 0, squint: 0.15, tilt: 0.04, nodBias: 0.04 },
  approving: { smile: 0.55, frown: 0, browInner: 0.22, browDown: 0, squint: 0.12, tilt: 0.02, nodBias: 0.07 },
  encouraging: { smile: 0.6, frown: 0, browInner: 0.26, browDown: 0, squint: 0.12, tilt: 0.03, nodBias: 0.05 },
  attentive: { smile: 0.14, frown: 0, browInner: 0.12, browDown: 0, squint: 0.04, tilt: 0.01, nodBias: 0.04 },
  neutral: { smile: 0.12, frown: 0, browInner: 0.08, browDown: 0, squint: 0, tilt: 0, nodBias: 0 },
  inquisitive: { smile: 0.08, frown: 0, browInner: 0.52, browDown: 0, squint: 0.08, tilt: 0.1, nodBias: -0.02 },
  thoughtful: { smile: 0.04, frown: 0, browInner: 0.22, browDown: 0.12, squint: 0.14, tilt: 0.07, nodBias: -0.03 },
  skeptical: { smile: 0, frown: 0.35, browInner: 0.04, browDown: 0.55, squint: 0.42, tilt: -0.08, nodBias: -0.04 },
  concerned: { smile: 0, frown: 0.45, browInner: 0.28, browDown: 0.42, squint: 0.22, tilt: 0.04, nodBias: 0.02 },
  corrective: { smile: 0, frown: 0.4, browInner: 0.08, browDown: 0.52, squint: 0.28, tilt: -0.03, nodBias: -0.03 },
  serious: { smile: 0, frown: 0.28, browInner: 0, browDown: 0.45, squint: 0.18, tilt: 0, nodBias: -0.02 },
  disapproving: { smile: 0, frown: 0.68, browInner: 0, browDown: 0.72, squint: 0.32, tilt: -0.05, nodBias: -0.06 },
  farewell: { smile: 0.72, frown: 0, browInner: 0.32, browDown: 0, squint: 0.18, tilt: 0.04, nodBias: 0.05 },
};

function findBone(root, patterns) {
  let matched = null;
  root.traverse((obj) => {
    if (matched || !obj.isBone) return;
    const name = (obj.name || "").toLowerCase();
    for (const pat of patterns) {
      if (pat.test(name)) {
        matched = obj;
        break;
      }
    }
  });
  return matched;
}

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) {
      child.geometry.dispose();
    }
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((mat) => {
        if (!mat) return;
        const texKeys = [
          "map",
          "normalMap",
          "roughnessMap",
          "metalnessMap",
          "emissiveMap",
          "aoMap",
          "bumpMap",
          "alphaMap",
        ];
        texKeys.forEach((k) => {
          if (mat[k] && typeof mat[k].dispose === "function") {
            mat[k].dispose();
          }
        });
        mat.dispose();
      });
    }
  });
}

function createOfficeBackdropTexture(seasideWindow) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (seasideWindow) {
    // Founder sunlit coastal ocean studio backdrop with subtle soft bokeh blur feel
    const sky = ctx.createLinearGradient(0, 0, 1024, 340);
    sky.addColorStop(0, "#1C3554");
    sky.addColorStop(0.55, "#4E86A8");
    sky.addColorStop(1, "#9EE6D8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1024, 340);

    const sun = ctx.createRadialGradient(780, 130, 18, 780, 130, 260);
    sun.addColorStop(0, "rgba(255,248,215,0.88)");
    sun.addColorStop(0.45, "rgba(200,255,50,0.22)");
    sun.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 1024, 340);

    const sea = ctx.createLinearGradient(0, 320, 0, 512);
    sea.addColorStop(0, "#2A8C85");
    sea.addColorStop(1, "#102030");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 320, 1024, 192);

    ctx.fillStyle = "rgba(13,16,22,0.52)";
    ctx.fillRect(0, 0, 96, 512);
    ctx.fillRect(928, 0, 96, 512);
    ctx.fillRect(509, 0, 6, 512);
  } else {
    // Warm modern executive studio backdrop (subtle daylight falloff + blurred architectural slats)
    const wall = ctx.createLinearGradient(0, 0, 1024, 512);
    wall.addColorStop(0, "#2A2B2E");
    wall.addColorStop(0.55, "#3A3C42");
    wall.addColorStop(1, "#1D222B");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 1024, 512);

    const warmKey = ctx.createRadialGradient(260, 200, 30, 260, 200, 420);
    warmKey.addColorStop(0, "rgba(244, 214, 178, 0.22)");
    warmKey.addColorStop(1, "rgba(244, 214, 178, 0)");
    ctx.fillStyle = warmKey;
    ctx.fillRect(0, 0, 1024, 512);

    const coolGlass = ctx.createRadialGradient(840, 220, 30, 840, 220, 380);
    coolGlass.addColorStop(0, "rgba(155, 195, 240, 0.26)");
    coolGlass.addColorStop(1, "rgba(155, 195, 240, 0)");
    ctx.fillStyle = coolGlass;
    ctx.fillRect(0, 0, 1024, 512);

    ctx.fillStyle = "rgba(255,255,255,0.03)";
    for (let x = 90; x < 940; x += 72) {
      ctx.fillRect(x, 30, 5, 450);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function applyMorphWeight(meshList, keyPatterns, targetWeight) {
  const clamped = THREE.MathUtils.clamp(targetWeight, 0, 1);
  for (const mesh of meshList) {
    const dict = mesh.morphTargetDictionary;
    const infl = mesh.morphTargetInfluences;
    if (!dict || !infl) continue;
    for (const key of Object.keys(dict)) {
      const low = key.toLowerCase();
      if (keyPatterns.some((pat) => pat.test(low))) {
        infl[dict[key]] = clamped;
      }
    }
  }
}

/** Sets ONLY the first matching morph target per pattern list so stacked jaw/mouth shapes never over-open */
function applyBestSingleMorph(meshList, orderedPatterns, targetWeight) {
  const clamped = THREE.MathUtils.clamp(targetWeight, 0, 1);
  for (const mesh of meshList) {
    const dict = mesh.morphTargetDictionary;
    const infl = mesh.morphTargetInfluences;
    if (!dict || !infl) continue;
    for (const pat of orderedPatterns) {
      const key = Object.keys(dict).find((k) => pat.test(k.toLowerCase()));
      if (key) {
        infl[dict[key]] = clamped;
        break;
      }
    }
  }
}

export default function HumanInterviewer3D({
  profileId = "hr-1",
  interviewState = "idle",
  emotion = "friendly",
  lipSync = { open: 0, wide: 0, round: 0 },
  studentAmplitude = 0,
}) {
  const containerRef = useRef(null);
  const stateRef = useRef({
    interviewState,
    emotion,
    lipSync,
    studentAmplitude,
  });
  stateRef.current = { interviewState, emotion, lipSync, studentAmplitude };

  const profile = resolveInterviewerProfile(profileId);
  const [loadState, setLoadState] = useState("loading"); // loading | ready | missing | webgl_error
  const [loadError, setLoadError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return undefined;

    let disposed = false;
    let rafId = 0;
    let resizeRaf = 0;
    let renderer = null;
    let scene = null;
    let avatarRoot = null;
    let resizeObserver = null;

    setLoadState("loading");
    setLoadError("");

    try {
      const width = Math.max(host.clientWidth || 640, 220);
      const height = Math.max(host.clientHeight || 400, 220);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      host.innerHTML = "";
      host.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      scene.background = new THREE.Color("#22252A");

      // Camera gets auto-framed right onto loaded avatar head & shoulders
      const camera = new THREE.PerspectiveCamera(28, width / height, 0.08, 25);
      camera.position.set(0, 1.48, 0.85);
      camera.lookAt(0, 1.44, 0);

      // Office / seaside softly lit backdrop plane
      const bgTex = createOfficeBackdropTexture(profile.seasideWindow);
      const backdrop = new THREE.Mesh(
        new THREE.PlaneGeometry(5.8, 3.2),
        new THREE.MeshBasicMaterial({ map: bgTex })
      );
      backdrop.position.set(0, 1.4, -1.65);
      scene.add(backdrop);

      // Wooden desk positioned cleanly below torso cut
      const deskMat = new THREE.MeshStandardMaterial({
        color: profile.seasideWindow ? 0x624028 : 0x3f291b,
        roughness: 0.45,
        metalness: 0.06,
      });
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.8), deskMat);
      desk.position.set(0, 0.96, 0.25);
      desk.receiveShadow = true;
      scene.add(desk);

      // Warm key light, cool fill, rim light & ambient balance for natural skin rendering
      const hemi = new THREE.HemisphereLight(
        profile.seasideWindow ? 0xebfff9 : 0xf4f6fc,
        0x262120,
        1.05
      );
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff2e2, 2.05);
      keyLight.position.set(1.2, 2.1, 1.75);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(512, 512);
      keyLight.shadow.bias = -0.0005;
      scene.add(keyLight);

      const coolFill = new THREE.DirectionalLight(0xa3c9ff, 0.95);
      coolFill.position.set(-1.5, 1.65, 1.25);
      scene.add(coolFill);

      const rimLight = new THREE.DirectionalLight(
        profile.seasideWindow ? 0x82f7d8 : 0xd0c6ff,
        0.9
      );
      rimLight.position.set(-0.5, 2.0, -1.2);
      scene.add(rimLight);

      const loader = new GLTFLoader();
      const morphMeshes = [];
      const bones = {
        head: null,
        neck: null,
        spine: null,
        jaw: null,
        leftEye: null,
        rightEye: null,
        rightUpperArm: null,
        rightForeArm: null,
        rightHand: null,
        leftUpperArm: null,
        leftForeArm: null,
      };
      const restQuats = new Map();

      const applyRelaxedCorporatePose = () => {
        // Rocketbox Bip01 axes: +X points down limb, turning around local Z brings arm downward toward torso!
        if (bones.leftUpperArm && restQuats.has(bones.leftUpperArm)) {
          const q = restQuats.get(bones.leftUpperArm).clone();
          q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0.42, -0.34)));
          bones.leftUpperArm.quaternion.copy(q);
          restQuats.set(bones.leftUpperArm, q.clone());
        }
        if (bones.rightUpperArm && restQuats.has(bones.rightUpperArm)) {
          const q = restQuats.get(bones.rightUpperArm).clone();
          q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, -0.42, -0.34)));
          bones.rightUpperArm.quaternion.copy(q);
          restQuats.set(bones.rightUpperArm, q.clone());
        }
        if (bones.leftForeArm && restQuats.has(bones.leftForeArm)) {
          const q = restQuats.get(bones.leftForeArm).clone();
          q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.58)));
          bones.leftForeArm.quaternion.copy(q);
          restQuats.set(bones.leftForeArm, q.clone());
        }
        if (bones.rightForeArm && restQuats.has(bones.rightForeArm)) {
          const q = restQuats.get(bones.rightForeArm).clone();
          q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.68)));
          bones.rightForeArm.quaternion.copy(q);
          restQuats.set(bones.rightForeArm, q.clone());
        }
      };

      let savedFocusY = 1.4;
      const updateCameraFraming = (w, h) => {
        const aspect = w / Math.max(h, 1);
        const z = aspect < 1.1
          ? THREE.MathUtils.clamp((1.62 / Math.max(aspect, 0.52)) * 0.92, 1.65, 2.75)
          : 1.62;
        camera.aspect = aspect;
        camera.position.set(0, savedFocusY + 0.04, z);
        camera.lookAt(0, savedFocusY, 0);
        camera.updateProjectionMatrix();
      };

      loader.load(
        profile.modelUrl,
        (gltf) => {
          if (disposed) {
            disposeObject3D(gltf.scene);
            return;
          }

          avatarRoot = gltf.scene;
          avatarRoot.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              obj.frustumCulled = false;
              if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
                morphMeshes.push(obj);
              }
            }
          });

          // Normalize standing character height cleanly and rest torso at wooden desk level
          avatarRoot.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(avatarRoot);
          const size = new THREE.Vector3();
          box.getSize(size);
          if (size.y > 0.05) {
            const scale = 1.7 / size.y;
            avatarRoot.scale.setScalar(scale);
          }
          avatarRoot.updateMatrixWorld(true);
          const scaledBox = new THREE.Box3().setFromObject(avatarRoot);
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          avatarRoot.position.x -= center.x;
          avatarRoot.position.y -= scaledBox.min.y;
          avatarRoot.position.z -= center.z;
          avatarRoot.updateMatrixWorld(true);

          bones.head = findBone(avatarRoot, [/bip01 head$/, /\bhead\b/]);
          bones.neck = findBone(avatarRoot, [/bip01 neck$/, /\bneck\b/]);
          bones.spine = findBone(avatarRoot, [/bip01 spine2$/, /spine2/, /spine1/, /\bspine\b/]);
          bones.jaw = findBone(avatarRoot, [/bip01 mjaw$/, /\bjaw\b/]);
          bones.leftEye = findBone(avatarRoot, [/bip01 leye$/, /lefteye/]);
          bones.rightEye = findBone(avatarRoot, [/bip01 reye$/, /righteye/]);
          bones.rightUpperArm = findBone(avatarRoot, [/bip01 r upperarm/, /rightarm/, /r_upperarm/]);
          bones.rightForeArm = findBone(avatarRoot, [/bip01 r forearm/, /rightforearm/, /r_forearm/]);
          bones.rightHand = findBone(avatarRoot, [/bip01 r hand/, /righthand/, /r_hand/]);
          bones.leftUpperArm = findBone(avatarRoot, [/bip01 l upperarm/, /leftarm/, /l_upperarm/]);
          bones.leftForeArm = findBone(avatarRoot, [/bip01 l forearm/, /leftforearm/, /l_forearm/]);

          Object.values(bones).forEach((b) => {
            if (b) restQuats.set(b, b.quaternion.clone());
          });

          applyRelaxedCorporatePose();
          avatarRoot.updateMatrixWorld(true);

          // Precision head-and-shoulders + upper suit framing matching corporate video conferencing
          const headPos = new THREE.Vector3();
          const spinePos = new THREE.Vector3();
          if (bones.head) {
            bones.head.getWorldPosition(headPos);
          } else {
            headPos.set(0, 1.54, 0);
          }
          if (bones.spine) {
            bones.spine.getWorldPosition(spinePos);
          } else {
            spinePos.set(0, headPos.y - 0.25, 0);
          }

          const focusY = headPos.y - 0.145;
          savedFocusY = focusY;
          updateCameraFraming(
            Math.max(host.clientWidth || 640, 220),
            Math.max(host.clientHeight || 400, 220)
          );
          desk.position.y = spinePos.y - 0.24;
          backdrop.position.y = focusY;

          scene.add(avatarRoot);
          setLoadState("ready");
        },
        undefined,
        (err) => {
          if (disposed) return;
          setLoadState("missing");
          setLoadError(
            err?.message ||
              `Missing ${profile.modelUrl}. Add converted Rocketbox GLB avatars inside frontend/public/models/.`
          );
        }
      );

      const handleResize = () => {
        cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          if (!host || !renderer || disposed) return;
          const w = Math.max(host.clientWidth || 640, 220);
          const h = Math.max(host.clientHeight || 400, 220);
          updateCameraFraming(w, h);
          renderer.setSize(w, h);
        });
      };

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(handleResize);
        resizeObserver.observe(host);
      }

      let lastTime = performance.now();
      let blinkTimer = 0;
      let nextBlinkAt = 2.6;
      let glanceTimer = 0;
      let glanceTargetX = 0;
      let glanceTargetY = 0;

      const curEmotion = {
        smile: 0.2,
        frown: 0,
        browInner: 0.12,
        browDown: 0,
        squint: 0.05,
        tilt: 0.02,
        nodBias: 0,
      };
      const curLip = { open: 0, wide: 0, round: 0 };
      let farewellBlend = 0;
      const tmpEuler = new THREE.Euler();
      const tmpQuat = new THREE.Quaternion();

      const applyLocalOffset = (bone, ex, ey, ez) => {
        if (!bone || !restQuats.has(bone)) return;
        tmpEuler.set(ex, ey, ez, "XYZ");
        tmpQuat.setFromEuler(tmpEuler);
        bone.quaternion.copy(restQuats.get(bone)).multiply(tmpQuat);
      };

      const animate = (now) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        const t = now * 0.001;

        const {
          interviewState: st,
          emotion: emKey,
          lipSync: ls,
          studentAmplitude: amp,
        } = stateRef.current;

        const emTarget = EMOTION_MAP[emKey] || EMOTION_MAP.friendly;
        const smooth = 1 - Math.exp(-dt * 5.2);
        Object.keys(curEmotion).forEach((k) => {
          curEmotion[k] += (emTarget[k] - curEmotion[k]) * smooth;
        });

        const isSpeaking = st === "speaking" || st === "responding";
        const isListening = st === "listening";
        const isThinking = st === "thinking" || st === "processing";
        const isFarewell = emKey === "farewell";

        farewellBlend += ((isFarewell ? 1 : 0) - farewellBlend) * (1 - Math.exp(-dt * 5));

        const lipAlpha = 1 - Math.exp(-dt * 16);
        const rawOpen = isSpeaking
          ? Math.max(ls?.open || 0, 0.12 + Math.abs(Math.sin(t * 9.0)) * 0.28)
          : 0;
        const openGoal = THREE.MathUtils.clamp(rawOpen * 0.45, 0, 0.44);
        const wideGoal = isSpeaking ? THREE.MathUtils.clamp((ls?.wide || 0.12) * 0.45, 0, 0.42) : 0;
        const roundGoal = isSpeaking ? THREE.MathUtils.clamp((ls?.round || 0.1) * 0.45, 0, 0.42) : 0;

        curLip.open += (openGoal - curLip.open) * lipAlpha;
        curLip.wide += (wideGoal - curLip.wide) * lipAlpha;
        curLip.round += (roundGoal - curLip.round) * lipAlpha;

        blinkTimer += dt;
        if (blinkTimer >= nextBlinkAt + 0.15) {
          blinkTimer = 0;
          nextBlinkAt = 2.6 + Math.random() * 2.8;
        }
        const blinkWeight =
          blinkTimer >= nextBlinkAt
            ? Math.sin(((blinkTimer - nextBlinkAt) / 0.15) * Math.PI)
            : 0;

        glanceTimer += dt;
        if (glanceTimer > 2.3) {
          glanceTimer = 0;
          if (isThinking) {
            glanceTargetX = (Math.random() > 0.5 ? 1 : -1) * 0.32;
            glanceTargetY = 0.28;
          } else {
            glanceTargetX = (Math.random() - 0.5) * 0.08;
            glanceTargetY = (Math.random() - 0.5) * 0.05;
          }
        }

        if (avatarRoot) {
          if (morphMeshes.length > 0) {
            // Rocketbox AU_* + AK_* + SR_* + AA_VI_* facial shape keys
            applyMorphWeight(
              morphMeshes,
              [/ak_09_eyeblinkleft/, /ak_10_eyeblinkright/, /au_45_blink/, /sr_05_eye_left_blink/, /sr_12_eye_right_blink/, /blink/],
              blinkWeight
            );
            applyMorphWeight(
              morphMeshes,
              [/hb_07_mouthsmile/, /sr_34_mouth_smile/, /sr_35_mouth_smile/, /smile/],
              curEmotion.smile
            );
            applyMorphWeight(
              morphMeshes,
              [/ak_07_cheeksquint/, /ak_08_cheeksquint/],
              curEmotion.smile * 0.45
            );
            applyMorphWeight(
              morphMeshes,
              [/sr_32_mouth_sad/, /sr_33_mouth_sad/, /frown/],
              curEmotion.frown
            );
            applyMorphWeight(
              morphMeshes,
              [/ak_03_browinnerup/, /ak_04_browouterup/, /ak_05_browouterup/, /au_01_innerbrowraiser/, /au_02_outerbrowraiser/],
              curEmotion.browInner
            );
            applyMorphWeight(
              morphMeshes,
              [/ak_01_browdown/, /ak_02_browdown/, /sr_04_eye_frown/, /au_04_browlowerer/],
              curEmotion.browDown
            );
            applyMorphWeight(
              morphMeshes,
              [/ak_19_eyesquint/, /ak_20_eyesquint/, /au_44_squint/, /sr_09_eye_left_squeeze/, /sr_16_eye_right_squeeze/],
              curEmotion.squint
            );
            applyBestSingleMorph(
              morphMeshes,
              [/ak_25_jawopen/, /au_26_jawdrop/, /sr_21_jaw_open/],
              curLip.open
            );
            applyBestSingleMorph(
              morphMeshes,
              [/au_25_lipspart/],
              curLip.open * 0.65
            );
            applyBestSingleMorph(
              morphMeshes,
              [/aa_vi_11_e/, /aa_vi_12_i/, /au_27_mouthstretch/],
              curLip.wide
            );
            applyBestSingleMorph(
              morphMeshes,
              [/aa_vi_13_o/, /aa_vi_14_u/, /sr_31_mouth_pout/, /sr_29_mouth_lower_overturn/],
              curLip.round
            );
            if (isThinking) {
              applyMorphWeight(morphMeshes, [/au_63_eyesup/, /ak_17_eyelookup/, /ak_18_eyelookup/], Math.max(0, glanceTargetY));
              applyMorphWeight(morphMeshes, [/au_62_eyesturnright/, /au_61_eyesturnleft/], Math.abs(glanceTargetX));
            } else {
              applyMorphWeight(morphMeshes, [/au_63_eyesup/, /ak_17_eyelookup/, /ak_18_eyelookup/, /au_62_eyesturnright/, /au_61_eyesturnleft/], 0);
            }
          }

          // Natural breathing chest sway
          const breathZ = (isListening ? 0.025 : isThinking ? -0.02 : 0) + Math.sin(t * 1.4) * 0.014;
          applyLocalOffset(bones.spine, Math.sin(t * 0.4) * 0.01, 0, breathZ);

          // Rocketbox Bip01 Head: local X = yaw turn, local Y = ear-tilt, local Z = nod pitch
          const listenNod =
            isListening && amp > 0.03 ? Math.sin(t * 5.0) * 0.06 : isListening ? Math.sin(t * 1.6) * 0.025 : 0;
          const speakNod = isSpeaking ? Math.sin(t * 2.5) * 0.03 : 0;
          const disagreeShake = emKey === "disapproving" ? Math.sin(t * 4.4) * 0.055 : 0;
          const thinkYaw = isThinking ? 0.13 : 0;

          applyLocalOffset(
            bones.head,
            thinkYaw + disagreeShake + glanceTargetX * 0.22,
            curEmotion.tilt,
            curEmotion.nodBias + listenNod + speakNod + Math.sin(t * 0.8) * 0.015
          );

          // Subtle speaking arm gestures + full raised-hand wave in farewell
          const speakArm = isSpeaking ? Math.sin(t * 2.4) * 0.07 : 0;
          const speakForearm = isSpeaking ? Math.sin(t * 3.1) * 0.1 : 0;
          const waveUpperZ = farewellBlend * 1.05;
          const waveForeZ = farewellBlend * (0.65 + Math.sin(t * 7.2) * 0.28);

          applyLocalOffset(bones.rightUpperArm, farewellBlend * 0.35, -farewellBlend * 0.25, speakArm + waveUpperZ);
          applyLocalOffset(bones.rightForeArm, 0, 0, speakForearm - waveForeZ);
          applyLocalOffset(bones.leftUpperArm, 0, 0, speakArm * 0.5);
          applyLocalOffset(bones.leftForeArm, 0, 0, -speakForearm * 0.45);
        }

        renderer.render(scene, camera);
        rafId = requestAnimationFrame(animate);
      };

      rafId = requestAnimationFrame(animate);
    } catch (err) {
      setLoadState("webgl_error");
      setLoadError(err?.message || "WebGL 3D context failed to initialize.");
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(resizeRaf);
      resizeObserver?.disconnect();
      if (scene) disposeObject3D(scene);
      if (renderer) {
        renderer.dispose();
        renderer.domElement?.remove();
      }
      if (host) host.innerHTML = "";
    };
  }, [profile.id, profile.modelUrl, profile.seasideWindow, reloadTick]);

  return (
    <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] bg-[#181A1F] rounded-3xl overflow-hidden">
      <div ref={containerRef} className="w-full h-full min-h-[280px] sm:min-h-[380px]" />

      {loadState === "loading" && (
        <div className="absolute inset-0 bg-[#090B0E]/80 backdrop-blur-sm flex flex-col items-center justify-center gap-3 text-center px-6">
          <span className="w-8 h-8 rounded-full border-2 border-[#C8FF32] border-t-transparent animate-spin" />
          <p className="text-sm font-bold text-white">Your interviewer is joining...</p>
          <p className="text-xs text-[#B4BCC9]">
            Loading {profile.name} ({profile.modelUrl})
          </p>
        </div>
      )}

      {(loadState === "missing" || loadState === "webgl_error") && (
        <div className="absolute inset-0 bg-[#090B0E]/75 backdrop-blur-md flex items-center justify-center p-4 pb-24 sm:p-6 sm:pb-24">
          <div className="max-w-md w-full rounded-2xl border border-[#9D8CFF]/45 bg-[#11141A]/95 p-4 sm:p-5 space-y-2.5 text-left shadow-2xl">
            <div className="flex items-center gap-2.5 text-[#FDA4AF]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-bold text-white">
                {loadState === "webgl_error"
                  ? "3D Interviewer Stage Unavailable"
                  : `Rocketbox GLB Asset Needed (${profile.modelUrl})`}
              </h3>
            </div>
            <p className="text-xs text-[#D5DAE3] leading-relaxed">{loadError}</p>
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[#B4BCC9]">
                State: <strong className="text-[#C8FF32]">{interviewState}</strong> · Mood:{" "}
                <strong className="text-[#B9ADFF]">{emotion}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReloadTick((c) => c + 1)}
                className="btn-secondary text-xs px-3.5 py-2 min-h-[44px]"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#C8FF32]" /> Retry Load
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
