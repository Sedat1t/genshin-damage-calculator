// Image URLs on the lunaris.moe CDN
export const LUNARIS_ASSETS = "https://api.lunaris.moe/data/assets";

export const characterIcon = (icon: string) => `${LUNARIS_ASSETS}/avataricon/${icon}.webp`;
export const weaponIcon = (icon: string) => `${LUNARIS_ASSETS}/weaponicon/${icon}.webp`;
export const monsterIcon = (icon: string) => `${LUNARIS_ASSETS}/monstericon/${icon}.webp`;
/** piece: 1 goblet, 2 plume, 3 circlet, 4 flower, 5 sands */
export const artifactIcon = (setId: string, piece: number) => `${LUNARIS_ASSETS}/artifacts/UI_RelicIcon_${setId}_${piece}.webp`;
