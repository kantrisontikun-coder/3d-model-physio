import {
  Curve3,
  Mesh,
  MeshBuilder,
  Path3D,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { OrganId } from '../types';
import { createOrganMaterialSet, type OrganMaterialSet } from './materials';

export interface BuiltOrgansRig {
  organRoot: TransformNode;
  organGroups: Record<OrganId, TransformNode>;
  organMeshes: Record<OrganId, Mesh[]>;
  materials: OrganMaterialSet;
  /** Unified 3D GI transit spline in organRoot local space */
  transitPath: Path3D;
  transitPoints: Vector3[];
  /** Auxiliary paths for hormone/secretion animations in organRoot local space */
  bileDuctPath: Vector3[];
  pancreaticDuctPath: Vector3[];
  stomachCenterLocal: Vector3;
  duodenumEntryLocal: Vector3;
  /** Interactive controls */
  setStomachCutaway: (enabled: boolean) => void;
  setLiverTransparent: (enabled: boolean) => void;
  setGallbladderContraction: (amount01: number) => void;
  setStomachChymeLevel: (level01: number, mealHexColor?: string) => void;
  highlightOrgan: (organId: OrganId | null) => void;
}

/**
 * Helper to create an anatomical tubular organ along a Catmull-Rom spline with
 * custom cross-section radius modulation (supports haustra, tapering, elliptical flattening).
 */
function buildSculptedTube(
  name: string,
  controlPoints: Vector3[],
  subdivisionsPerSegment: number,
  radialSegments: number,
  radiusFn: (t: number, angle: number) => { rx: number; rz: number },
  scene: Scene,
  capEnds = true
): { mesh: Mesh; curvePoints: Vector3[] } {
  const curve = Curve3.CreateCatmullRomSpline(controlPoints, subdivisionsPerSegment, false);
  const pts = curve.getPoints();
  const path3d = new Path3D(pts);
  const normals = path3d.getNormals();
  const binormals = path3d.getBinormals();

  const rings: Vector3[][] = [];
  const total = pts.length;

  for (let i = 0; i < total; i++) {
    const t = i / (total - 1);
    const center = pts[i];
    const n = normals[i];
    const b = binormals[i];
    const ring: Vector3[] = [];

    // Smooth cap taper at extreme ends if requested
    let endScale = 1;
    if (capEnds) {
      if (i === 0 || i === total - 1) endScale = 0.08;
      else if (i === 1 || i === total - 2) endScale = 0.65;
    }

    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const { rx, rz } = radiusFn(t, angle);
      const ca = Math.cos(angle) * rx * endScale;
      const sa = Math.sin(angle) * rz * endScale;
      ring.push(
        new Vector3(
          center.x + n.x * ca + b.x * sa,
          center.y + n.y * ca + b.y * sa,
          center.z + n.z * ca + b.z * sa
        )
      );
    }
    rings.push(ring);
  }

  const mesh = MeshBuilder.CreateRibbon(
    name,
    {
      pathArray: rings,
      closeArray: false,
      closePath: false,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  mesh.createNormals(false);
  return { mesh, curvePoints: pts };
}

/**
 * Build anatomically sculpted Stomach shell (both full & open anterior cutaway) +
 * internal corrugated Rugae mucosal wall + dynamic Chyme pool.
 */
function buildStomachAssembly(
  parent: TransformNode,
  materials: OrganMaterialSet,
  scene: Scene
): {
  fullMesh: Mesh;
  cutawayMesh: Mesh;
  rugaeMesh: Mesh;
  chymeMesh: Mesh;
  centerline: Vector3[];
} {
  // J-shaped stomach centerline in canonical Babylon LH space:
  //   -X = anatomical left (viewer right from front), +Z = anterior, +Y = superior
  const stomachCtrl = [
    new Vector3(-0.015, 0.156, -0.010), // Cardia (joins esophagus)
    new Vector3(-0.044, 0.168, -0.008), // Fundus dome
    new Vector3(-0.056, 0.132, 0.006),  // Upper body
    new Vector3(-0.046, 0.096, 0.014),  // Lower body / greater curvature
    new Vector3(-0.022, 0.084, 0.014),  // Pyloric antrum
    new Vector3(0.004, 0.095, 0.005),   // Pyloric sphincter -> duodenum
  ];

  const curve = Curve3.CreateCatmullRomSpline(stomachCtrl, 10, false);
  const pts = curve.getPoints();
  const path3d = new Path3D(pts);
  const tangents = path3d.getTangents();

  // Build stable anatomical frame (anterior-posterior Z vs lateral-vertical perpendicular)
  const buildStomachRibbon = (
    name: string,
    startAngle: number,
    endAngle: number,
    radiusScale: number,
    addRugaeCorrugation: boolean
  ): Mesh => {
    const rings: Vector3[][] = [];
    const radialSteps = 28;
    const total = pts.length;

    for (let i = 0; i < total; i++) {
      const t = i / (total - 1);
      const c = pts[i];
      const tan = tangents[i];

      // Construct orthonormal basis where vAnt points roughly +Z (anterior)
      const refAnt = new Vector3(0, 0, 1);
      let vSide = Vector3.Cross(tan, refAnt);
      if (vSide.lengthSquared() < 1e-5) vSide = new Vector3(1, 0, 0);
      vSide.normalize();
      const vAnt = Vector3.Cross(vSide, tan).normalize();

      // Asymmetric stomach profile: widest at fundus/body (t=0.22..0.55), narrows cleanly at cardia & pylorus
      const bodyBulge = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const baseR = (0.0082 + 0.0205 * Math.pow(bodyBulge, 0.85)) * radiusScale;
      const apFlatten = 0.76; // Slightly flattened front-to-back so it fits cleanly inside ribcage!

      const ring: Vector3[] = [];
      for (let j = 0; j <= radialSteps; j++) {
        const u = j / radialSteps;
        const angle = startAngle + u * (endAngle - startAngle);
        // Greater curvature bulge toward lateral/inferior side
        const greaterBulge = 1 + 0.24 * Math.max(0, Math.cos(angle)) * bodyBulge;
        const rugaeWave = addRugaeCorrugation
          ? 1 - 0.12 * Math.sin(angle * 10 + t * 14) * bodyBulge
          : 1;

        const rSide = baseR * greaterBulge * rugaeWave;
        const rAnt = baseR * apFlatten * rugaeWave;

        const ca = Math.cos(angle) * rSide;
        const sa = Math.sin(angle) * rAnt;

        ring.push(
          new Vector3(
            c.x + vSide.x * ca + vAnt.x * sa,
            c.y + vSide.y * ca + vAnt.y * sa,
            c.z + vSide.z * ca + vAnt.z * sa
          )
        );
      }
      rings.push(ring);
    }

    const m = MeshBuilder.CreateRibbon(
      name,
      {
        pathArray: rings,
        closeArray: false,
        closePath: false,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene
    );
    m.createNormals(false);
    m.parent = parent;
    return m;
  };

  // Full closed outer stomach shell
  const fullMesh = buildStomachRibbon('organ_stomach_full', 0, Math.PI * 2, 1.0, false);
  fullMesh.material = materials.stomach;

  // Cutaway outer shell (removes anterior window where sin(angle) > 0, i.e., leaves posterior 220° shell)
  const cutawayMesh = buildStomachRibbon(
    'organ_stomach_cutaway',
    Math.PI * 0.88,
    Math.PI * 2.12,
    1.0,
    false
  );
  cutawayMesh.material = materials.stomach;
  cutawayMesh.isVisible = false;

  // Inner corrugated Rugae lining visible when Cutaway is enabled
  const rugaeMesh = buildStomachRibbon(
    'organ_stomach_rugae',
    Math.PI * 0.92,
    Math.PI * 2.08,
    0.86,
    true
  );
  rugaeMesh.material = materials.stomachRugae;
  rugaeMesh.isVisible = false;

  // Dynamic Chyme liquid pool resting inside the lower stomach body/antrum
  const chymeMesh = MeshBuilder.CreateSphere(
    'organ_stomach_chyme',
    { diameterX: 0.044, diameterY: 0.036, diameterZ: 0.024, segments: 18 },
    scene
  );
  chymeMesh.position = new Vector3(-0.040, 0.104, 0.009);
  chymeMesh.rotation.z = 0.25;
  chymeMesh.material = materials.chyme;
  chymeMesh.parent = parent;
  chymeMesh.isVisible = false;

  return {
    fullMesh,
    cutawayMesh,
    rugaeMesh,
    chymeMesh,
    centerline: pts,
  };
}

/**
 * Build anatomically sculpted Liver wedge (large Right Lobe under +X costal margin +
 * tapered Left Lobe crossing midline toward -X) via parametric sculpted loft.
 */
function buildLiverMesh(parent: TransformNode, scene: Scene): Mesh {
  const slices = 22;
  const ringSteps = 26;
  const pathArray: Vector3[][] = [];

  // Span from Right lateral edge (+0.076) to Left lobe tip (-0.032)
  for (let i = 0; i <= slices; i++) {
    const u = i / slices; // 0 = far right lobe (+X), 1 = tapered left lobe tip (-X)
    const x = 0.076 - u * 0.108;

    // Anatomical dome: tallest on right lobe tucked under right diaphragm, sloping smoothly toward left lobe
    const domeTopY = 0.194 - 0.018 * Math.pow(u, 1.25) - 0.024 * Math.pow(Math.max(0, 0.16 - u) / 0.16, 2);
    const baseBotY = 0.098 + 0.074 * Math.pow(u, 1.02);
    const centerY = (domeTopY + baseBotY) * 0.5;
    const halfY = Math.max(0.005, (domeTopY - baseBotY) * 0.5);

    // AP thickness tapers cleanly at both far-right costal tip and thin left lobe
    const endTaper = Math.sin(Math.pow(u, 0.75) * Math.PI);
    const halfZ = Math.max(0.005, 0.032 * Math.pow(endTaper, 0.62) * (1 - 0.22 * u));
    // Liver curves slightly posteriorly on far right to follow ribcage contour
    const centerZ = 0.008 - 0.015 * Math.pow(1 - u, 2.2) + 0.008 * u;

    // Subtle falciform ligament notch around u = 0.62 (near midline)
    const falciformNotch = 1 - 0.12 * Math.exp(-Math.pow((u - 0.62) / 0.055, 2));

    const ring: Vector3[] = [];
    for (let j = 0; j <= ringSteps; j++) {
      const a = (j / ringSteps) * Math.PI * 2;
      const ca = Math.cos(a); // +1 anterior, -1 posterior
      const sa = Math.sin(a); // +1 superior dome, -1 visceral inferior concavity

      // Visceral (inferior-posterior) concavity where gallbladder & stomach tuck under!
      let yOff = sa * halfY * falciformNotch;
      let zOff = ca * halfZ * falciformNotch;
      if (sa < 0) {
        yOff *= 0.85; // slightly concave inferior border
      }
      if (ca > 0 && sa < -0.2) {
        // Sharp anatomical inferior anterior margin
        zOff *= 0.82;
      }

      ring.push(new Vector3(x, centerY + yOff, centerZ + zOff));
    }
    pathArray.push(ring);
  }

  const liverMesh = MeshBuilder.CreateRibbon(
    'organ_liver_main',
    {
      pathArray,
      closeArray: false,
      closePath: false,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  liverMesh.createNormals(false);
  liverMesh.parent = parent;
  return liverMesh;
}

/**
 * Build Gallbladder (pear-shaped sac nestled in inferior right hepatic fossa) +
 * Cystic Duct & Common Bile Duct entering the descending Duodenum.
 */
function buildGallbladderAssembly(
  parent: TransformNode,
  materials: OrganMaterialSet,
  scene: Scene
): {
  sacMesh: Mesh;
  ductMesh: Mesh;
  bileDuctPath: Vector3[];
} {
  // Pear-shaped gallbladder sac
  const sacCtrl = [
    new Vector3(0.042, 0.104, 0.016), // Fundus (peeking slightly near inferior liver edge)
    new Vector3(0.036, 0.112, 0.008), // Body
    new Vector3(0.028, 0.116, -0.002), // Neck
  ];
  const { mesh: sacMesh } = buildSculptedTube(
    'organ_gallbladder_sac',
    sacCtrl,
    8,
    18,
    (t) => {
      // Wide rounded fundus at t=0.25, tapering smoothly to neck at t=1
      const r = 0.003 + 0.0095 * Math.sin(Math.pow(1 - t, 0.72) * Math.PI);
      return { rx: r, rz: r * 0.9 };
    },
    scene,
    true
  );
  sacMesh.material = materials.gallbladder;
  sacMesh.parent = parent;

  // Cystic duct + Common Bile Duct -> Ampulla of Vater in descending duodenum
  const ductCtrl = [
    new Vector3(0.028, 0.116, -0.002),
    new Vector3(0.021, 0.108, -0.009),
    new Vector3(0.018, 0.090, -0.013),
    new Vector3(0.022, 0.072, -0.014),
    new Vector3(0.024, 0.066, -0.013), // Joins descending duodenum
  ];
  const { mesh: ductMesh, curvePoints: bileDuctPath } = buildSculptedTube(
    'organ_common_bile_duct',
    ductCtrl,
    6,
    12,
    () => ({ rx: 0.0024, rz: 0.0024 }),
    scene,
    false
  );
  ductMesh.material = materials.bileDuct;
  ductMesh.parent = parent;

  return { sacMesh, ductMesh, bileDuctPath };
}

/**
 * Build Pancreas (Head nestled inside Duodenal C-loop, Neck, Body, Tail extending behind stomach)
 * plus subtle internal pancreatic duct reference path.
 */
function buildPancreasAssembly(
  parent: TransformNode,
  materials: OrganMaterialSet,
  scene: Scene
): {
  pancreasMesh: Mesh;
  pancreaticDuctPath: Vector3[];
} {
  const pancCtrl = [
    new Vector3(0.013, 0.058, -0.014),  // Uncinate / lower Head nestled in duodenal C-loop
    new Vector3(0.008, 0.070, -0.014),  // Head
    new Vector3(-0.008, 0.076, -0.015), // Neck
    new Vector3(-0.032, 0.085, -0.018), // Body
    new Vector3(-0.055, 0.098, -0.021), // Tail behind stomach
  ];

  const { mesh: pancreasMesh, curvePoints } = buildSculptedTube(
    'organ_pancreas_main',
    pancCtrl,
    8,
    18,
    (t, angle) => {
      // Broad lobulated head (t=0..0.3), slender tapered tail (t=1)
      const headBoost = 1 + 0.48 * Math.exp(-Math.pow((t - 0.14) / 0.18, 2));
      const taper = 1 - 0.52 * Math.pow(t, 1.3);
      const lobule = 1 + 0.09 * Math.sin(t * 28 + Math.cos(angle * 3) * 1.4);
      const rx = 0.011 * headBoost * taper * lobule;
      const rz = 0.0072 * headBoost * taper * lobule;
      return { rx, rz };
    },
    scene,
    true
  );
  pancreasMesh.material = materials.pancreas;
  pancreasMesh.parent = parent;

  // Pancreatic duct runs from tail -> head -> duodenum entry
  const pancreaticDuctPath = [...curvePoints].reverse();
  pancreaticDuctPath.push(new Vector3(0.024, 0.066, -0.013));

  return { pancreasMesh, pancreaticDuctPath };
}

/**
 * Build all 8 GI organs aligned in canonical Babylon LH space:
 *   Origin (0, 0, 0) = Umbilicus center
 *   +Y = Superior, +Z = Anterior, +X = Anatomical Right, -X = Anatomical Left
 */
export function buildGiOrgansRig(scene: Scene): BuiltOrgansRig {
  const organRoot = new TransformNode('gi_organ_root', scene);
  const materials = createOrganMaterialSet(scene);

  const organIds: OrganId[] = [
    'esophagus',
    'stomach',
    'liver',
    'gallbladder',
    'pancreas',
    'duodenum',
    'smallIntestine',
    'largeIntestine',
  ];

  const organGroups = {} as Record<OrganId, TransformNode>;
  const organMeshes = {} as Record<OrganId, Mesh[]>;

  for (const id of organIds) {
    const grp = new TransformNode(`organ_group_${id}`, scene);
    grp.parent = organRoot;
    organGroups[id] = grp;
    organMeshes[id] = [];
  }

  const registerMesh = (id: OrganId, mesh: Mesh) => {
    mesh.metadata = { organId: id };
    mesh.isPickable = true;
    mesh.renderingGroupId = 0;
    organMeshes[id].push(mesh);
  };

  // 1. ESOPHAGUS (tracks cervical/thoracic mediastinum cleanly with generous back & front clearance)
  const esoCtrl = [
    new Vector3(0.0, 0.308, -0.028),    // Upper cervical esophagus (centered inside neck)
    new Vector3(-0.003, 0.258, -0.022), // Upper thoracic
    new Vector3(-0.005, 0.205, -0.016), // Mid thoracic
    new Vector3(-0.011, 0.172, -0.012), // Diaphragmatic hiatus
    new Vector3(-0.015, 0.156, -0.010), // Cardia junction into stomach
  ];
  const { mesh: esoMesh, curvePoints: esoPts } = buildSculptedTube(
    'organ_esophagus_tube',
    esoCtrl,
    8,
    16,
    (t) => {
      const lesPinch = 1 - 0.18 * Math.exp(-Math.pow((t - 0.92) / 0.06, 2));
      return { rx: 0.0072 * lesPinch, rz: 0.0064 * lesPinch };
    },
    scene,
    false
  );
  esoMesh.material = materials.esophagus;
  esoMesh.parent = organGroups.esophagus;
  registerMesh('esophagus', esoMesh);

  // 2. STOMACH (Full + Cutaway + Rugae + Chyme)
  const stomachBuilt = buildStomachAssembly(organGroups.stomach, materials, scene);
  registerMesh('stomach', stomachBuilt.fullMesh);
  registerMesh('stomach', stomachBuilt.cutawayMesh);
  registerMesh('stomach', stomachBuilt.rugaeMesh);
  registerMesh('stomach', stomachBuilt.chymeMesh);

  // 3. LIVER (Subcostal Right Upper Quadrant + Left Lobe)
  const liverMesh = buildLiverMesh(organGroups.liver, scene);
  liverMesh.material = materials.liver;
  registerMesh('liver', liverMesh);

  // 4. GALLBLADDER & COMMON BILE DUCT
  const gbBuilt = buildGallbladderAssembly(organGroups.gallbladder, materials, scene);
  registerMesh('gallbladder', gbBuilt.sacMesh);
  registerMesh('gallbladder', gbBuilt.ductMesh);

  // 5. PANCREAS (Nestled inside duodenal C-loop)
  const pancBuilt = buildPancreasAssembly(organGroups.pancreas, materials, scene);
  registerMesh('pancreas', pancBuilt.pancreasMesh);

  // 6. DUODENUM (C-Loop wrapping right around pancreatic head)
  const duoCtrl = [
    new Vector3(0.004, 0.095, 0.005),   // Pyloric bulb (D1)
    new Vector3(0.022, 0.093, -0.005),  // Superior flexure
    new Vector3(0.027, 0.068, -0.013),  // Descending duodenum (D2 - Ampulla of Vater)
    new Vector3(0.021, 0.048, -0.013),  // Inferior flexure
    new Vector3(0.000, 0.044, -0.011),  // Horizontal duodenum (D3)
    new Vector3(-0.022, 0.052, -0.008), // Duodenojejunal flexure (D4)
  ];
  const { mesh: duoMesh, curvePoints: duoPts } = buildSculptedTube(
    'organ_duodenum_cloop',
    duoCtrl,
    7,
    16,
    (t) => {
      const r = 0.0088 * (1 + 0.06 * Math.sin(t * 20));
      return { rx: r, rz: r * 0.92 };
    },
    scene,
    false
  );
  duoMesh.material = materials.duodenum;
  duoMesh.parent = organGroups.duodenum;
  registerMesh('duodenum', duoMesh);

  // 7. SMALL INTESTINE (Tightly coiled Jejunum & Ileum centered in umbilical zone,
  //    kept well inside slim waist X ∈ [-0.046, +0.046] and Z ∈ [-0.014, +0.022])
  const siCtrl: Vector3[] = [
    new Vector3(-0.022, 0.052, -0.008),
    new Vector3(-0.036, 0.042, 0.008),
    new Vector3(-0.008, 0.036, 0.018),
    new Vector3(0.032, 0.032, 0.012),
    new Vector3(0.042, 0.018, 0.000),
    new Vector3(0.012, 0.015, 0.018),
    new Vector3(-0.032, 0.016, 0.014),
    new Vector3(-0.044, 0.002, 0.000),
    new Vector3(-0.016, -0.004, 0.019),
    new Vector3(0.026, -0.004, 0.016),
    new Vector3(0.042, -0.018, 0.002),
    new Vector3(0.014, -0.022, 0.018),
    new Vector3(-0.028, -0.022, 0.012),
    new Vector3(-0.040, -0.038, -0.002),
    new Vector3(-0.010, -0.042, 0.015),
    new Vector3(0.024, -0.046, 0.008),
    new Vector3(0.042, -0.056, -0.002),
    new Vector3(0.055, -0.058, -0.006), // Ileocecal junction on RLQ (+X)
  ];
  const { mesh: siMesh, curvePoints: siPts } = buildSculptedTube(
    'organ_small_intestine_coils',
    siCtrl,
    6,
    14,
    (t) => {
      // Subtle segmentation ripples, slightly narrower in distal ileum
      const taper = 1 - 0.14 * t;
      const ripple = 1 + 0.06 * Math.sin(t * 75);
      const r = 0.0084 * taper * ripple;
      return { rx: r, rz: r * 0.92 };
    },
    scene,
    false
  );
  siMesh.material = materials.smallIntestine;
  siMesh.parent = organGroups.smallIntestine;
  registerMesh('smallIntestine', siMesh);

  // 8. LARGE INTESTINE (Cecum + Appendix, Ascending, Transverse, Descending, Sigmoid, Rectum)
  //    Sculpted with realistic Haustra sacculations!
  const colonCtrl: Vector3[] = [
    new Vector3(0.058, -0.068, -0.006),  // Cecum pouch (RLQ)
    new Vector3(0.062, -0.040, -0.008),  // Lower Ascending colon
    new Vector3(0.063, 0.008, -0.008),   // Mid Ascending colon
    new Vector3(0.061, 0.056, -0.004),   // Upper Ascending colon
    new Vector3(0.054, 0.078, 0.005),    // Hepatic flexure (under right liver)
    new Vector3(0.026, 0.064, 0.022),    // Right Transverse colon
    new Vector3(0.000, 0.056, 0.025),    // Mid Transverse colon (gently draping anteriorly)
    new Vector3(-0.028, 0.064, 0.020),   // Left Transverse colon
    new Vector3(-0.056, 0.082, 0.002),   // Splenic flexure (higher on left)
    new Vector3(-0.062, 0.046, -0.008),  // Upper Descending colon
    new Vector3(-0.062, -0.004, -0.010), // Mid Descending colon
    new Vector3(-0.058, -0.050, -0.010), // Lower Descending colon
    new Vector3(-0.046, -0.072, -0.006), // Sigmoid colon entry
    new Vector3(-0.022, -0.082, -0.004), // Sigmoid loop
    new Vector3(-0.004, -0.088, -0.018), // Rectosigmoid junction
    new Vector3(0.000, -0.114, -0.024),  // Upper Rectum
    new Vector3(0.000, -0.142, -0.026),  // Distal Rectum / Anal canal
  ];

  const { mesh: colonMesh, curvePoints: colonPts } = buildSculptedTube(
    'organ_large_intestine_colon',
    colonCtrl,
    7,
    18,
    (t, angle) => {
      // Haustra sacculations along colon (smooth out at rectum t > 0.88)
      const haustraFade = t > 0.86 ? Math.max(0, 1 - (t - 0.86) / 0.12) : 1;
      const haustraWave = 1 + 0.19 * Math.sin(t * Math.PI * 46) * haustraFade;
      // Subtle tri-lobed taenia coli indentation
      const taeniaIndent = 1 - 0.08 * Math.pow(Math.abs(Math.sin(angle * 1.5)), 4) * haustraFade;
      // Wider cecum at start, tapering smoothly along descending/sigmoid, slight rectal ampulla
      const cecumBoost = 1 + 0.28 * Math.exp(-Math.pow(t / 0.06, 2));
      const rectalAmpulla = 1 + 0.16 * Math.exp(-Math.pow((t - 0.93) / 0.04, 2));
      const baseR = 0.0122 * (1 - 0.12 * t) * cecumBoost * rectalAmpulla * haustraWave * taeniaIndent;
      return { rx: baseR, rz: baseR * 0.88 };
    },
    scene,
    true
  );
  colonMesh.material = materials.largeIntestine;
  colonMesh.parent = organGroups.largeIntestine;
  registerMesh('largeIntestine', colonMesh);

  // Vermiform Appendix dangling medially from Cecum
  const appendixCtrl = [
    new Vector3(0.056, -0.072, -0.006),
    new Vector3(0.049, -0.084, -0.008),
    new Vector3(0.039, -0.088, -0.005),
  ];
  const { mesh: appendixMesh } = buildSculptedTube(
    'organ_appendix',
    appendixCtrl,
    5,
    10,
    () => ({ rx: 0.0034, rz: 0.0034 }),
    scene,
    true
  );
  appendixMesh.material = materials.largeIntestine;
  appendixMesh.parent = organGroups.largeIntestine;
  registerMesh('largeIntestine', appendixMesh);

  // Build unified GI Transit Path (normalized piecewise so spline parameter matches physiology engine):
  //   0.00..0.14 Esophagus
  //   0.14..0.28 Stomach
  //   0.28..0.38 Duodenum
  //   0.38..0.72 Small Intestine
  //   0.72..1.00 Large Intestine
  const resample = (pts: Vector3[], count: number): Vector3[] => {
    const out: Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const idxF = (i / (count - 1)) * (pts.length - 1);
      const i0 = Math.floor(idxF);
      const i1 = Math.min(pts.length - 1, i0 + 1);
      const frac = idxF - i0;
      out.push(Vector3.Lerp(pts[i0], pts[i1], frac));
    }
    return out;
  };

  const transitPoints: Vector3[] = [
    ...resample(esoPts, 28),             // 0..27   (~14%)
    ...resample(stomachBuilt.centerline, 28).slice(1), // (~14%)
    ...resample(duoPts, 20).slice(1),    // (~10%)
    ...resample(siPts, 68).slice(1),     // (~34%)
    ...resample(colonPts, 56).slice(1),  // (~28%)
  ];
  const transitPath = new Path3D(transitPoints);

  // --- Interactive controls ---
  const setStomachCutaway = (enabled: boolean) => {
    stomachBuilt.fullMesh.isVisible = !enabled;
    stomachBuilt.cutawayMesh.isVisible = enabled;
    stomachBuilt.rugaeMesh.isVisible = enabled;
    stomachBuilt.chymeMesh.isVisible = enabled;
  };

  const setLiverTransparent = (enabled: boolean) => {
    materials.liver.alpha = enabled ? 0.34 : 1.0;
    materials.liver.transparencyMode = enabled ? 2 : 0; // ALPHABLEND vs OPAQUE
    materials.liver.needDepthPrePass = enabled;
  };

  // Gallbladder contraction animation (visibly shrinks & pulses emerald glow under CCK!)
  const gbPivotPos = new Vector3(0.032, 0.112, 0.005);
  const setGallbladderContraction = (amount01: number) => {
    const squeeze = 1 - 0.34 * amount01;
    gbBuilt.sacMesh.scaling.set(squeeze, 1 - 0.18 * amount01, squeeze);
    // Keep sac anchored near neck pivot while contracting
    const offsetScale = 1 - squeeze;
    gbBuilt.sacMesh.position.set(
      gbPivotPos.x * offsetScale * 0.25,
      gbPivotPos.y * offsetScale * 0.08,
      0
    );
    materials.gallbladder.emissiveColor.set(
      0.04 * amount01,
      0.34 * amount01,
      0.18 * amount01
    );
    materials.bileDuct.emissiveColor.set(
      0.04 * amount01,
      0.42 * amount01,
      0.22 * amount01
    );
  };

  const setStomachChymeLevel = (level01: number, mealHexColor?: string) => {
    const s = 0.25 + 0.85 * level01;
    stomachBuilt.chymeMesh.scaling.set(s, 0.2 + 0.9 * level01, s);
    stomachBuilt.chymeMesh.position.y = 0.092 + 0.015 * level01;
    if (mealHexColor) {
      const hex = mealHexColor.replace('#', '');
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      materials.chyme.albedoColor.set(r, g, b);
      materials.chyme.emissiveColor.set(r * 0.22, g * 0.22, b * 0.22);
    }
  };

  let currentlyHighlighted: OrganId | null = null;
  const organMatMap: Record<OrganId, typeof materials.stomach> = {
    esophagus: materials.esophagus,
    stomach: materials.stomach,
    liver: materials.liver,
    gallbladder: materials.gallbladder,
    pancreas: materials.pancreas,
    duodenum: materials.duodenum,
    smallIntestine: materials.smallIntestine,
    largeIntestine: materials.largeIntestine,
  };

  const highlightOrgan = (organId: OrganId | null) => {
    if (currentlyHighlighted && currentlyHighlighted !== organId) {
      if (currentlyHighlighted !== 'gallbladder') {
        organMatMap[currentlyHighlighted].emissiveColor.set(0, 0, 0);
      }
    }
    currentlyHighlighted = organId;
    if (organId && organId !== 'gallbladder') {
      organMatMap[organId].emissiveColor.set(0.14, 0.26, 0.30);
    }
  };

  return {
    organRoot,
    organGroups,
    organMeshes,
    materials,
    transitPath,
    transitPoints,
    bileDuctPath: gbBuilt.bileDuctPath,
    pancreaticDuctPath: pancBuilt.pancreaticDuctPath,
    stomachCenterLocal: new Vector3(-0.040, 0.118, 0.008),
    duodenumEntryLocal: new Vector3(0.024, 0.066, -0.012),
    setStomachCutaway,
    setLiverTransparent,
    setGallbladderContraction,
    setStomachChymeLevel,
    highlightOrgan,
  };
}
