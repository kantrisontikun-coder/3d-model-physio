import {
  Color3,
  FresnelParameters,
  Material,
  PBRMaterial,
  Scene,
  StandardMaterial,
} from '@babylonjs/core';
import { createTissueTextures, type TissueStyle } from './textures';

export interface OrganMaterialSet {
  esophagus: PBRMaterial;
  stomach: PBRMaterial;
  stomachRugae: PBRMaterial;
  chyme: PBRMaterial;
  liver: PBRMaterial;
  gallbladder: PBRMaterial;
  bileDuct: PBRMaterial;
  pancreas: PBRMaterial;
  duodenum: PBRMaterial;
  smallIntestine: PBRMaterial;
  largeIntestine: PBRMaterial;
}

function makeOrganPbr(
  name: string,
  style: TissueStyle,
  scene: Scene,
  options: {
    albedoTint: Color3;
    roughness: number;
    clearCoatIntensity: number;
    clearCoatRoughness: number;
    subsurfaceTint: Color3;
    subsurfaceIntensity: number;
    uScale?: number;
    vScale?: number;
    bumpLevel?: number;
    doubleSided?: boolean;
  }
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  const { albedo, bump } = createTissueTextures(style, scene);

  if (options.uScale) {
    albedo.uScale = options.uScale;
    bump.uScale = options.uScale;
  }
  if (options.vScale) {
    albedo.vScale = options.vScale;
    bump.vScale = options.vScale;
  }

  mat.albedoTexture = albedo;
  mat.albedoColor = options.albedoTint;
  mat.bumpTexture = bump;
  mat.bumpTexture.level = options.bumpLevel ?? 1.05;
  mat.metallic = 0.0;
  mat.roughness = options.roughness;

  // Moist serosal tissue sheen via Clearcoat
  mat.clearCoat.isEnabled = true;
  mat.clearCoat.intensity = options.clearCoatIntensity;
  mat.clearCoat.roughness = options.clearCoatRoughness;

  // Subtle organic Subsurface Scattering (preserves rich tissue hue without washing out)
  mat.subSurface.isTranslucencyEnabled = true;
  mat.subSurface.translucencyIntensity = options.subsurfaceIntensity;
  mat.subSurface.tintColor = options.subsurfaceTint;

  mat.emissiveColor = Color3.Black();
  if (options.doubleSided) {
    mat.backFaceCulling = false;
  }
  return mat;
}

export function createOrganMaterialSet(scene: Scene): OrganMaterialSet {
  const esophagus = makeOrganPbr('mat_esophagus', 'esophagus', scene, {
    albedoTint: new Color3(0.95, 0.62, 0.58),
    roughness: 0.44,
    clearCoatIntensity: 0.55,
    clearCoatRoughness: 0.24,
    subsurfaceTint: new Color3(0.85, 0.28, 0.25),
    subsurfaceIntensity: 0.16,
    uScale: 2,
    vScale: 5,
  });

  const stomach = makeOrganPbr('mat_stomach', 'stomach', scene, {
    albedoTint: new Color3(0.96, 0.56, 0.54),
    roughness: 0.4,
    clearCoatIntensity: 0.72,
    clearCoatRoughness: 0.18,
    subsurfaceTint: new Color3(0.92, 0.26, 0.26),
    subsurfaceIntensity: 0.18,
    uScale: 2,
    vScale: 2,
    doubleSided: true,
  });

  const stomachRugae = makeOrganPbr('mat_stomach_rugae', 'rugae', scene, {
    albedoTint: new Color3(0.92, 0.36, 0.42),
    roughness: 0.32,
    clearCoatIntensity: 0.85,
    clearCoatRoughness: 0.14,
    subsurfaceTint: new Color3(0.88, 0.16, 0.22),
    subsurfaceIntensity: 0.18,
    uScale: 3,
    vScale: 2,
    bumpLevel: 1.5,
    doubleSided: true,
  });

  const chyme = new PBRMaterial('mat_stomach_chyme', scene);
  chyme.albedoColor = new Color3(0.76, 0.52, 0.2);
  chyme.metallic = 0.0;
  chyme.roughness = 0.22;
  chyme.clearCoat.isEnabled = true;
  chyme.clearCoat.intensity = 0.9;
  chyme.clearCoat.roughness = 0.12;
  chyme.alpha = 0.9;
  chyme.emissiveColor = new Color3(0.16, 0.1, 0.02);

  const liver = makeOrganPbr('mat_liver', 'liver', scene, {
    albedoTint: new Color3(0.85, 0.34, 0.32),
    roughness: 0.34,
    clearCoatIntensity: 0.82,
    clearCoatRoughness: 0.16,
    subsurfaceTint: new Color3(0.62, 0.12, 0.12),
    subsurfaceIntensity: 0.14,
    uScale: 2,
    vScale: 2,
  });

  const gallbladder = makeOrganPbr('mat_gallbladder', 'gallbladder', scene, {
    albedoTint: new Color3(0.28, 0.88, 0.54),
    roughness: 0.32,
    clearCoatIntensity: 0.84,
    clearCoatRoughness: 0.15,
    subsurfaceTint: new Color3(0.14, 0.78, 0.42),
    subsurfaceIntensity: 0.24,
    uScale: 2,
    vScale: 2,
  });

  const bileDuct = new PBRMaterial('mat_bile_duct', scene);
  bileDuct.albedoColor = new Color3(0.16, 0.72, 0.42);
  bileDuct.metallic = 0.0;
  bileDuct.roughness = 0.32;
  bileDuct.clearCoat.isEnabled = true;
  bileDuct.clearCoat.intensity = 0.78;
  bileDuct.clearCoat.roughness = 0.18;
  bileDuct.emissiveColor = new Color3(0.02, 0.16, 0.08);

  const pancreas = makeOrganPbr('mat_pancreas', 'pancreas', scene, {
    albedoTint: new Color3(1.0, 0.82, 0.42),
    roughness: 0.48,
    clearCoatIntensity: 0.45,
    clearCoatRoughness: 0.28,
    subsurfaceTint: new Color3(0.95, 0.68, 0.22),
    subsurfaceIntensity: 0.16,
    uScale: 3,
    vScale: 1.5,
    bumpLevel: 1.35,
  });

  const duodenum = makeOrganPbr('mat_duodenum', 'intestine', scene, {
    albedoTint: new Color3(0.98, 0.68, 0.54),
    roughness: 0.4,
    clearCoatIntensity: 0.64,
    clearCoatRoughness: 0.2,
    subsurfaceTint: new Color3(0.92, 0.44, 0.34),
    subsurfaceIntensity: 0.18,
    uScale: 2,
    vScale: 5,
  });

  const smallIntestine = makeOrganPbr('mat_small_intestine', 'intestine', scene, {
    albedoTint: new Color3(0.98, 0.62, 0.54),
    roughness: 0.38,
    clearCoatIntensity: 0.68,
    clearCoatRoughness: 0.18,
    subsurfaceTint: new Color3(0.92, 0.38, 0.32),
    subsurfaceIntensity: 0.18,
    uScale: 2,
    vScale: 24,
  });

  const largeIntestine = makeOrganPbr('mat_large_intestine', 'colon', scene, {
    albedoTint: new Color3(0.86, 0.48, 0.44),
    roughness: 0.44,
    clearCoatIntensity: 0.58,
    clearCoatRoughness: 0.22,
    subsurfaceTint: new Color3(0.78, 0.3, 0.26),
    subsurfaceIntensity: 0.15,
    uScale: 2,
    vScale: 18,
    bumpLevel: 1.3,
  });

  return {
    esophagus,
    stomach,
    stomachRugae,
    chyme,
    liver,
    gallbladder,
    bileDuct,
    pancreas,
    duodenum,
    smallIntestine,
    largeIntestine,
  };
}

/**
 * High-contrast clinical X-Ray / Hologram Fresnel material:
 * Razor-crisp glowing bio-cyan rim on silhouette edges, ultra-clean transparent center
 * so internal anatomical PBR organ colors remain vivid and unobstructed.
 */
export function createXRayHologramMaterial(
  name: string,
  scene: Scene,
  opacity: number
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = new Color3(0.03, 0.12, 0.16);
  mat.specularColor = new Color3(0.14, 0.42, 0.52);
  mat.specularPower = 72;
  mat.emissiveColor = new Color3(0.28, 0.88, 0.96);

  // Center faces nearly clear glass; grazing edges preserve crisp silhouette
  mat.opacityFresnelParameters = new FresnelParameters();
  mat.opacityFresnelParameters.leftColor = Color3.White();
  mat.opacityFresnelParameters.rightColor = new Color3(0.06, 0.06, 0.06);
  mat.opacityFresnelParameters.power = 2.5;
  mat.opacityFresnelParameters.bias = 0.03;

  // Rim glow strictly on silhouette edges
  mat.emissiveFresnelParameters = new FresnelParameters();
  mat.emissiveFresnelParameters.leftColor = new Color3(0.45, 0.96, 1.0);
  mat.emissiveFresnelParameters.rightColor = new Color3(0.01, 0.04, 0.06);
  mat.emissiveFresnelParameters.power = 3.0;
  mat.emissiveFresnelParameters.bias = 0.02;

  mat.alpha = opacity;
  mat.alphaMode = Material.MATERIAL_ALPHABLEND;
  mat.needDepthPrePass = false;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = true;
  return mat;
}
